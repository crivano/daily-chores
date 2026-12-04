"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { redirectIfUnauthorized } from "@/lib/appShell";
import { ACCESS_SCOPE_META, type AccessScope } from "@/lib/domain/access";
import { DEFAULT_TZ, addDays, dateInTZ } from "@/lib/domain/schedule";
import type { PeopleSummaryPayload, PersonSummaryDTO } from "@/lib/people";

type DaysOption = 7 | 14 | 30;
type ScopeFilter = "ALL" | AccessScope;

function browserToday(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ;
    return dateInTZ(new Date(), tz);
  } catch {
    return dateInTZ(new Date(), DEFAULT_TZ);
  }
}

function activityLabel(daysSince: number | null): { text: string; tone: string } {
  if (daysSince == null) {
    return { text: "Sem registros", tone: "bg-zinc-100 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300" };
  }
  if (daysSince === 0) {
    return { text: "Hoje", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" };
  }
  if (daysSince === 1) {
    return { text: "Ontem", tone: "bg-zinc-100 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200" };
  }
  if (daysSince >= 4) {
    return { text: `Há ${daysSince} dias`, tone: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" };
  }
  return { text: `Há ${daysSince} dias`, tone: "bg-zinc-100 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300" };
}

export function PeopleBoard() {
  const router = useRouter();
  const [days, setDays] = useState<DaysOption>(7);
  const [search, setSearch] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("ALL");
  const [data, setData] = useState<PeopleSummaryPayload | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  const load = useCallback(async (numDays: DaysOption) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setError(false);
    setRefreshing(true);
    try {
      const today = browserToday();
      const from = addDays(today, -(numDays - 1));
      const res = await fetch(`/api/people?from=${from}&to=${today}`, {
        signal: ac.signal,
        cache: "no-store",
      });
      if (redirectIfUnauthorized(res)) return;
      if (!res.ok) throw new Error(String(res.status));
      const payload = (await res.json()) as PeopleSummaryPayload;
      if (ac.signal.aborted) return;
      setData(payload);
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || ac.signal.aborted) return;
      setError(true);
    } finally {
      if (!ac.signal.aborted) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(days), 0);
    return () => clearTimeout(t);
  }, [days, load]);

  const hasMealAndWorkout = useMemo(() => {
    if (!data) return false;
    const allScopes = new Set<AccessScope>(data.professionalScopes);
    for (const p of data.people) {
      for (const s of p.scopes) allScopes.add(s);
    }
    return allScopes.has("MEAL") && allScopes.has("WORKOUT");
  }, [data]);

  const filteredPeople = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.people.filter((p) => {
      if (scopeFilter !== "ALL" && !p.scopes.includes(scopeFilter)) return false;
      if (!q) return true;
      return (p.name ?? "").toLowerCase().includes(q) || p.email.toLowerCase().includes(q);
    });
  }, [data, search, scopeFilter]);

  async function unlink(person: PersonSummaryDTO) {
    const label = person.name ?? person.email;
    if (!window.confirm(`Desvincular "${label}" da sua lista?`)) return;
    setBusyId(person.accessId);
    try {
      const res = await fetch(`/api/access/${person.accessId}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Não foi possível desvincular.");
      }
      setData((prev) =>
        prev ? { ...prev, people: prev.people.filter((p) => p.accessId !== person.accessId) } : prev,
      );
      showToast(`${label} desvinculado.`);
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao desvincular.");
    } finally {
      setBusyId(null);
    }
  }

  async function copyInvite() {
    if (!data) return;
    if (data.invite) {
      try {
        await navigator.clipboard.writeText(data.invite.url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        showToast("Link copiado!");
      } catch {
        showToast("Não foi possível copiar o link.");
      }
      return;
    }

    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json().catch(() => ({}))) as {
        invite?: PeopleSummaryPayload["invite"];
        error?: string;
      };
      if (!res.ok || !json.invite) throw new Error(json.error ?? "Falha ao gerar link.");
      const created = json.invite;
      setData((prev) => (prev ? { ...prev, invite: created } : prev));
      await navigator.clipboard.writeText(created.url).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      showToast("Link gerado e copiado!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Erro ao gerar link.");
    }
  }

  if (!data) {
    if (error) {
      return (
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-white p-10 text-center shadow-sm dark:bg-zinc-800">
          <p className="text-4xl">⚠️</p>
          <div>
            <p className="font-medium">Não foi possível carregar as pessoas</p>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Verifique sua conexão e tente de novo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load(days)}
            className="flex h-11 items-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition active:scale-[0.98]"
          >
            Tentar de novo
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Carregando pessoas">
        <div className="h-7 w-40 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-700" />
        <div className="h-11 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-700" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-zinc-800" />
        ))}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-4 transition-opacity duration-150 data-[refreshing=true]:opacity-60"
      data-refreshing={refreshing}
    >
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Pessoas</h1>
        <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
          Resumo dos últimos {days} dias
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
          {([7, 14, 30] as DaysOption[]).map((opt) => (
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

        {hasMealAndWorkout && (
          <div className="flex rounded-xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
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
                onClick={() => setScopeFilter(val)}
                className={`h-8 rounded-lg px-2.5 text-xs font-semibold transition ${
                  scopeFilter === val
                    ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {data.people.length > 0 && (
        <input
          type="search"
          placeholder="Buscar por nome ou e-mail…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-800"
        />
      )}

      {data.people.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-white p-10 text-center shadow-sm dark:bg-zinc-800">
          <p className="text-4xl">👥</p>
          <div>
            <p className="font-medium">Nenhuma pessoa vinculada ainda</p>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Envie um link de indicação ou peça para o paciente/aluno cadastrar o seu e-mail Google em Ajustes.
            </p>
          </div>
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="rounded-2xl bg-white p-8 text-center text-sm text-zinc-500 shadow-sm dark:bg-zinc-800 dark:text-zinc-400">
          Nenhuma pessoa corresponde aos filtros aplicados.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPeople.map((p) => {
            const act = activityLabel(p.daysSinceActivity);
            return (
              <li
                key={p.accessId}
                className="overflow-hidden rounded-2xl bg-white shadow-sm transition hover:ring-1 hover:ring-indigo-300 dark:bg-zinc-800 dark:hover:ring-indigo-700"
              >
                <Link href={`/people/${p.personId}`} className="block p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{p.name ?? p.email}</p>
                      {p.name && (
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{p.email}</p>
                      )}
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${act.tone}`}>
                      {act.text}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.scopes.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      >
                        {ACCESS_SCOPE_META[s].label}
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-col gap-1.5 text-xs">
                    {p.meal && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900/50">
                        <span className="font-medium text-zinc-600 dark:text-zinc-300">
                          Refeições
                        </span>
                        <div className="flex items-center gap-2.5 tabular-nums">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {Math.round(p.meal.adherenceRate * 100)}% no plano
                          </span>
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {p.meal.onPlan}/{p.meal.due}
                          </span>
                          {p.meal.bombs > 0 && (
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              💣 {p.meal.bombs}
                            </span>
                          )}
                          {p.meal.missed > 0 && (
                            <span className="text-zinc-400 dark:text-zinc-500">
                              {p.meal.missed} faltas
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {p.workout && (
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900/50">
                        <span className="font-medium text-zinc-600 dark:text-zinc-300">
                          Treinos
                        </span>
                        <div className="flex items-center gap-2.5 tabular-nums">
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                            {Math.round(p.workout.conclusionRate * 100)}% concluído
                          </span>
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {p.workout.concluded}/{p.workout.due}
                          </span>
                          {p.workout.missed > 0 && (
                            <span className="text-zinc-400 dark:text-zinc-500">
                              {p.workout.missed} faltas
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </Link>

                <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-2 text-xs dark:border-zinc-700/70">
                  <Link
                    href={`/people/${p.personId}`}
                    className="font-semibold text-indigo-600 dark:text-indigo-400"
                  >
                    Ver detalhes →
                  </Link>
                  <button
                    type="button"
                    disabled={busyId === p.accessId}
                    onClick={() => void unlink(p)}
                    className="text-zinc-400 transition hover:text-red-600 disabled:opacity-50 dark:hover:text-red-400"
                  >
                    Desvincular
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {data.professionalScopes.length > 0 && (
        <section className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3.5 shadow-sm dark:bg-zinc-800">
          <span className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Link de convite
          </span>
          <button
            type="button"
            onClick={() => void copyInvite()}
            className="h-8 rounded-xl bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition active:scale-[0.98] dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            {copied ? "Copiado ✓" : "Copiar link de convite"}
          </button>
        </section>
      )}

      {toast && (
        <div className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-zinc-900 px-4 py-2 text-center text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
          {toast}
        </div>
      )}
    </div>
  );
}
