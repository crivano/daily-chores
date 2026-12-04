"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

import { MascotOnboardingModal } from "./MascotOnboardingModal";
import { MascotStage } from "./MascotStage";
import { ProgressRing } from "./ProgressRing";
import { RefreshingPill } from "./RefreshingPill";
import { SettlementModal } from "./SettlementModal";
import { TaskRow, type FloatingRewardBadge } from "./TaskRow";
import type { ExerciseMutation } from "./WorkoutExercises";
import { DAY_CHANGED_EVENT } from "@/lib/clientEvents";
import { redirectIfUnauthorized } from "@/lib/appShell";
import { readDayCache, writeDayCache } from "@/lib/dayCache";
import type { DayPayload, DayTaskDTO } from "@/lib/domain/day";
import type { GameDeltaDTO, MascotMood, SettlementReportDTO } from "@/lib/domain/gamification";
import { DEFAULT_TZ, addDays, dateInTZ, isValidLocalDate } from "@/lib/domain/schedule";
import { STATE_META, type TaskState } from "@/lib/domain/states";
import { playBombSound, playCheckSound, playLevelUpSound, playPerfectSound } from "@/lib/sound";

/** "Hoje" segundo o fuso do navegador — só para achar a chave do cache; o servidor corrige. */
function todayBrowserTz(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return dateInTZ(new Date(), tz || DEFAULT_TZ);
  } catch {
    return dateInTZ(new Date(), DEFAULT_TZ);
  }
}

/** Debounce da persistência de estado por tarefa (ms). */
const STATE_DEBOUNCE_MS = 500;

/** Arrasto para baixo (px) que dispara a recarga no puxar-para-baixo. */
const PULL_REFRESH_THRESHOLD = 90;

/** Arrasto horizontal (px) que troca de dia (esquerda = próximo, direita = anterior). */
const SWIPE_DAY_THRESHOLD = 70;

/** Alvos onde o arrasto horizontal não troca de dia (campos de texto, diálogos). */
const SWIPE_IGNORE_SELECTOR = "input, textarea, select, [contenteditable], [role=dialog], [data-swipe-ignore]";

/** Burst de mudanças de estado de uma tarefa esperando o debounce. */
interface PendingState {
  timer: ReturnType<typeof setTimeout> | null; // null = nada agendado
  inFlight: boolean; // POST do burst em andamento
  status: TaskState; // último estado escolhido (otimista, não confirmado)
  sent: TaskState | null; // último estado gravado no servidor
  date: string; // dia do burst ("YYYY-MM-DD" do primeiro toque)
  baseline: TaskState; // estado pré-burst — alvo do rollback
  resolvers: Array<(ok: boolean) => void>; // um resolvedor por toque já enviado
}

function findTaskRow(day: DayPayload, taskId: string): DayTaskDTO | null {
  return (
    day.tasks.timed.find((t) => t.taskId === taskId) ??
    day.tasks.timeless.find((t) => t.taskId === taskId) ??
    null
  );
}

/** Patch otimista de estado com contadores recalculados (mesma regra do servidor). */
function withTaskState(day: DayPayload, taskId: string, status: TaskState): DayPayload {
  const patch = (t: DayTaskDTO): DayTaskDTO => (t.taskId === taskId ? { ...t, state: status } : t);
  const tasks = {
    timed: day.tasks.timed.map(patch),
    timeless: day.tasks.timeless.map(patch),
  };
  const all = [...tasks.timed, ...tasks.timeless];
  return {
    ...day,
    tasks,
    concluded: all.filter((t) => STATE_META[t.state].conclusive).length,
    cancelled: all.filter((t) => t.state === "CANCELLED").length,
  };
}

/** Repõe otimismo ainda pendente sobre um payload do servidor (mesmo dia). */
function mergePendingStates(day: DayPayload, pending: Map<string, PendingState>): DayPayload {
  let out = day;
  for (const [taskId, p] of pending) {
    if (p.date !== day.date || p.status === p.sent) continue;
    out = withTaskState(out, taskId, p.status);
  }
  return out;
}

/**
 * Painel do dia (client): pinta imediatamente do cache localStorage do dia e
 * revalida com GET /api/day. Mutações são otimistas; mudanças de estado são
 * debounced (STATE_DEBOUNCE_MS por tarefa — toques em sequência viram um único
 * POST com o estado final). A resposta traz o payload completo do dia (shifts
 * em cadeia inclusos).
 *
 * Sem polling: o payload é (re)carregado apenas ao abrir/voltar para a página,
 * ao trocar de data, quando outra ilha muta o dia (evento global), quando um
 * push chega com a aba aberta e no gesto de puxar-para-baixo (celular), que
 * força a recarga.
 *
 * Navegação entre dias: setas do cabeçalho, arrastar na horizontal (celular)
 * ou ←/→ no teclado. Dias futuros são navegáveis para adiantar tarefas.
 */
