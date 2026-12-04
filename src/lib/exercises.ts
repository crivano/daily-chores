/**
 * Exercícios de séries (server-only — usa Prisma). As regras vivem em
 * domain/workout.ts; aqui só a persistência:
 * - resolveExercisesInput/saveExercises: cadastro (criar/alterar/arquivar)
 *   junto com POST/PATCH da tarefa;
 * - setExerciseLog: marcação/ajuste de um exercício no dia + efeito na
 *   Completion da série (conclusão automática).
 */
import { fromZonedTime } from "date-fns-tz";

import type { Exercise, Prisma, Task } from "@/generated/prisma/client";
import type { GameDeltaDTO } from "./domain/gamification";
import { DEFAULT_TZ, dateInTZ, isValidLocalDate, nominal } from "./domain/schedule";
import { isConclusive, isTaskState } from "./domain/states";
import { effectiveAllowedStates } from "./domain/taskKind";
import {
  autoCompleteState,
  exerciseOrderChanged,
  exerciseSnapshotChanged,
  exerciseValuesChanged,
  validateExercises,
  validateValuesPatch,
  valuesDiffer,
  workoutCompletionAction,
  type ChangeSource,
  type ExerciseChangeType,
  type ExerciseInput,
  type ExerciseSnapshot,
  type ExerciseValues,
  type LoadUnit,
  type TaskKind,
} from "./domain/workout";
import { applyExerciseGamification } from "./gamification";
import { prisma } from "./prisma";
import { syncAlarms } from "./sync";

type Tx = Prisma.TransactionClient;

export type ExercisesResolution =
  | { ok: true; data: ExerciseInput[] | null } // null = não mexer nos exercícios
  | { ok: false; status: number; message: string };

/**
 * Decide o que fazer com `exercises` do corpo de POST/PATCH:
 * - tarefa SIMPLE: ignora (exercícios antigos, se houver, ficam guardados);
 * - WORKOUT com lista: valida (≥ 1);
 * - WORKOUT sem lista: criação exige; patch exige que já existam ativos.
 */
export async function resolveExercisesInput(
  kind: TaskKind,
  raw: unknown,
  existingTaskId?: string,
): Promise<ExercisesResolution> {
  if (kind !== "WORKOUT") return { ok: true, data: null };
  if (raw === undefined) {
    const count = existingTaskId
      ? await prisma.exercise.count({ where: { taskId: existingTaskId, archivedAt: null } })
      : 0;
    if (count === 0) return { ok: false, status: 400, message: "Cadastre pelo menos um exercício na série." };
    return { ok: true, data: null };
  }
  const r = validateExercises(raw);
  return r.ok ? { ok: true, data: r.data } : { ok: false, status: 400, message: r.message };
}

function snapshotOf(e: Exercise): ExerciseSnapshot {
  return {
    name: e.name,
    restSec: e.restSec,
    notes: e.notes,
    ...valuesOf(e),
  };
}

/**
 * Grava a lista completa (a ordem do array vira `position`): ids conhecidos e
 * ativos são atualizados; sem id (ou id desconhecido) cria; ativos ausentes da
 * lista são arquivados — o histórico de logs continua apontando para eles.
 *
 * Quando `recordChanges` é true (edição de série já existente), registra em
 * `ExerciseChange` cada adição, edição, remoção e mudança de ordem.
 */
