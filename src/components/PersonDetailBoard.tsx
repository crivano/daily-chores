"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { redirectIfUnauthorized } from "@/lib/appShell";
import { ACCESS_SCOPE_META, type AccessScope } from "@/lib/domain/access";
import type { TaskDTO } from "@/lib/dto";
import { DayBoard } from "./DayBoard";
import { PersonWorkoutHistory } from "./PersonWorkoutHistory";
import { StatsBoard } from "./StatsBoard";
import { TasksManager } from "./TasksManager";

type Tab = "stats" | "day" | "plan" | "workouts";

interface PersonInfo {
  id: string;
  name: string | null;
  email: string;
  scopes: AccessScope[];
}

export function PersonDetailBoard({ person }: { person: PersonInfo }) {
  const hasWorkout = person.scopes.includes("WORKOUT");
  const hasMeal = person.scopes.includes("MEAL");
  const hasBoth = hasMeal && hasWorkout;

  const [tab, setTab] = useState<Tab>("stats");
  const [statsScope, setStatsScope] = useState<"ALL" | AccessScope>("ALL");
  const [tasks, setTasks] = useState<TaskDTO[] | null>(null);
  const [tasksError, setTasksError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const loadTasks = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setTasksError(false);
    try {
      const res = await fetch(`/api/people/${person.id}/tasks`, {
        signal: ac.signal,
        cache: "no-store",
      });
      if (redirectIfUnauthorized(res)) return;
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { tasks: TaskDTO[] };
      if (ac.signal.aborted) return;
      setTasks(json.tasks);
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || ac.signal.aborted) return;
      setTasksError(true);
    }
  }, [person.id]);

  useEffect(() => {
    if (tab !== "plan") return;
    const t = setTimeout(() => void loadTasks(), 0);
    return () => clearTimeout(t);
  }, [tab, loadTasks]);

  const effectiveKind = hasBoth ? (statsScope === "ALL" ? null : statsScope) : person.scopes[0];
  const showMealAdherence = effectiveKind === "MEAL";

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "stats", label: "Estatísticas" },
    { id: "day", label: "Dia" },
    { id: "plan", label: "Plano" },
    ...(hasWorkout ? [{ id: "workouts" as const, label: "Treinos" }] : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        <Link
          href="/people"
          className="self-start text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
        >
          ← Pessoas
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight">
              {person.name ?? person.email}
            </h1>
            {person.name && (
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{person.email}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {person.scopes.map((s) => (
              <span
                key={s}
                className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                {ACCESS_SCOPE_META[s].label}
              </span>
            ))}
          </div>
        </div>
      </header>

      <div className="flex rounded-2xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`h-9 flex-1 rounded-xl text-xs font-semibold transition ${
              tab === t.id
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "stats" && (
        <div className="flex flex-col gap-3">
          {hasBoth && (
            <div className="flex rounded-xl bg-zinc-200/70 p-1 self-start dark:bg-zinc-800">
              {(
                [
                  ["ALL", "Todos"],
                  ["MEAL", "Refeições"],
                  ["WORKOUT", "Treinos"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatsScope(val)}
                  className={`h-8 rounded-lg px-3 text-xs font-semibold transition ${
                    statsScope === val
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                      : "text-zinc-600 dark:text-zinc-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <StatsBoard
            apiBase={`/api/people/${person.id}/stats`}
            kindFilter={effectiveKind}
            showMealAdherence={showMealAdherence}
            embedded
          />
        </div>
      )}

      {tab === "day" && (
        <DayBoard
          userId={person.id}
          apiBase={`/api/people/${person.id}`}
          useCache={false}
          syncUrl={false}
          gamified={false}
          onEmptyCta={() => setTab("plan")}
        />
      )}

      {tab === "plan" && (
        tasks ? (
          <TasksManager
            tasks={tasks}
            apiBase={`/api/people/${person.id}/tasks`}
            allowedKinds={person.scopes}
            onMutated={() => void loadTasks()}
            embedded
          />
        ) : tasksError ? (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm dark:bg-zinc-800">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Não foi possível carregar o plano.
            </p>
            <button
              type="button"
              onClick={() => void loadTasks()}
              className="mt-3 h-10 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white"
            >
              Tentar de novo
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-zinc-800" />
            ))}
          </div>
        )
      )}

      {tab === "workouts" && hasWorkout && <PersonWorkoutHistory personId={person.id} />}
    </div>
  );
}
