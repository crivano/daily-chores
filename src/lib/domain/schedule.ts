/**
 * Domínio de agendamento — funções PURAS, única fonte de verdade.
 * Usado pela UI (client + server), pelo disparador de alarmes (/api/internal/alarm)
 * e pela reconciliação (/api/internal/reconcile).
 *
 * Convenções:
 * - D = data local "YYYY-MM-DD" no fuso do usuário (tz IANA).
 * - `time` = "HH:mm". Timestamps são Date UTC.
 * - Toda conversão local↔UTC usa date-fns-tz (DST-correct).
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const DEFAULT_TZ = "America/Sao_Paulo";

export type AlarmKind = "NOMINAL";

export interface TaskLike {
  id: string;
  name: string;
  active: boolean;
  scheduleType: string; // "WEEKLY" | "MONTHLY"
  weekdays: number[]; // 0=domingo … 6=sábado (JS getDay)
  monthDay: number | null; // 1..31
  time: string | null; // "HH:mm"
  // Estados marcáveis ([] = sem restrição) — não afeta agendamento, mas o
  // TaskLike espalha por DTOs do dia; resolvido por effectiveAllowedStates
  // (tipos com estados fixos ignoram o valor gravado).
  allowedStates?: string[];
  // "SIMPLE" | "WORKOUT" | "MEAL" | "MEDICATION" — também não afeta agendamento; o payload do
  // dia usa para anexar exercícios da série ou cardápio da refeição.
  kind?: string;
  mealPlan?: unknown;
}

export interface CompletionLike {
  taskId: string;
  localDate: string;
  completedAt: Date; // timestamp real do clique/registro (UTC)
  status: string; // "DONE" | "CANCELLED" | "HAPPY" | "INDIFFERENT" | "SAD" | "BOMB"
}

export type CompletionsByTask = Map<string, CompletionLike>;

// ---------------------------------------------------------------------------
// Aritmética de datas locais "YYYY-MM-DD" (sem fuso — dias calendário)
// ---------------------------------------------------------------------------

export function parseLocalDate(D: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(D);
  if (!m) throw new Error(`Data local inválida: ${D}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** "YYYY-MM-DD" bem formada E com dia/mês reais (2026-13-45 não passa). */
export function isValidLocalDate(D: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(D)) return false;
  const { y, m, d } = parseLocalDate(D);
  const roundtrip = toLocalDate(new Date(Date.UTC(y, m - 1, d)));
  return roundtrip === D;
}

function utcOf(D: string): Date {
  const { y, m, d } = parseLocalDate(D);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toLocalDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(D: string, n: number): string {
  const { y, m, d } = parseLocalDate(D);
  return toLocalDate(new Date(Date.UTC(y, m - 1, d + n)));
}

export function weekdayOf(D: string): number {
  return utcOf(D).getUTCDay();
}

export function dayOfMonth(D: string): number {
  return parseLocalDate(D).d;
}

/** Data local ("YYYY-MM-DD") de um instante, no fuso indicado. */
export function dateInTZ(dt: Date, tz: string): string {
  return formatInTimeZone(dt, tz, "yyyy-MM-dd");
}

// ---------------------------------------------------------------------------
// due / nominal
// ---------------------------------------------------------------------------

/** A tarefa ocorre na data local D? (dia 31 em mês sem 31 → não ocorre) */
export function due(task: TaskLike, D: string): boolean {
  if (task.scheduleType === "MONTHLY") {
    return task.monthDay != null && dayOfMonth(D) === task.monthDay;
  }
  return task.weekdays.includes(weekdayOf(D));
}

/** Instante UTC do horário nominal na data D (D + task.time no fuso do usuário). */
export function nominal(task: TaskLike, D: string, tz: string): Date | undefined {
  if (!task.time) return undefined;
  return fromZonedTime(`${D}T${task.time}:00`, tz);
}

// ---------------------------------------------------------------------------
// Ocorrências futuras
// ---------------------------------------------------------------------------

/** Menor D′ > afterD com due(task, D′). Busca incremental até 400 dias. */
export function nextOccurrence(task: TaskLike, afterD: string): string | null {
  for (let i = 1; i <= 400; i += 1) {
    const D = addDays(afterD, i);
    if (due(task, D)) return D;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Nomes de alarme (determinísticos)
// ---------------------------------------------------------------------------

/** Name do task no Cloud Tasks. O epoch evita colisão com nomes de versões antigas. */
export function alarmName(taskId: string, localDate: string, at: Date): string {
  return `alarm-${taskId}-${localDate}-${at.getTime()}`;
}
