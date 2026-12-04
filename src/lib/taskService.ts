/**
 * Mutações de tarefa (server-only) — compartilhadas pelas rotas REST
 * (/api/tasks, /api/people/[id]/tasks) e pelo servidor MCP (/api/mcp).
 * As regras continuam em lib/tasks.ts (validação) e lib/exercises.ts (séries).
 */
import type { Prisma } from "@/generated/prisma/client";
import { isTaskKind, type TaskKind } from "./domain/taskKind";
import type { ChangeSource } from "./domain/workout";
import { taskToDTO, type TaskDTO } from "./dto";
import { completeWorkoutAfterEdit, resolveExercisesInput, saveExercises } from "./exercises";
import { resolveMealPlanInput } from "./meals";
import { prisma } from "./prisma";
import { removeAllQueuedForTask, syncAlarms } from "./sync";
import { validateTaskInput, type TaskInput } from "./tasks";

export type ServiceFailure = { ok: false; status: number; message: string };
export type ServiceResult<T> = { ok: true; data: T } | ServiceFailure;

type TaskBody = TaskInput & { exercises?: unknown; mealPlan?: unknown };

/** Cria a tarefa (com exercícios se WORKOUT ou cardápio se MEAL). */
export async function createTask(
  userId: string,
  body: TaskBody,
  opts?: { allowedKinds?: readonly TaskKind[] },
): Promise<ServiceResult<TaskDTO>> {
  const result = validateTaskInput(body, undefined, opts);
  if (!result.ok) return result;

  // Série de exercícios: a lista completa vem junto (≥ 1 exercício).
  const exercises = await resolveExercisesInput(result.data.kind, body.exercises);
  if (!exercises.ok) return exercises;

  // Refeição: cardápio estruturado (≥ 1 opção com ≥ 1 item).
  const mealPlan = resolveMealPlanInput(result.data.kind, body.mealPlan);
  if (!mealPlan.ok) return mealPlan;

  const task = await prisma.$transaction(async (tx) => {
    const created = await tx.task.create({
      data: {
        userId,
        ...result.data,
        ...(mealPlan.data !== undefined ? { mealPlan: mealPlan.data as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    if (exercises.data) await saveExercises(tx, created.id, exercises.data);
    return tx.task.findUniqueOrThrow({ where: { id: created.id }, include: { exercises: true } });
  });
  await syncAlarms(task.id).catch((err) => console.error("[sync] pós-criação", err));

  return { ok: true, data: taskToDTO(task) };
}

/** Patch da tarefa; `exercises` / `mealPlan` ausentes mantêm os atuais. */
export async function updateTask(
  userId: string,
  id: string,
  body: TaskBody,
  opts?: { allowedKinds?: readonly TaskKind[]; actorUserId?: string; source?: ChangeSource },
): Promise<ServiceResult<TaskDTO>> {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task || task.userId !== userId) return { ok: false, status: 404, message: "Tarefa não encontrada." };

  const result = validateTaskInput(body, task, opts);
  if (!result.ok) return result;

  const exercises = await resolveExercisesInput(result.data.kind, body.exercises, id);
  if (!exercises.ok) return exercises;

  const mealPlan = resolveMealPlanInput(result.data.kind, body.mealPlan, task.mealPlan);
  if (!mealPlan.ok) return mealPlan;

  const updated = await prisma.$transaction(async (tx) => {
    await tx.task.update({
      where: { id },
      data: {
        ...result.data,
        ...(mealPlan.data !== undefined ? { mealPlan: mealPlan.data as unknown as Prisma.InputJsonValue } : {}),
      },
    });
    if (exercises.data) {
      await saveExercises(tx, id, exercises.data, {
        recordChanges: true,
        actorUserId: opts?.actorUserId ?? userId,
        source: opts?.source ?? "UI",
      });
      await completeWorkoutAfterEdit(tx, id);
    }
    return tx.task.findUniqueOrThrow({ where: { id }, include: { exercises: true } });
  });
  await syncAlarms(id).catch((err) => console.error("[sync] pós-update", err));

  return { ok: true, data: taskToDTO(updated) };
}

/** Exclui a tarefa e seus alarmes/marcações. */
export async function deleteTask(
  userId: string,
  id: string,
  opts?: { allowedKinds?: readonly TaskKind[] },
): Promise<ServiceResult<null>> {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task || task.userId !== userId) return { ok: false, status: 404, message: "Tarefa não encontrada." };
  const taskKind: TaskKind = isTaskKind(task.kind) ? task.kind : "SIMPLE";
  if (opts?.allowedKinds && !opts.allowedKinds.includes(taskKind)) {
    return { ok: false, status: 404, message: "Tarefa não encontrada." };
  }

  await removeAllQueuedForTask(id);
  await prisma.alarmDelivered.deleteMany({ where: { taskId: id } });
  await prisma.task.delete({ where: { id } }); // completions em cascata
  return { ok: true, data: null };
}
