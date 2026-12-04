/**
 * Validação e normalização de tarefas (POST/PATCH):
 * - scheduleType "WEEKLY" (weekdays não vazio) ou "MONTHLY" (monthDay 1..31);
 * - time "HH:mm" opcional (null = sem hora fixa);
 * - allowedStates: estados marcáveis (sem "NONE"); ARRAY vazio = sem restrição;
 * - kind: "SIMPLE" | "WORKOUT" | "MEAL" | "MEDICATION" — fora SIMPLE, allowedStates
 *   é a lista fixa do tipo (KIND_FIXED_STATES; input ignorado) (exercícios validados em
 *   domain/workout.ts; cardápio validado em domain/meal.ts).
 */
import type { Task } from "@/generated/prisma/client";
import { COMPLETION_STATUSES, isTaskState } from "./domain/states";
import { fixedStatesOf } from "./domain/taskKind";
import { isTaskKind, type TaskKind } from "./domain/workout";

export interface TaskInput {
  name?: unknown;
  scheduleType?: unknown;
  weekdays?: unknown;
  monthDay?: unknown;
  time?: unknown;
  allowedStates?: unknown;
  active?: unknown;
  kind?: unknown;
}

export interface NormalizedTask {
  name: string;
  active: boolean;
  scheduleType: "WEEKLY" | "MONTHLY";
  weekdays: number[];
  monthDay: number | null;
  time: string | null;
  allowedStates: string[]; // ordem canônica; vazio = sem restrição
  kind: TaskKind;
}

export type ValidationResult =
  | { ok: true; data: NormalizedTask }
  | { ok: false; status: number; message: string };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function bad(status: number, message: string): ValidationResult {
  return { ok: false, status, message };
}

/**
 * Valida `input` como criação (existing = undefined) ou como patch
 * (existing = tarefa atual).
 */
export function validateTaskInput(
  input: TaskInput,
  existing?: Task,
  opts?: { allowedKinds?: readonly TaskKind[] },
): ValidationResult {
  const nameStr = typeof input.name === "string" ? input.name.trim() : undefined;
  const name = nameStr ?? existing?.name;
  if (!name) return bad(400, "Informe o nome da tarefa.");
  if (name.length > 80) return bad(400, "Nome muito longo (máx. 80 caracteres).");

  const active = typeof input.active === "boolean" ? input.active : (existing?.active ?? true);

  let kind: TaskKind;
  if (input.kind === undefined) {
    kind = existing && isTaskKind(existing.kind) ? existing.kind : "SIMPLE";
  } else if (isTaskKind(input.kind)) {
    kind = input.kind;
  } else {
    return bad(400, "Tipo de tarefa inválido (use SIMPLE, WORKOUT, MEAL ou MEDICATION).");
  }

  if (opts?.allowedKinds) {
    const existingKind: TaskKind | null = existing
      ? isTaskKind(existing.kind)
        ? existing.kind
        : "SIMPLE"
      : null;
    if (existingKind && !opts.allowedKinds.includes(existingKind)) {
      return bad(404, "Tarefa não encontrada.");
    }
    if (!opts.allowedKinds.includes(kind)) {
      return bad(403, "Você não tem permissão para este tipo de tarefa.");
    }
  }

  const rawType = typeof input.scheduleType === "string" ? input.scheduleType : undefined;
  const scheduleType = (rawType ?? existing?.scheduleType) as "WEEKLY" | "MONTHLY" | undefined;
  if (scheduleType !== "WEEKLY" && scheduleType !== "MONTHLY") {
    return bad(400, "Recorrência inválida (use WEEKLY ou MONTHLY).");
  }

  let weekdays: number[] | undefined;
  if (input.weekdays !== undefined) {
    if (!Array.isArray(input.weekdays)) return bad(400, "weekdays deve ser um array (0=domingo … 6=sábado).");
    const seen = new Set<number>();
    for (const w of input.weekdays) {
      if (typeof w !== "number" || !Number.isInteger(w) || w < 0 || w > 6) {
        return bad(400, "Dias da semana inválidos (0=domingo … 6=sábado).");
      }
      seen.add(w);
    }
    weekdays = [...seen].sort((a, b) => a - b);
  } else if (existing) {
    weekdays = [...existing.weekdays].sort((a, b) => a - b);
  }

  let monthDay: number | null | undefined;
  if (input.monthDay !== undefined && input.monthDay !== null) {
    if (typeof input.monthDay !== "number" || !Number.isInteger(input.monthDay) || input.monthDay < 1 || input.monthDay > 31) {
      return bad(400, "Dia do mês deve estar entre 1 e 31.");
    }
    monthDay = input.monthDay;
  } else if (input.monthDay === null) {
    monthDay = null;
  } else if (existing) {
    monthDay = existing.monthDay;
  }

  if (scheduleType === "WEEKLY") {
    if (!weekdays || weekdays.length === 0) return bad(400, "Selecione pelo menos um dia da semana.");
    monthDay = null;
  } else {
    if (monthDay == null) return bad(400, "Informe o dia do mês (1–31).");
    weekdays = [];
  }

  let time: string | null | undefined;
  if (input.time !== undefined) {
    if (input.time === null || input.time === "") {
      time = null;
    } else if (typeof input.time === "string" && TIME_RE.test(input.time)) {
      time = input.time;
    } else {
      return bad(400, "Horário inválido (use HH:mm).");
    }
  } else if (existing) {
    time = existing.time;
  }

  // Estados marcáveis: ausente → mantém os atuais (nova tarefa: sem restrição).
  // Array/null → valida os valores e grava exatamente o conjunto pedido
  // ([] = sem restrição; "NONE" nunca — "não marcado" é sempre possível).
  let allowedStates: string[] | undefined;
  if (input.allowedStates === undefined) {
    allowedStates = existing?.allowedStates ?? [];
  } else if (input.allowedStates === null) {
    allowedStates = [];
  } else if (Array.isArray(input.allowedStates)) {
    const seen = new Set<string>();
    for (const s of input.allowedStates) {
      if (s === "NONE") {
        return bad(400, "\"NONE\" não é configurável — o estado \"não marcado\" é sempre possível.");
      }
      if (!isTaskState(s)) {
        return bad(400, "allowedStates inválidos (use DONE, CANCELLED, HAPPY, INDIFFERENT, SAD ou BOMB).");
      }
      seen.add(s);
    }
    allowedStates = COMPLETION_STATUSES.filter((s) => seen.has(s));
  } else {
    return bad(400, "allowedStates deve ser um array de estados.");
  }
  // Tipos com estados amarrados (remédio, treino, refeição): o usuário não
  // escolhe — grava a lista fixa do tipo, ignorando o que veio no input.
  const fixedStates = fixedStatesOf(kind);
  if (fixedStates) allowedStates = [...fixedStates];

  return {
    ok: true,
    data: {
      name,
      active,
      scheduleType,
      weekdays,
      monthDay,
      time: time ?? null,
      allowedStates,
      kind,
    },
  };
}