export async function saveExercises(
  tx: Tx,
  taskId: string,
  list: ExerciseInput[],
  opts?: { recordChanges?: boolean; actorUserId?: string | null; source?: ChangeSource },
): Promise<void> {
  const current = await tx.exercise.findMany({
    where: { taskId, archivedAt: null },
    orderBy: { position: "asc" },
  });
  const shouldLog = opts?.recordChanges === true && current.length > 0;
  const actorUserId = opts?.actorUserId ?? null;
  const source: ChangeSource = opts?.source ?? "UI";
  const currentById = new Map(current.map((e) => [e.id, e]));
  const keptIds: string[] = [];
  const changes: Prisma.ExerciseChangeCreateManyInput[] = [];

  for (let position = 0; position < list.length; position += 1) {
    const { id, ...fields } = list[position];
    const prev = id ? currentById.get(id) : undefined;
    if (prev) {
      keptIds.push(prev.id);
      await tx.exercise.update({ where: { id: prev.id }, data: { ...fields, position } });
      if (shouldLog && exerciseSnapshotChanged(snapshotOf(prev), fields)) {
        changes.push({
          taskId,
          exerciseId: prev.id,
          exerciseName: fields.name,
          changeType: "PLAN_EDIT",
          sets: fields.sets,
          reps: fields.reps,
          durationSec: fields.durationSec,
          load: fields.load,
          loadUnit: fields.load != null ? fields.loadUnit : null,
          actorUserId,
          source,
        });
      }
    } else {
      const created = await tx.exercise.create({ data: { ...fields, position, taskId } });
      if (shouldLog) {
        changes.push({
          taskId,
          exerciseId: created.id,
          exerciseName: fields.name,
          changeType: "ADDED",
          sets: fields.sets,
          reps: fields.reps,
          durationSec: fields.durationSec,
          load: fields.load,
          loadUnit: fields.load != null ? fields.loadUnit : null,
          actorUserId,
          source,
        });
      }
    }
  }

  const keptSet = new Set(keptIds);
  const removed = current.filter((e) => !keptSet.has(e.id));
  if (removed.length > 0) {
    await tx.exercise.updateMany({
      where: { id: { in: removed.map((e) => e.id) } },
      data: { archivedAt: new Date() },
    });
    if (shouldLog) {
      for (const r of removed) {
        changes.push({
          taskId,
          exerciseId: r.id,
          exerciseName: r.name,
          changeType: "REMOVED",
          actorUserId,
          source,
        });
      }
    }
  }

  if (shouldLog && exerciseOrderChanged(current.map((e) => e.id), keptIds)) {
    changes.push({
      taskId,
      exerciseId: null,
      exerciseName: "(série)",
      changeType: "REORDERED",
      actorUserId,
      source,
    });
  }

  if (changes.length > 0) {
    await tx.exerciseChange.createMany({ data: changes });
  }
}

/** Exercícios ativos da tarefa, na ordem de exibição. */
export function activeExercises(taskId: string): Promise<Exercise[]> {
  return prisma.exercise.findMany({ where: { taskId, archivedAt: null }, orderBy: { position: "asc" } });
}

function valuesOf(e: { sets: number | null; reps: number | null; durationSec: number | null; load: number | null; loadUnit: string }): ExerciseValues {
  return {
    sets: e.sets,
    reps: e.reps,
    durationSec: e.durationSec,
    load: e.load,
    loadUnit: (e.loadUnit === "lb" ? "lb" : "kg") as LoadUnit,
  };
}

/**
 * Instante padrão da Completion automática em dia diferente de hoje:
 * - dia passado → horário nominal da tarefa (ou 23:59 local se sem hora), para
 *   não gerar shifts absurdos nas cadeias do dia ajustado;
 * - dia futuro → nominal (ou agora se sem hora) — shift 0 nas cadeias.
 * Já o `doneAt` de cada exercício registra sempre o clique real (`new Date()`).
 */
function defaultCompletedAt(
  task: Task,
  localDate: string,
  todayD: string,
  tz: string,
): Date {
  if (localDate > todayD) return nominal(task, localDate, tz) ?? new Date();
  return nominal(task, localDate, tz) ?? fromZonedTime(`${localDate}T23:59:00`, tz);
}

function allActiveDone(activeIds: string[], loggedIds: Iterable<string>): boolean {
  const logged = new Set(loggedIds);
  return activeIds.length > 0 && activeIds.every((id) => logged.has(id));
}

/**
 * Aplica `workoutCompletionAction` à Completion do dia, lendo o estado atual
 * (exercícios ativos, logs, Completion) dentro da transação.
 */
