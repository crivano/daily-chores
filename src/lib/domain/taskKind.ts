import { normalizeAllowedStates, type AllowedStates, type TaskState } from "./states";

/**
 * Tipos de tarefa suportados pelo Daily Chores (isomórfico).
 * - SIMPLE: tarefa clássica de rotina;
 * - WORKOUT: série de exercícios com checklist e log diário;
 * - MEAL: refeição com cardápio estruturado para consulta rápida;
 * - MEDICATION: remédio (tomou / cancelou).
 */
export const TASK_KINDS = ["SIMPLE", "WORKOUT", "MEAL", "MEDICATION"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export function isTaskKind(v: unknown): v is TaskKind {
  return typeof v === "string" && (TASK_KINDS as readonly string[]).includes(v);
}

/** Rótulos pt-BR (formulário/listas). */
export const TASK_KIND_LABELS: Record<TaskKind, string> = {
  SIMPLE: "Simples",
  WORKOUT: "Treino",
  MEAL: "Refeição",
  MEDICATION: "Remédio",
};

/**
 * Estados marcáveis AMARRADOS ao tipo ("NONE" sempre disponível, fora da
 * lista). null = o tipo não fixa nada e vale Task.allowedStates (só SIMPLE —
 * o usuário escolhe no formulário). Nos demais tipos o usuário NÃO escolhe:
 * a lista abaixo vale mesmo que o banco guarde outra coisa (tarefas criadas
 * antes da regra), então toda leitura passa por effectiveAllowedStates.
 * Ordem canônica de COMPLETION_STATUSES.
 */
export const KIND_FIXED_STATES: Record<TaskKind, TaskState[] | null> = {
  SIMPLE: null,
  MEDICATION: ["DONE", "CANCELLED"],
  WORKOUT: ["DONE", "CANCELLED"],
  MEAL: ["DONE", "CANCELLED", "HAPPY", "INDIFFERENT", "SAD", "BOMB"],
};

/** Estados fixos do tipo (null = configurável por tarefa). Tipo desconhecido ⇒ SIMPLE. */
export function fixedStatesOf(kind: unknown): TaskState[] | null {
  return isTaskKind(kind) ? KIND_FIXED_STATES[kind] : null;
}

/**
 * Estados efetivamente marcáveis de uma tarefa (DTO/validação): os fixos do
 * tipo quando houver; senão Task.allowedStates normalizado (null = todos).
 */
export function effectiveAllowedStates(kind: unknown, rawAllowed: unknown): AllowedStates {
  const fixed = fixedStatesOf(kind);
  return fixed ? [...fixed] : normalizeAllowedStates(rawAllowed);
}
