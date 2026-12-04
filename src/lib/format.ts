/** Formatações compartilhadas entre Server Components e ilhas client. */

export const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export interface TaskSummaryInfo {
  scheduleType: string;
  weekdays: number[];
  monthDay: number | null;
  time: string | null;
}

/** "Seg, Qua, Sex" ou "Dia 15" */
export function recurrenceLabel(t: TaskSummaryInfo): string {
  if (t.scheduleType === "MONTHLY") return `Dia ${t.monthDay}`;
  const labels = [...t.weekdays].sort((a, b) => a - b).map((d) => WEEKDAY_LABELS[d]);
  if (labels.length === 7) return "Todos os dias";
  return labels.join(", ") || "Sem dias";
}

/** "08:00" | "sem hora fixa" */
export function timeRuleLabel(t: TaskSummaryInfo): string {
  return t.time ?? "sem hora fixa";
}

/** Converte "HH:mm" em minutos desde 00:00 (null se inválido). */
export function timeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}