async function applyWorkoutCompletion(
  tx: Tx,
  task: Task,
  localDate: string,
  todayD: string,
  tz: string,
  wasAllDone: boolean,
): Promise<"NONE" | "DONE" | null> {
  const taskId = task.id;
  const active = await tx.exercise.findMany({ where: { taskId, archivedAt: null }, select: { id: true } });
  const logs = await tx.exerciseLog.findMany({ where: { taskId, localDate } });
  const completion = await tx.completion.findUnique({ where: { taskId_localDate: { taskId, localDate } } });
  const lastDoneAt = logs.reduce<Date | null>((max, l) => (max == null || l.doneAt > max ? l.doneAt : max), null);
  const completedAt =
    lastDoneAt == null
      ? null
      : localDate === todayD
        ? lastDoneAt
        : defaultCompletedAt(task, localDate, todayD, tz);
  const currentState = completion && isTaskState(completion.status) ? completion.status : completion ? "DONE" : null;
  const action = workoutCompletionAction({
    wasAllDone,
    isAllDone: allActiveDone(
      active.map((e) => e.id),
      logs.map((l) => l.exerciseId),
    ),
    current: currentState,
    autoState: autoCompleteState(effectiveAllowedStates(task.kind, task.allowedStates)),
    lastDoneAt: completedAt,
  });
  if (action.kind === "upsert") {
    await tx.completion.upsert({
      where: { taskId_localDate: { taskId, localDate } },
      update: { status: action.status, completedAt: action.completedAt },
      create: { taskId, userId: task.userId, localDate, status: action.status, completedAt: action.completedAt },
    });
    return isConclusive(action.status) && !isConclusive(currentState ?? "NONE") ? "DONE" : null;
  } else if (action.kind === "delete") {
    await tx.completion.deleteMany({ where: { taskId, localDate } });
    return currentState && isConclusive(currentState) ? "NONE" : null;
  }
  return null;
}

/**
 * Depois de editar o cadastro (PATCH com lista de exercícios): se arquivar os
 * pendentes deixou a série de HOJE toda marcada, grava a conclusão automática.
 * O caminho inverso (incluir exercício numa série já concluída) NÃO desfaz a
 * conclusão — `wasAllDone: false` impede o "delete": acrescentar um exercício
 * para os próximos treinos não deve reabrir o treino já feito.
 */
export async function completeWorkoutAfterEdit(tx: Tx, taskId: string): Promise<void> {
  const task = await tx.task.findUniqueOrThrow({ where: { id: taskId }, include: { user: true } });
  if (task.kind !== "WORKOUT") return;
  const tz = task.user.timezone ?? DEFAULT_TZ;
  const localDate = dateInTZ(new Date(), tz);
  await applyWorkoutCompletion(tx, task, localDate, localDate, tz, false);
}

export type ExerciseLogResult =
  | { ok: true; localDate: string; gameDelta?: GameDeltaDTO }
  | { ok: false; status: number; message: string };

/**
 * Marca/desmarca um exercício no dia (`done`) e/ou ajusta seus valores
 * (`values`, patch parcial). Em qualquer dia: se o exercício fica MARCADO, os
 * valores corrigem só o registro daquele dia (snapshot); se fica desmarcado,
 * viram o novo plano do exercício (valem para os próximos treinos). Depois
 * aplica o efeito na Completion da série.
 */
