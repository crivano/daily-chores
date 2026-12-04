"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { redirectIfUnauthorized } from "@/lib/appShell";
import { DEFAULT_TZ, addDays, dateInTZ } from "@/lib/domain/schedule";
import { isTaskState } from "@/lib/domain/states";
import { formatLocalDate } from "@/lib/domain/stats";
import {
  CHANGE_SOURCE_LABELS,
  EXERCISE_CHANGE_LABELS,
  exerciseSummary,
  formatSeconds,
  type ExerciseValues,
} from "@/lib/domain/workout";
import type { TaskDTO } from "@/lib/dto";
import type { WorkoutHistory } from "@/lib/workoutHistory";
import { STATUS_COLORS } from "./statsColors";

function summaryOf(ex: {
  sets: number | null;
  reps: number | null;
  durationSec: number | null;
  load: number | null;
  loadUnit: string | null;
  restSec?: number | null;
}): string {
  const v: ExerciseValues = {
    sets: ex.sets,
    reps: ex.reps,
    durationSec: ex.durationSec,
    load: ex.load,
    loadUnit: ex.loadUnit === "lb" ? "lb" : "kg",
  };
  const base = exerciseSummary(v);
  if (ex.restSec != null) {
    return [base, `descanso ${formatSeconds(ex.restSec)}`].filter(Boolean).join(" · ");
  }
  return base;
}

function browserToday(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
    return dateInTZ(new Date(), tz);
  } catch {
    return dateInTZ(new Date(), DEFAULT_TZ);
  }
}

