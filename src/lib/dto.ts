import type { Exercise, Task } from "@/generated/prisma/client";
import { parseMealPlan, type MealPlan } from "./domain/meal";
import type { TaskState } from "./domain/states";
import { effectiveAllowedStates, isTaskKind, type TaskKind } from "./domain/taskKind";
import type { LoadUnit } from "./domain/workout";
import { timeToMinutes } from "./format";

/** Exercício (plano atual) de uma série — só os ativos, na ordem de exibição. */
export interface TaskExerciseDTO {
  id: string;
  name: string;
  sets: number | null;
  reps: number | null;
  durationSec: number | null;
  load: number | null;
  loadUnit: LoadUnit;
  restSec: number | null;
  notes: string | null;
}

export function exerciseToDTO(e: Exercise): TaskExerciseDTO {
  return {
    id: e.id,
    name: e.name,
    sets: e.sets,
    reps: e.reps,
    durationSec: e.durationSec,
    load: e.load,
    loadUnit: e.loadUnit === "lb" ? "lb" : "kg",
    restSec: e.restSec,
    notes: e.notes,
  };
}

/** Tarefa com os exercícios carregados (arquivados são filtrados no DTO). */
export type TaskWithExercises = Task & { exercises?: Exercise[] };

/** Tarefa serializável para ilhas client (sem tipos do Prisma). */
export interface TaskDTO {
  id: string;
  name: string;
  active: boolean;
  scheduleType: "WEEKLY" | "MONTHLY";
  weekdays: number[];
  monthDay: number | null;
  time: string | null;
  anchorId: string | null;
  offsetMinutes: number | null;
  allowedStates: TaskState[] | null; // null = sem restrição (todos)
  kind: TaskKind;
  exercises: TaskExerciseDTO[]; // ativos, por position (vazio em SIMPLE/MEAL)
  mealPlan: MealPlan | null; // presente só em MEAL
  dependents: { id: string; name: string }[];
}

export function taskToDTO(task: TaskWithExercises, dependents: { id: string; name: string }[]): TaskDTO {
  const kind: TaskKind = isTaskKind(task.kind) ? task.kind : "SIMPLE";
  return {
    id: task.id,
    name: task.name,
    active: task.active,
    scheduleType: task.scheduleType === "MONTHLY" ? "MONTHLY" : "WEEKLY",
    weekdays: [...task.weekdays],
    monthDay: task.monthDay,
    time: task.time,
    anchorId: task.anchorId,
    offsetMinutes: task.offsetMinutes,
    allowedStates: effectiveAllowedStates(task.kind, task.allowedStates),
    kind,
    exercises:
      kind === "WORKOUT"
        ? (task.exercises ?? [])
            .filter((e) => e.archivedAt == null)
            .sort((a, b) => a.position - b.position)
            .map(exerciseToDTO)
        : [],
    mealPlan: kind === "MEAL" ? parseMealPlan(task.mealPlan) : null,
    dependents,
  };
}

/**
 * Ordem canônica das listas de tarefas (configuração e dia): função PURA dos
 * campos da tarefa — hora fixa em ordem cronológica (empate → A→Z pt-BR),
 * sem hora antes das com hora (entre si, A→Z). Completions NUNCA entram aqui:
 * concluir/cancelar muda rótulos (hora efetiva, shift), nunca a posição na lista.
 */
export function compareTasksByTimeName(
  a: { time: string | null; name: string },
  b: { time: string | null; name: string },
): number {
  const am = timeToMinutes(a.time);
  const bm = timeToMinutes(b.time);
  if (am == null || bm == null) {
    if (am !== bm) return am == null ? -1 : 1;
    return a.name.localeCompare(b.name, "pt-BR");
  }
  return am - bm || a.name.localeCompare(b.name, "pt-BR");
}

/** Ordem da lista de configuração: tarefas sem hora fixa primeiro, depois as
 *  com hora fixa em ordem cronológica — via comparador canônico compartilhado. */
export function compareTaskDTOs(a: TaskDTO, b: TaskDTO): number {
  return compareTasksByTimeName(a, b);
}

/** Constrói os DTOs com a lista de dependentes de cada tarefa. */
export function buildTaskDTOs(tasks: TaskWithExercises[]): TaskDTO[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const dependents = new Map<string, { id: string; name: string }[]>();
  for (const t of tasks) {
    if (!t.anchorId) continue;
    const anchor = byId.get(t.anchorId);
    if (!anchor) continue;
    const list = dependents.get(anchor.id) ?? [];
    list.push({ id: t.id, name: t.name });
    dependents.set(anchor.id, list);
  }
  return tasks.map((t) => taskToDTO(t, dependents.get(t.id) ?? []));
}
