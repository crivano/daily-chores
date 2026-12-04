/**
 * Construção do payload do dia (server-only — usa Prisma).
 * Origem única de verdade para GET /api/day e para a resposta de mutações
 * (POST /api/completions devolve o mesmo payload já atualizado).
 */
import { formatInTimeZone } from "date-fns-tz";
import { ptBR } from "date-fns/locale";

import type { DayExerciseDTO, DayPayload, DayTaskDTO, DayWorkoutDTO } from "./domain/day";
import { parseMealPlan } from "./domain/meal";
import {
  DEFAULT_TZ,
  dateInTZ,
  due,
  isValidLocalDate,
  nominal,
  parseLocalDate,
  type CompletionsByTask,
  type TaskLike,
} from "./domain/schedule";
import { isConclusive, isTaskState, type TaskState } from "./domain/states";
import { effectiveAllowedStates, isTaskKind, type TaskKind } from "./domain/taskKind";
import { compareTasksByTimeName } from "./dto";
import { buildMascotSummary, settlePendingDays } from "./gamification";
import { prisma } from "./prisma";

function stateOf(taskId: string, complByTask: CompletionsByTask): TaskState {
  const c = complByTask.get(taskId);
  if (!c) return "NONE";
  // status desconhecido no banco → degrada para DONE (comportamento histórico)
  return isTaskState(c.status) ? c.status : "DONE";
}

/**
 * Payload completo do dia `requested` ("YYYY-MM-DD"). Ausente/inválido → hoje no
 * fuso do usuário. Dias futuros são válidos (adiantar tarefas).
 * Quando `opts.allowedKinds` é informado, restringe tarefas e marcações
 * apenas àqueles tipos.
 */
export async function getDayPayload(
  userId: string,
  requested?: string | null,
  opts?: { allowedKinds?: TaskKind[]; includeGamification?: boolean },
): Promise<DayPayload> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const now = new Date();
  const todayD = dateInTZ(now, tz);
  const D = requested && isValidLocalDate(requested) ? requested : todayD;

  const kinds = opts?.allowedKinds;
  const tasks = await prisma.task.findMany({
    where: { userId, ...(kinds ? { kind: { in: kinds } } : {}) },
  });
  const taskIds = kinds ? tasks.map((t) => t.id) : null;
  const completions =
    taskIds && taskIds.length === 0
      ? []
      : await prisma.completion.findMany({
          where: {
            userId,
            ...(taskIds ? { taskId: { in: taskIds } } : {}),
            localDate: D,
          },
        });
  const complByTask: CompletionsByTask = new Map(completions.map((c) => [c.taskId, c]));

  const timeOf = (d: Date) => formatInTimeZone(d, tz, "HH:mm");
  const dueTasks = tasks.filter((t) => t.active && due(t, D));

  // Séries de exercícios devidas no dia: exercícios (inclui arquivados — só
  // aparecem se registrados no dia) + registros do dia.
  const workoutIds = dueTasks.filter((t) => t.kind === "WORKOUT").map((t) => t.id);
  const [exercises, exerciseLogs] = workoutIds.length
    ? await Promise.all([
        prisma.exercise.findMany({ where: { taskId: { in: workoutIds } }, orderBy: { position: "asc" } }),
        prisma.exerciseLog.findMany({ where: { taskId: { in: workoutIds }, localDate: D } }),
      ])
    : [[], []];
  const logByExercise = new Map(exerciseLogs.map((l) => [l.exerciseId, l]));

  const workoutOf = (taskId: string): DayWorkoutDTO => {
    const list: DayExerciseDTO[] = [];
    let done = 0;
    let total = 0;
    for (const e of exercises) {
      if (e.taskId !== taskId) continue;
      const log = logByExercise.get(e.id);
      const archived = e.archivedAt != null;
      if (archived && !log) continue;
      if (!archived) {
        total += 1;
        if (log) done += 1;
      }
      const v = log ?? e;
      list.push({
        exerciseId: e.id,
        name: e.name,
        sets: v.sets,
        reps: v.reps,
        durationSec: v.durationSec,
        load: v.load,
        loadUnit: v.loadUnit === "lb" ? "lb" : "kg",
        restSec: e.restSec,
        notes: e.notes,
        done: log != null,
        doneAtLabel: log ? timeOf(log.doneAt) : null,
        archived,
      });
    }
    return { exercises: list, done, total };
  };

  const toDTO = (task: TaskLike, nom?: Date): DayTaskDTO => {
    const c = complByTask.get(task.id);
    const mealPlan = task.kind === "MEAL" ? parseMealPlan(task.mealPlan) : null;
    return {
      taskId: task.id,
      name: task.name,
      kind: isTaskKind(task.kind) ? task.kind : "SIMPLE",
      state: stateOf(task.id, complByTask),
      completedAt: c ? c.completedAt.toISOString() : null,
      completedAtLabel: c ? timeOf(c.completedAt) : null,
      timeLabel: nom ? timeOf(nom) : undefined,
      allowedStates: effectiveAllowedStates(task.kind, task.allowedStates),
      ...(task.kind === "WORKOUT" ? { workout: workoutOf(task.id) } : {}),
      ...(mealPlan ? { mealPlan } : {}),
    };
  };

  const timed = dueTasks
    .filter((t) => t.time)
    .sort((a, b) => compareTasksByTimeName(a, b))
    .map((t) => toDTO(t, nominal(t, D, tz)));

  const timeless = dueTasks
    .filter((t) => !t.time)
    .sort((a, b) => compareTasksByTimeName(a, b))
    .map((t) => toDTO(t));

  const { y, m, d } = parseLocalDate(D);
  // Meio-dia UTC fixo: formatar a data do dia sem depender do fuso de execução.
  const dateLabel = formatInTimeZone(
    new Date(Date.UTC(y, m - 1, d, 12)),
    "UTC",
    "EEEE, d 'de' MMMM 'de' yyyy",
    { locale: ptBR },
  );

  const concluded = dueTasks.filter((t) => {
    const c = complByTask.get(t.id);
    return c ? isConclusive(c.status) : false;
  }).length;
  const cancelled = dueTasks.filter((t) => complByTask.get(t.id)?.status === "CANCELLED").length;

  let gamification: DayPayload["gamification"];
  let settlements: DayPayload["settlements"];
  if (opts?.includeGamification) {
    const settled = await settlePendingDays(userId);
    gamification = buildMascotSummary(settled.profile, {
      dayConcluded: concluded,
      dayTotal: dueTasks.length,
      shieldCount: settled.shieldCount,
    });
    if (settled.reports.length > 0) {
      settlements = settled.reports;
    }
  }

  return {
    date: D,
    todayDate: todayD,
    today: D === todayD,
    timezone: tz,
    tzDefaulted: !user?.timezone,
    dateLabel,
    total: dueTasks.length,
    concluded,
    cancelled,
    tasks: { timed, timeless },
    ...(gamification ? { gamification } : {}),
    ...(settlements ? { settlements } : {}),
  };
}