export function PersonWorkoutHistory({ personId }: { personId: string }) {
  const [workouts, setWorkouts] = useState<TaskDTO[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [days, setDays] = useState<30 | 90>(30);
  const [history, setHistory] = useState<WorkoutHistory | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const loadTasks = useCallback(async () => {
    setLoadingList(true);
    setError(false);
    try {
      const res = await fetch(`/api/people/${personId}/tasks`, { cache: "no-store" });
      if (redirectIfUnauthorized(res)) return;
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { tasks: TaskDTO[] };
      const list = json.tasks.filter((t) => t.kind === "WORKOUT");
      setWorkouts(list);
      setSelectedId((cur) => (cur && list.some((t) => t.id === cur) ? cur : (list[0]?.id ?? null)));
    } catch {
      setError(true);
    } finally {
      setLoadingList(false);
    }
  }, [personId]);

  useEffect(() => {
    const t = setTimeout(() => void loadTasks(), 0);
    return () => clearTimeout(t);
  }, [loadTasks]);

  const loadHistory = useCallback(
    async (taskId: string, numDays: 30 | 90) => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoadingHistory(true);
      setError(false);
      try {
        const today = browserToday();
        const from = addDays(today, -(numDays - 1));
        const res = await fetch(
          `/api/people/${personId}/workouts/${taskId}?from=${from}&to=${today}`,
          { signal: ac.signal, cache: "no-store" },
        );
        if (redirectIfUnauthorized(res)) return;
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as WorkoutHistory;
        if (ac.signal.aborted) return;
        setHistory(data);
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || ac.signal.aborted) return;
        setError(true);
      } finally {
        if (!ac.signal.aborted) setLoadingHistory(false);
      }
    },
    [personId],
  );

  useEffect(() => {
    if (!selectedId) return;
    const t = setTimeout(() => void loadHistory(selectedId, days), 0);
    return () => clearTimeout(t);
  }, [selectedId, days, loadHistory]);

  if (loadingList) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-11 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-700" />
        <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-zinc-800" />
      </div>
    );
  }

  if (error && !workouts) {
    return (
      <div className="rounded-2xl bg-white p-6 text-center shadow-sm dark:bg-zinc-800">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Não foi possível carregar os treinos.</p>
        <button
          type="button"
          onClick={() => void loadTasks()}
          className="mt-3 h-10 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  if (!workouts || workouts.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-sm dark:bg-zinc-800">
        <p className="text-3xl">🏋️</p>
        <p className="mt-2 font-medium">Nenhuma série de exercícios cadastrada</p>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Crie uma série na aba Plano para acompanhar a evolução de cargas e sessões.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Série de exercícios"
          value={selectedId ?? ""}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-800"
        >
          {workouts.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {!w.active ? " (inativa)" : ""}
            </option>
          ))}
        </select>

        <div className="flex rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
          {([30, 90] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setDays(opt)}
              className={`h-8 rounded-lg px-3 text-xs font-semibold transition ${
                days === opt
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              {opt} dias
            </button>
          ))}
        </div>
      </div>

      {loadingHistory && !history ? (
        <div className="h-44 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-zinc-800" />
      ) : history ? (
        <>
          <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-800">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Plano atual ({history.plan.length})
            </h2>
            <ul className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-700/70">
              {history.plan.map((ex) => {
                const details = summaryOf(ex);
                return (
                  <li key={ex.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-medium">{ex.name}</span>
                      {details && (
                        <span className="shrink-0 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                          {details}
                        </span>
                      )}
                    </div>
                    {ex.notes && (
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{ex.notes}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-800">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Sessões registradas ({history.sessions.length})
            </h2>
            {history.sessions.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Nenhuma sessão registrada neste período.
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {history.sessions.map((s) => {
                  const st = isTaskState(s.state) && s.state !== "NONE" ? s.state : null;
                  const meta = st ? STATUS_COLORS[st] : null;
                  return (
                    <li
                      key={s.date}
                      className="rounded-xl border border-zinc-100 bg-zinc-50 p-3 dark:border-zinc-700/70 dark:bg-zinc-900/50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold capitalize">
                          {formatLocalDate(s.date, "EEE, d MMM")}
                        </span>
                        <div className="flex items-center gap-2 text-xs">
                          {s.completedAt && (
                            <span className="text-zinc-500 tabular-nums dark:text-zinc-400">
                              {s.completedAt}
                            </span>
                          )}
                          {meta && (
                            <span className={`font-semibold ${meta.text}`}>
                              {meta.glyph} {meta.label}
                            </span>
                          )}
                        </div>
                      </div>
                      {s.exercises.length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1 border-t border-zinc-200/70 pt-2 dark:border-zinc-700/70">
                          {s.exercises.map((ex) => {
                            const details = summaryOf(ex);
                            return (
                              <li
                                key={`${s.date}-${ex.exerciseId}`}
                                className="flex items-baseline justify-between gap-2 text-xs"
                              >
                                <span className={ex.archived ? "text-zinc-400 line-through" : ""}>
                                  {ex.name}
                                </span>
                                <span className="shrink-0 text-zinc-500 tabular-nums dark:text-zinc-400">
                                  {details ? `${details} · ` : ""}
                                  {ex.doneAt}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {history.changes.length > 0 && (
            <section className="rounded-2xl bg-white p-4 shadow-sm dark:bg-zinc-800">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Ajustes recentes ({history.changes.length})
              </h2>
              <ul className="flex flex-col divide-y divide-zinc-100 text-xs dark:divide-zinc-700/70">
                {history.changes.map((c, idx) => {
                  const valuesText = summaryOf(c);
                  return (
                    <li key={`${c.at}-${idx}`} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-medium">{c.exerciseName}</span>
                        <span className="shrink-0 text-zinc-400 tabular-nums">{c.at}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                        <span>
                          {EXERCISE_CHANGE_LABELS[c.changeType]}
                          {c.localDate ? ` (${c.localDate})` : ""}
                        </span>
                        {valuesText && (
                          <span className="font-medium text-zinc-800 tabular-nums dark:text-zinc-100">
                            · {valuesText}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-medium dark:bg-zinc-700 dark:text-zinc-200">
                          {CHANGE_SOURCE_LABELS[c.source]}
                        </span>
                        {c.actorName && <span>por {c.actorName}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