interface DayBoardProps {
  userId: string;
  apiBase?: string;
  useCache?: boolean;
  syncUrl?: boolean;
  gamified?: boolean;
  onEmptyCta?: (() => void) | null;
}

export function DayBoard({
  userId,
  apiBase = "",
  useCache = true,
  syncUrl = true,
  gamified = apiBase === "",
  onEmptyCta,
}: DayBoardProps) {
  const dayUrl = apiBase ? `${apiBase}/day` : "/api/day";
  const completionsUrl = apiBase ? `${apiBase}/completions` : "/api/completions";
  const exerciseLogUrl = apiBase ? `${apiBase}/exercises/log` : "/api/exercises/log";

  // ?d= resolvido no inicializador (SSR não tem window → hoje). O primeiro
  // render client ainda é esqueleto (day=null), então não há mismatch.
  const [viewD, setViewD] = useState<string | null>(() => {
    if (!syncUrl || typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search).get("d");
    return q && isValidLocalDate(q) ? q : null;
  });
  const [day, setDay] = useState<DayPayload | null>(null);
  const [loadError, setLoadError] = useState(false);
  /** Tela pintada do cache local à espera da rede (ou rede falhou). */
  const [cacheState, setCacheState] = useState<"refreshing" | "offline" | null>(null);

  // Estados efêmeros de gamificação (animações, balão do mascote, conquistas, fechamento)
  const [rewardBadges, setRewardBadges] = useState<Record<string, FloatingRewardBadge>>({});
  const [mascotAnim, setMascotAnim] = useState<"idle" | "celebrate" | "hurt">("idle");
  const [moodOverride, setMoodOverride] = useState<MascotMood | null>(null);
  const [bubbleText, setBubbleText] = useState<string | null>(null);
  const [achievementToast, setAchievementToast] = useState<GameDeltaDTO["unlockedAchievements"][number] | null>(null);
  const [pendingSettlements, setPendingSettlements] = useState<SettlementReportDTO[]>([]);
  const [settledDone, setSettledDone] = useState<{ date: string; ids: string[] }>({ date: "", ids: [] });
  const settledDoneRef = useRef<{ date: string; ids: Set<string> } | null>(null);
  const touchedIdsRef = useRef(new Set<string>());
  const seenSettlementsRef = useRef(new Set<string>());
  const badgeCounterRef = useRef(1);
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const viewDRef = useRef<string | null>(null);
  const dayRef = useRef<DayPayload | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(new Map<string, PendingState>());
  useEffect(() => {
    viewDRef.current = viewD;
  }, [viewD]);

  /** Escreve o dia no estado e sincroniza o ref na hora (sem esperar efeito). */
  function commitDay(next: DayPayload) {
    dayRef.current = next;
    setDay(next);
  }

  /**
   * Congela quais tarefas pertencem à seção "Concluídas" até a próxima
   * abertura/revalidação da tela — evita que a linha pule de lugar no clique.
   */
  function snapshotSettledDone(d: DayPayload, resetTouched: boolean) {
    if (!gamified) return;
    const all = [...d.tasks.timed, ...d.tasks.timeless];
    const prevSameDate = settledDoneRef.current?.date === d.date ? settledDoneRef.current.ids : null;
    if (resetTouched) touchedIdsRef.current.clear();
    const nextIds = new Set<string>();
    for (const t of all) {
      if (!resetTouched && prevSameDate && touchedIdsRef.current.has(t.taskId)) {
        if (prevSameDate.has(t.taskId)) nextIds.add(t.taskId);
      } else if (t.state !== "NONE") {
        nextIds.add(t.taskId);
      }
    }
    settledDoneRef.current = { date: d.date, ids: nextIds };
    setSettledDone({ date: d.date, ids: Array.from(nextIds) });
  }

  /** Payload do servidor na tela, preservando otimismo pendente; cache = verdade. */
  function applyServerDay(fresh: DayPayload) {
    commitDay(mergePendingStates(fresh, pendingRef.current));
    if (useCache) writeDayCache(userId, fresh);
    if (gamified && fresh.settlements && fresh.settlements.length > 0) {
      const unseen = fresh.settlements.filter((s) => !seenSettlementsRef.current.has(s.localDate));
      if (unseen.length > 0) {
        for (const s of unseen) seenSettlementsRef.current.add(s.localDate);
        setPendingSettlements((prev) => [...prev, ...unseen]);
      }
    }
  }

  /** Dispara animações, som, vibração e balão do mascote após uma mutação. */
  function handleGameDelta(delta: GameDeltaDTO | undefined, freshDay: DayPayload) {
    if (!gamified || !delta) return;
    const soundOn = freshDay.gamification?.soundEnabled ?? true;

    if (delta.taskId && (delta.xpDelta !== 0 || delta.coinsDelta !== 0 || delta.hpDelta !== 0)) {
      const badgeId = badgeCounterRef.current++;
      let text = "";
      if (delta.isPenalty) {
        text = `${delta.hpDelta} ❤️${delta.coinsDelta < 0 ? ` · ${delta.coinsDelta} 🪙` : ""}`;
      } else if (delta.xpDelta > 0) {
        text = `+${delta.xpDelta} XP${delta.coinsDelta > 0 ? ` · +${delta.coinsDelta} 🪙` : ""}`;
      } else {
        text = `${delta.xpDelta} XP`;
      }
      setRewardBadges((prev) => ({
        ...prev,
        [delta.taskId!]: { id: badgeId, text, negative: delta.isPenalty || delta.xpDelta < 0 },
      }));
      setTimeout(() => {
        setRewardBadges((prev) => {
          if (prev[delta.taskId!]?.id !== badgeId) return prev;
          const next = { ...prev };
          delete next[delta.taskId!];
          return next;
        });
      }, 1450);
    }

    const dayCompleted = freshDay.total > 0 && freshDay.concluded === freshDay.total;
    if (delta.isPenalty) {
      navigator.vibrate?.([30, 40, 30]);
      playBombSound(soundOn);
      setMascotAnim("hurt");
      setMoodOverride("SHOCKED");
    } else if (delta.xpDelta > 0) {
      navigator.vibrate?.(15);
      if (delta.leveledUp) playLevelUpSound(soundOn);
      else if (dayCompleted) playPerfectSound(soundOn);
      else playCheckSound(soundOn);
      setMascotAnim("celebrate");
      if (delta.leveledUp || dayCompleted) setMoodOverride("ECSTATIC");
    }

    if (delta.bubbleText) setBubbleText(delta.bubbleText);
    if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = setTimeout(() => {
      setMascotAnim("idle");
      setMoodOverride(null);
      setBubbleText(null);
    }, 3200);

    if (delta.unlockedAchievements.length > 0) {
      setAchievementToast(delta.unlockedAchievements[0]);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setAchievementToast(null), 4500);
    }
  }

  /**
   * Bomba do debounce de estado: `immediate=false` (re)arma o timer de
   * STATE_DEBOUNCE_MS; `true` (timer disparou) envia o estado pendente.
   * Toques durante o voo rearmam o timer quando a resposta chega — nunca há
   * dois POSTs da mesma tarefa ao mesmo tempo.
   */
  function pumpState(taskId: string, immediate = false) {
    const entry = pendingRef.current.get(taskId);
    if (!entry || entry.inFlight) return;
    if (!immediate) {
      if (entry.timer !== null) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        entry.timer = null;
        pumpState(taskId, true);
      }, STATE_DEBOUNCE_MS);
      return;
    }
    if (entry.sent === entry.status) {
      pendingRef.current.delete(taskId);
      return;
    }
    entry.inFlight = true;
    const batch = entry.resolvers;
    entry.resolvers = [];
    const { status, date, baseline } = entry;
    void (async () => {
      let ok = false;
      let day: DayPayload | null = null;
      let gameDelta: GameDeltaDTO | undefined;
      try {
        const res = await fetch(completionsUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId, date, status }),
        });
        const json = (await res.json().catch(() => null)) as
          | { ok?: boolean; day?: DayPayload; gameDelta?: GameDeltaDTO }
          | null;
        if (res.ok && json?.day) {
          ok = true;
          day = json.day;
          gameDelta = json.gameDelta;
        }
      } catch {
        // offline — mesma tratativa de falha
      }
      entry.inFlight = false;
      if (ok && day) {
        entry.sent = status;
        entry.baseline = findTaskRow(day, taskId)?.state ?? status;
        if (entry.status === status) pendingRef.current.delete(taskId);
        applyServerDay(day);
        handleGameDelta(gameDelta, day);
      } else if (entry.status === status) {
        // Falhou e nada mais novo pendente: rollback apenas do estado da linha.
        const cur = dayRef.current;
        if (cur) commitDay(withTaskState(cur, taskId, baseline));
        pendingRef.current.delete(taskId);
      }
      // Falhou com toque mais novo pendente: mantém o burst para o reenvio.
      batch.forEach((resolve) => resolve(ok));
      if (pendingRef.current.get(taskId) === entry && entry.status !== entry.sent) {
        pumpState(taskId); // re-debounced toques chegados durante o voo
      }
    })();
  }

  // Versão estável para o flush do unmount (pumpState muda a cada render).
  const pumpRef = useRef(pumpState);
  useEffect(() => {
    pumpRef.current = pumpState;
  });

  // Não perde o último toque se desmontar com debounce pendente.
  useEffect(() => {
    const pending = pendingRef.current;
    return () => {
      for (const [taskId, entry] of pending) {
        if (!entry.inFlight && entry.status !== entry.sent) {
          if (entry.timer !== null) clearTimeout(entry.timer);
          entry.timer = null;
          pumpRef.current(taskId, true);
        }
      }
    };
  }, []);

  /**
   * Busca o payload do dia. `fromCache` pinta o cache imediatamente antes do
   * fetch (troca de data); revalidações (volta à aba, evento, pull) não usam
   * para não regredir o estado vivo.
   */
  const load = useCallback(
    async (target: string | null, opts?: { fromCache?: boolean }) => {
      if (opts?.fromCache && useCache) {
        // Sem cache → esqueleto (evita exibir dados de outro dia durante o load).
        const cached = readDayCache(userId, target ?? todayBrowserTz());
        if (cached) {
          commitDay(cached);
          if (settledDoneRef.current?.date !== cached.date) {
            snapshotSettledDone(cached, true);
          }
        }
        setCacheState(cached ? "refreshing" : null);
      }
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setLoadError(false);
      try {
        const res = await fetch(`${dayUrl}${target ? `?d=${target}` : ""}`, {
          signal: ac.signal,
          cache: "no-store",
        });
        if (redirectIfUnauthorized(res)) return;
        if (!res.ok) throw new Error(String(res.status));
        const fresh = (await res.json()) as DayPayload;
        if (ac.signal.aborted) return;
        const dateChanged = settledDoneRef.current?.date !== fresh.date;
        snapshotSettledDone(fresh, !opts?.fromCache || dateChanged);
        applyServerDay(fresh);
        setCacheState(null);
        // Sem ?d o servidor decide "hoje" — adota (lida com virada de dia).
        setViewD(fresh.today ? null : fresh.date);
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || ac.signal.aborted) return;
        setLoadError(true);
        setCacheState((s) => (s ? "offline" : s));
      }
    },
    // commitDay/applyServerDay são funções do render que só tocam em refs e
    // setters estáveis — a identidade no cleanup não importa aqui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, dayUrl, useCache],
  );

  // Montagem e troca de data: cache primeiro (pintura instantânea), rede em
  // seguida. Agendado em timer para sair do corpo síncrono do efeito; o cleanup
  // cancela cargas obsoletas em navegação rápida entre dias.
  useEffect(() => {
    const t = setTimeout(() => load(viewD, { fromCache: true }), 0);
    return () => clearTimeout(t);
  }, [viewD, load]);

  const handleTick = useCallback(() => {
    load(viewDRef.current);
  }, [load]);

  // Revalida ao (re)abrir a página — no celular, voltar para a aba/app É abrir
  // a página — e quando outra ilha muta o dia (TimezoneSender) ou um push
  // chega com a aba aberta (o SW avisa via postMessage e mostra a notificação).
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") handleTick();
    };
    const onSwMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === "PUSH_RECEIVED") handleTick();
    };
    window.addEventListener(DAY_CHANGED_EVENT, handleTick);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);
    return () => {
      window.removeEventListener(DAY_CHANGED_EVENT, handleTick);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [handleTick]);

  // ---- Gestos de toque (celular) ------------------------------------------
  // Puxar-para-baixo = recarga manual (no lugar do polling); arrastar na
  // horizontal = troca de dia. O indicador e o deslocamento do conteúdo são
  // pintados direto no DOM (refs) para não re-renderizar a lista a cada
  // touchmove; `refreshing` vive em ref porque os listeners são do window.

  const swipeBoxRef = useRef<HTMLDivElement>(null);
  const pullBoxRef = useRef<HTMLDivElement>(null);
  const pullArrowRef = useRef<SVGSVGElement>(null);
  const pullSpinRef = useRef<SVGSVGElement>(null);
  const refreshingRef = useRef(false);

  /** Posiciona o indicador: dy≤0 esconde; `spin` troca a seta pelo spinner. */
  const paintPull = useCallback((dy: number, spin: boolean) => {
    const box = pullBoxRef.current;
    const arrow = pullArrowRef.current;
    const spinner = pullSpinRef.current;
    if (!box || !arrow || !spinner) return;
    const shown = Math.min(72, Math.max(0, dy)); // teto do elástico
    box.style.transform = `translate(-50%, ${shown - 56}px)`;
    box.style.opacity = shown > 0 ? "1" : "0";
    arrow.style.display = spin ? "none" : "block";
    spinner.style.display = spin ? "block" : "none";
  }, []);

  /** Recarga do gesto: segura o spinner no topo até a resposta chegar. */
  const triggerRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    paintPull(48, true);
    try {
      await load(viewDRef.current);
    } finally {
      refreshingRef.current = false;
      paintPull(0, false);
    }
  }, [load, paintPull]);

  /** Desloca o conteúdo do dia durante o arrasto horizontal (sem transição). */
  const paintSwipe = useCallback((dx: number) => {
    const box = swipeBoxRef.current;
    if (!box) return;
    box.style.transition = "none";
    box.style.transform = dx ? `translateX(${dx}px)` : "";
    box.style.opacity = dx ? String(1 - Math.min(0.5, Math.abs(dx) / 500)) : "";
  }, []);

  /** Volta o conteúdo ao lugar; `from` ≠ 0 = entra deslizando daquele lado (dia novo). */
  const settleSwipe = useCallback((from: number) => {
    const box = swipeBoxRef.current;
    if (!box) return;
    if (from) {
      box.style.transition = "none";
      box.style.transform = `translateX(${from}px)`;
      box.style.opacity = "0";
    }
    // Dois frames: o navegador precisa pintar a posição inicial antes da transição.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        box.style.transition = "transform 200ms ease-out, opacity 200ms ease-out";
        box.style.transform = "";
        box.style.opacity = "";
      }),
    );
  }, []);

  /** Navega ±1 dia (passado ou futuro). URL acompanha sem round-trip.
   *  Só muda o estado — o effect de [viewD] lê o cache e dispara o fetch. */
  function navigate(delta: 1 | -1) {
    const base = viewD ?? day?.date;
    const todayD = day?.todayDate;
    if (!base || !todayD) return;
    const target = addDays(base, delta);
    const isToday = target === todayD;
    setViewD(isToday ? null : target);
    if (syncUrl) window.history.replaceState(null, "", isToday ? "/" : `/?d=${target}`);
  }

  // Versão estável para os listeners de gesto/teclado (navigate muda a cada render).
  const navRef = useRef(navigate);
  useEffect(() => {
    navRef.current = navigate;
  });

  useEffect(() => {
    let touchId = -1;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lastDy = 0;
    let canPull = false;
    let canSwipe = false;
    let mode: "pull" | "swipe" | null = null;

    const touchById = (touches: TouchList) => {
      for (let i = 0; i < touches.length; i += 1) {
        if (touches[i].identifier === touchId) return touches[i];
      }
      return null;
    };

    const onTouchStart = (e: TouchEvent) => {
      mode = null;
      lastDx = 0;
      lastDy = 0;
      const target = e.target as Element | null;
      // Um dedo, com o dia na tela, fora dos overlays fixos (bottom nav —
      // data-pull-ignore) e sem recarga em andamento.
      if (
        e.touches.length !== 1 ||
        refreshingRef.current ||
        !dayRef.current ||
        target?.closest?.("[data-pull-ignore]")
      ) {
        touchId = -1;
        return;
      }
      // Pull só no topo da página; swipe em qualquer altura, exceto sobre
      // campos (o arrasto ali é seleção de texto/cursor).
      canPull = window.scrollY <= 0;
      canSwipe = !target?.closest?.(SWIPE_IGNORE_SELECTOR);
      if (!canPull && !canSwipe) {
        touchId = -1;
        return;
      }
      touchId = e.touches[0].identifier;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (touchId < 0 || refreshingRef.current) return;
      const t = touchById(e.touches);
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (!mode) {
        // Descendo e mais vertical que horizontal = pull; claramente horizontal
        // = troca de dia; qualquer outra coisa (subir, diagonal) é scroll
        // comum e o gesto volta ao navegador.
        if (canPull && dy > 8 && dy >= Math.abs(dx)) mode = "pull";
        else if (canSwipe && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) mode = "swipe";
        else if (Math.abs(dy) > 8 || Math.abs(dx) > 10) touchId = -1;
        if (!mode) return;
      }
      if (mode === "swipe") {
        // Não-passivo: trava o scroll vertical enquanto arrasta o dia.
        e.preventDefault();
        lastDx = dx;
        paintSwipe(dx * 0.6); // resistência
        return;
      }
      if (dy <= 0) {
        // Voltou acima do ponto de partida: encerra e devolve ao scroll.
        mode = null;
        paintPull(0, false);
        return;
      }
      // Listener não-passivo: impede o pull-to-refresh nativo (que recarregaria
      // a página inteira) e o rubber-band do iOS — a recarga é nossa, em dados.
      e.preventDefault();
      lastDy = dy;
      paintPull(dy * 0.5, false); // resistência elástica
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchId < 0) return;
      if (touchById(e.changedTouches) === null) return; // outro dedo saiu
      const was = mode;
      touchId = -1;
      mode = null;
      if (was === "swipe") {
        if (Math.abs(lastDx) >= SWIPE_DAY_THRESHOLD) {
          // Esquerda → próximo dia, entrando pela direita (e vice-versa).
          navRef.current(lastDx < 0 ? 1 : -1);
          settleSwipe(lastDx < 0 ? 48 : -48);
        } else {
          settleSwipe(0);
        }
      } else if (was === "pull") {
        if (lastDy >= PULL_REFRESH_THRESHOLD) void triggerRefresh();
        else paintPull(0, false);
      }
    };

    const onTouchCancel = () => {
      const was = mode;
      touchId = -1;
      mode = null;
      if (was === "swipe") settleSwipe(0);
      if (!refreshingRef.current) paintPull(0, false);
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [triggerRefresh, paintPull, paintSwipe, settleSwipe]);

  // ←/→ no teclado trocam o dia (desktop), exceto digitando num campo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if ((e.target as Element | null)?.closest?.(SWIPE_IGNORE_SELECTOR)) return;
      e.preventDefault();
      navRef.current(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function goToday() {
    setViewD(null);
    if (syncUrl) window.history.replaceState(null, "", "/");
  }

  /** Toque no controle de estado: otimista na hora, POST debounced por tarefa. */
  function mutateState(taskId: string, status: TaskState): Promise<boolean> {
    const prev = dayRef.current;
    if (!prev) return Promise.resolve(false);
    touchedIdsRef.current.add(taskId);
    commitDay(withTaskState(prev, taskId, status));
    const existing = pendingRef.current.get(taskId);
    const entry: PendingState =
      existing ?? {
        timer: null,
        inFlight: false,
        status,
        sent: null,
        date: prev.date,
        baseline: findTaskRow(prev, taskId)?.state ?? "NONE",
        resolvers: [],
      };
    if (!existing) pendingRef.current.set(taskId, entry);
    entry.status = status;
    const promise = new Promise<boolean>((resolve) => entry.resolvers.push(resolve));
    pumpState(taskId);
    return promise;
  }

  /** Ajuste de hora de conclusão (salvar no editor) — imediato, sem debounce. */
  async function mutateTime(taskId: string, time: string): Promise<boolean> {
    const prev = dayRef.current;
    if (!prev) return false;
    touchedIdsRef.current.add(taskId);
    const patch = (t: DayTaskDTO): DayTaskDTO =>
      t.taskId !== taskId
        ? t
        : {
            ...t,
            completedAtLabel: time,
            completedAt: new Date().toISOString(),
          };
    commitDay({
      ...prev,
      tasks: {
        timed: prev.tasks.timed.map(patch),
        timeless: prev.tasks.timeless.map(patch),
      },
    });

    try {
      const res = await fetch(completionsUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, date: prev.date, time }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; day?: DayPayload }
        | null;
      if (!res.ok || !json?.day) throw new Error();
      applyServerDay(json.day);
      return true;
    } catch {
      commitDay(prev); // rollback — labels/hora definitivos vêm só do servidor
      return false;
    }
  }

  /**
   * Série: marca/desmarca ou ajusta valores de um exercício — otimista, sem
   * debounce (um POST por toque). A resposta traz o dia inteiro: conclusão
   * automática da série e shifts de cadeia já refletidos.
   */
  async function mutateExercise(taskId: string, exerciseId: string, m: ExerciseMutation): Promise<boolean> {
    const prev = dayRef.current;
    if (!prev) return false;
    touchedIdsRef.current.add(taskId);
    const patch = (t: DayTaskDTO): DayTaskDTO => {
      if (t.taskId !== taskId || !t.workout) return t;
      const exercises = t.workout.exercises.map((e) =>
        e.exerciseId !== exerciseId ? e : { ...e, ...(m.values ?? {}), ...(m.done !== undefined ? { done: m.done } : {}) },
      );
      const done = exercises.filter((e) => e.done && !e.archived).length;
      return { ...t, workout: { ...t.workout, exercises, done } };
    };
    commitDay({
      ...prev,
      tasks: { timed: prev.tasks.timed.map(patch), timeless: prev.tasks.timeless.map(patch) },
    });

    try {
      const res = await fetch(exerciseLogUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exerciseId, date: prev.date, ...m }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; day?: DayPayload; gameDelta?: GameDeltaDTO }
        | null;
      if (!res.ok || !json?.day) throw new Error();
      applyServerDay(json.day);
      handleGameDelta(json.gameDelta, json.day);
      return true;
    } catch {
      commitDay(prev);
      return false;
    }
  }

  if (!day) {
    if (loadError) {
      return (
        <div className="flex flex-col items-center gap-4 rounded-2xl bg-white p-10 text-center shadow-sm dark:bg-zinc-800">
          <p className="text-4xl">⚠️</p>
          <div>
            <p className="font-medium">Não foi possível carregar o dia</p>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Verifique sua conexão e tente de novo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => load(viewDRef.current)}
            className="flex h-11 items-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition active:scale-[0.98]"
          >
            Tentar de novo
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Carregando o dia">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex-1 space-y-2">
            <div className="h-7 w-56 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-700" />
            <div className="h-4 w-36 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-700" />
          </div>
          <div className="h-16 w-16 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-700" />
        </div>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-2xl bg-white shadow-sm dark:bg-zinc-800" />
        ))}
      </div>
    );
  }

  const isFuture = day.date > day.todayDate;
  const allTasks = [...day.tasks.timed, ...day.tasks.timeless];
  const settledDoneSet = settledDone.date === day.date ? new Set(settledDone.ids) : null;
  const topTasks = settledDoneSet
    ? allTasks.filter((t) => !settledDoneSet.has(t.taskId))
    : allTasks.filter((t) => t.state === "NONE");
  const bottomTasks = settledDoneSet
    ? allTasks.filter((t) => settledDoneSet.has(t.taskId))
    : allTasks.filter((t) => t.state !== "NONE");
  const topRemaining = topTasks.filter((t) => t.state === "NONE").length;

  // Indicador do puxar-para-baixo: posição/estado são pintados via refs no
  // efeito do gesto (dayRef guarda o payload; aqui só o markup fixo no topo).
  const pullIndicator = (
    <div
      ref={pullBoxRef}
      aria-hidden
      className="pointer-events-none fixed left-1/2 top-0 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-md dark:bg-zinc-800"
      style={{ transform: "translate(-50%, -56px)", opacity: 0 }}
    >
      <svg
        ref={pullArrowRef}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        className="h-5 w-5 text-zinc-500 dark:text-zinc-400"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 5v14m0 0 5-5m-5 5-5-5" />
      </svg>
      <svg
        ref={pullSpinRef}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400"
        strokeLinecap="round"
        style={{ display: "none" }}
      >
        <path d="M21 12a9 9 0 1 1-9-9" />
      </svg>
    </div>
  );

  return (
    <>
      {pullIndicator}
      <RefreshingPill state={cacheState} />

      {/* Toast de conquista desbloqueada */}
      {achievementToast && (
        <div
          role="status"
          className="fixed inset-x-4 top-4 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-3 shadow-lg dark:border-amber-600/50 dark:bg-zinc-900"
        >
          <span className="text-2xl">{achievementToast.emoji}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Conquista desbloqueada!
            </p>
            <p className="truncate text-sm font-bold">{achievementToast.title}</p>
          </div>
          <span className="shrink-0 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-500/25 dark:text-amber-300">
            +{achievementToast.rewardCoins} 🪙
          </span>
        </div>
      )}

      {/* Alvo do arrasto horizontal (transform/opacity pintados via ref). */}
      <div ref={swipeBoxRef}>
      {gamified ? (
        <>
          <header className="mb-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="Dia anterior"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-5 w-5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <h1 className="min-w-0 flex-1 text-center text-base font-bold capitalize leading-tight tracking-tight">
                {day.dateLabel}
              </h1>
              <button
                type="button"
                onClick={() => navigate(1)}
                aria-label="Próximo dia"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-5 w-5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
            {day.tzDefaulted && (
              <p className="mt-1 text-center text-xs text-amber-600 dark:text-amber-400">
                Usando o fuso padrão ({DEFAULT_TZ}) — ajuste em Ajustes.
              </p>
            )}
            {!day.today && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={goToday}
                  className="flex h-7 items-center rounded-full bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition active:scale-[0.98] dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  Voltar para hoje
                </button>
                {isFuture && (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    Dia futuro — marcações adiantam a tarefa
                  </span>
                )}
              </div>
            )}
          </header>

          {day.gamification && (
            <MascotStage
              mascot={day.gamification}
              dayDone={day.concluded}
              dayTotal={day.total}
              bubbleText={bubbleText}
              moodOverride={moodOverride}
              animation={mascotAnim}
            />
          )}
        </>
      ) : (
        <header className="mb-6 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="Dia anterior"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-700"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-5 w-5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m15 18-6-6 6-6" />
                </svg>
              </button>
              <h1 className="min-w-0 flex-1 text-lg font-semibold capitalize leading-tight tracking-tight">
                {day.dateLabel}
              </h1>
              <button
                type="button"
                onClick={() => navigate(1)}
                aria-label="Próximo dia"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-100 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-700"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="h-5 w-5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
            {day.tzDefaulted && (
              <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                Usando o fuso padrão ({DEFAULT_TZ}) — ajuste em Ajustes.
              </p>
            )}
            <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
              {day.total === 0
                ? day.today
                  ? "Nada previsto para hoje"
                  : "Nada previsto neste dia"
                : day.concluded === day.total
                  ? "Dia concluído! 🎉"
                  : `${day.concluded} de ${day.total} concluídas`}
              {day.cancelled > 0 && ` · ${day.cancelled} cancelada${day.cancelled > 1 ? "s" : ""}`}
            </p>
            {!day.today && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={goToday}
                  className="flex h-7 items-center rounded-full bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition active:scale-[0.98] dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  Voltar para hoje
                </button>
                {isFuture && (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                    Dia futuro — marcações adiantam a tarefa
                  </span>
                )}
              </div>
            )}
          </div>
          <ProgressRing done={day.concluded} total={day.total} />
        </header>
      )}

      {day.total === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-zinc-200/80 border-b-[3px] bg-white p-10 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-4xl">🌤️</p>
          <div>
            <p className="font-semibold">Nenhuma tarefa {day.today ? "para hoje" : "neste dia"}</p>
            {day.today && (
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                Cadastre uma rotina e ela aparece aqui nos dias certos.
              </p>
            )}
          </div>
          {day.today && onEmptyCta !== null && (
            onEmptyCta ? (
              <button
                type="button"
                onClick={onEmptyCta}
                className="flex h-11 items-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition active:scale-[0.98]"
              >
                Criar tarefa
              </button>
            ) : (
              <Link
                href="/tasks"
                className="flex h-11 items-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white transition active:scale-[0.98]"
              >
                Criar tarefa
              </Link>
            )
          )}
        </div>
      ) : gamified ? (
        <>
          {topTasks.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-zinc-400">
                {topRemaining > 0 ? `Para marcar (${topRemaining})` : "Tudo marcado! 🎉"}
              </h2>
              <ul className="flex flex-col gap-2.5">
                {topTasks.map((t) => (
                  <TaskRow
                    key={t.taskId}
                    task={t}
                    gamified
                    rewardBadge={rewardBadges[t.taskId] ?? null}
                    onSetState={(status) => mutateState(t.taskId, status)}
                    onSetTime={(time) => mutateTime(t.taskId, time)}
                    onMutateExercise={(exerciseId, m) => mutateExercise(t.taskId, exerciseId, m)}
                  />
                ))}
              </ul>
            </section>
          )}

          {bottomTasks.length > 0 && (
            <section className={topTasks.length > 0 ? "mt-6" : ""}>
              <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wider text-zinc-400">
                Concluídas ({bottomTasks.length})
              </h2>
              <ul className="flex flex-col gap-2">
                {bottomTasks.map((t) => (
                  <TaskRow
                    key={t.taskId}
                    task={t}
                    gamified
                    rewardBadge={rewardBadges[t.taskId] ?? null}
                    onSetState={(status) => mutateState(t.taskId, status)}
                    onSetTime={(time) => mutateTime(t.taskId, time)}
                    onMutateExercise={(exerciseId, m) => mutateExercise(t.taskId, exerciseId, m)}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {day.tasks.timed.map((t) => (
              <TaskRow
                key={t.taskId}
                task={t}
                onSetState={(status) => mutateState(t.taskId, status)}
                onSetTime={(time) => mutateTime(t.taskId, time)}
                onMutateExercise={(exerciseId, m) => mutateExercise(t.taskId, exerciseId, m)}
              />
            ))}
          </ul>

          {day.tasks.timeless.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Sem horário
              </h2>
              <ul className="flex flex-col gap-2">
                {day.tasks.timeless.map((t) => (
                  <TaskRow
                    key={t.taskId}
                    task={t}
                    onSetState={(status) => mutateState(t.taskId, status)}
                    onSetTime={(time) => mutateTime(t.taskId, time)}
                    onMutateExercise={(exerciseId, m) => mutateExercise(t.taskId, exerciseId, m)}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      </div>

      {gamified && day.gamification && !day.gamification.onboarded && (
        <MascotOnboardingModal
          initialSpecies={day.gamification.species}
          initialName={day.gamification.name}
          onComplete={() => load(viewDRef.current)}
        />
      )}

      {gamified && day.gamification?.onboarded && pendingSettlements.length > 0 && (
        <SettlementModal
          reports={pendingSettlements}
          onClose={() => setPendingSettlements([])}
        />
      )}
    </>
  );
}