export async function setExerciseLog(args: {
  userId: string;
  exerciseId: string;
  date?: string | null;
  done?: boolean;
  values?: Record<string, unknown> | null;
  allowedKinds?: readonly TaskKind[];
  actorUserId?: string | null;
  source?: ChangeSource;
}): Promise<ExerciseLogResult> {
  const { userId, exerciseId, allowedKinds } = args;
  const actorUserId = args.actorUserId ?? userId;
  const source: ChangeSource = args.source ?? "UI";
  if (allowedKinds && !allowedKinds.includes("WORKOUT")) {
    return { ok: false, status: 404, message: "Exercício não encontrado." };
  }
  const exercise = await prisma.exercise.findUnique({ where: { id: exerciseId }, include: { task: true } });
  if (!exercise || exercise.task.userId !== userId) {
    return { ok: false, status: 404, message: "Exercício não encontrado." };
  }
  const task = exercise.task;
  if (task.kind !== "WORKOUT") {
    return { ok: false, status: 409, message: "Esta tarefa não é uma série de exercícios." };
  }

  let patch: Partial<ExerciseValues> = {};
  if (args.values) {
    const r = validateValuesPatch(args.values, exercise.name);
    if (!r.ok) return { ok: false, status: 400, message: r.message };
    patch = r.data;
  }
  if (args.done === undefined && Object.keys(patch).length === 0) {
    return { ok: false, status: 400, message: "done ou valores obrigatórios." };
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const todayD = dateInTZ(new Date(), tz);
  const localDate = args.date && isValidLocalDate(args.date) ? args.date : todayD;

  const taskId = task.id;
  const [active, logsBefore] = await Promise.all([
    prisma.exercise.findMany({ where: { taskId, archivedAt: null }, select: { id: true } }),
    prisma.exerciseLog.findMany({ where: { taskId, localDate } }),
  ]);
  const wasAllDone = allActiveDone(
    active.map((e) => e.id),
    logsBefore.map((l) => l.exerciseId),
  );
  const existingLog = logsBefore.find((l) => l.exerciseId === exerciseId) ?? null;

  const plan = valuesOf(exercise);
  const done = args.done ?? existingLog != null;
  // Destino do ajuste (em qualquer dia): exercício marcado ⇒ só o registro do
  // dia (snapshot); não marcado ⇒ o plano (vale para os próximos treinos).
  const planChanged = !done && valuesDiffer(plan, patch);

  let pendingChange: { changeType: ExerciseChangeType; after: ExerciseValues } | null = null;
  if (planChanged) {
    const after = { ...plan, ...patch };
    if (exerciseValuesChanged(plan, after)) {
      pendingChange = { changeType: "DAY_ADJUST_PLAN", after };
    }
  } else if (done && Object.keys(patch).length > 0) {
    const before = existingLog ? valuesOf(existingLog) : plan;
    const after = { ...before, ...patch };
    if (exerciseValuesChanged(before, after)) {
      pendingChange = { changeType: "DAY_ADJUST_LOG", after };
    }
  }

  const workoutAutoState = await prisma.$transaction(async (tx) => {
    if (planChanged) {
      await tx.exercise.update({ where: { id: exerciseId }, data: patch });
    }

    if (!done) {
      if (existingLog) await tx.exerciseLog.delete({ where: { id: existingLog.id } });
    } else {
      // Snapshot: valores do registro existente (ou do plano) + ajuste pedido.
      // `doneAt` registra sempre o horário real do clique.
      const snapshot = { ...(existingLog ? valuesOf(existingLog) : plan), ...patch };
      await tx.exerciseLog.upsert({
        where: { exerciseId_localDate: { exerciseId, localDate } },
        update: snapshot,
        create: {
          ...snapshot,
          exerciseId,
          taskId,
          userId,
          localDate,
          doneAt: new Date(),
        },
      });
    }

    if (pendingChange) {
      const { changeType, after } = pendingChange;
      await tx.exerciseChange.create({
        data: {
          taskId,
          exerciseId,
          exerciseName: exercise.name,
          changeType,
          sets: after.sets,
          reps: after.reps,
          durationSec: after.durationSec,
          load: after.load,
          loadUnit: after.load != null ? after.loadUnit : null,
          localDate,
          actorUserId,
          source,
        },
      });
    }

    return await applyWorkoutCompletion(tx, task, localDate, todayD, tz, wasAllDone);
  });

  let gameDelta: GameDeltaDTO | undefined;
  if (args.done !== undefined) {
    gameDelta = await applyExerciseGamification({
      userId,
      taskId,
      taskName: task.name,
      exerciseId,
      exerciseName: exercise.name,
      localDate,
      done,
      workoutAutoState,
    }).catch((err) => {
      console.error("[gamification] pós-exercício", err);
      return undefined;
    });
  }

  // Só mutações no dia de hoje afetam alarmes presentes/futuros.
  if (localDate === todayD) {
    await syncAlarms(taskId).catch((err) => console.error("[sync] pós-exercício", err));
  }
  return { ok: true, localDate, ...(gameDelta ? { gameDelta } : {}) };
}
