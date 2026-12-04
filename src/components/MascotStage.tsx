"use client";

import Link from "next/link";

import { STAGE_LABELS, type MascotMood, type MascotSummaryDTO } from "@/lib/domain/gamification";
import { MascotAvatar } from "./MascotAvatar";

interface MascotStageProps {
  mascot: MascotSummaryDTO;
  dayDone: number;
  dayTotal: number;
  bubbleText?: string | null;
  moodOverride?: MascotMood | null;
  animation?: "idle" | "celebrate" | "hurt";
}

export function MascotStage({
  mascot,
  dayDone,
  dayTotal,
  bubbleText,
  moodOverride,
  animation = "idle",
}: MascotStageProps) {
  const effectiveMood = moodOverride ?? mascot.mood;
  const hpPct = Math.round((mascot.hp / mascot.maxHp) * 100);
  const xpPct = Math.round(mascot.levelProgress * 100);
  const dayPct = dayTotal > 0 ? Math.min(100, Math.round((dayDone / dayTotal) * 100)) : 0;

  const hpBarColor =
    hpPct >= 65 ? "bg-emerald-500" : hpPct >= 35 ? "bg-amber-500" : "bg-rose-500";

  const statusLine = mascot.isSick
    ? `Doente — complete ${mascot.recoveryNeeded - mascot.recoveryDays} dia(s) bom(ns) ou use um Elixir`
    : mascot.stagePenalty > 0
      ? `Regredido de ${STAGE_LABELS[mascot.baseStage]} — ${mascot.recoveryDays}/${mascot.recoveryNeeded} dias para recuperar`
      : null;

  return (
    <section className="mb-5 rounded-3xl border border-zinc-200/80 border-b-[3px] bg-white p-3.5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-stretch gap-3.5">
        {/* Palco do Mascote (link direto para o Hub /mascot) */}
        <Link
          href="/mascot"
          aria-label={`Abrir perfil e loja de ${mascot.name}`}
          className="group relative shrink-0 self-center rounded-2xl ring-2 ring-zinc-200/80 transition active:scale-[0.97] dark:ring-zinc-700/80"
        >
          <MascotAvatar
            species={mascot.species}
            stage={mascot.stage}
            mood={effectiveMood}
            hat={mascot.effectiveHat}
            accessory={mascot.effectiveAccessory}
            backdrop={mascot.effectiveBackdrop}
            animation={animation}
            className="h-24 w-24 sm:h-28 sm:w-28"
          />
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-bold text-zinc-700 shadow-sm transition group-hover:border-indigo-300 group-hover:text-indigo-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            Nv. {mascot.level} · Loja
          </span>
        </Link>

        {/* HUD do Mascote */}
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Link href="/mascot" className="truncate text-base font-bold tracking-tight hover:underline">
                  {mascot.name}
                </Link>
                <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {mascot.stageLabel}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <span title="Patente atual">
                  {mascot.rankEmoji} {mascot.rankLabel}
                </span>
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <span className="text-orange-600 dark:text-orange-400" title="Sequência de dias">
                  🔥 {mascot.streak}d{mascot.multiplier > 1 ? ` (${mascot.multiplier}x)` : ""}
                </span>
                {mascot.shieldCount > 0 && (
                  <span title={`${mascot.shieldCount} Escudo(s) de Sequência ativo(s)`}>
                    🛡️{mascot.shieldCount}
                  </span>
                )}
              </div>
            </div>

            <Link
              href="/mascot"
              className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-800 transition active:scale-95 dark:bg-amber-500/20 dark:text-amber-300"
              title="Moedas para a loja do mascote"
            >
              <span>🪙</span>
              <span>{mascot.coins}</span>
            </Link>
          </div>

          {/* Barras HP e XP */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-7 text-[11px] font-bold text-rose-500">❤️</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${hpBarColor}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="w-11 text-right text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                {mascot.hp}/{mascot.maxHp}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-7 text-[11px] font-bold text-indigo-500">XP</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <span className="w-11 text-right text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400">
                {mascot.currentLevelXp}/{mascot.nextLevelXp}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Balão de reação ou alerta de recuperação */}
      {(bubbleText || statusLine) && (
        <div
          className={`mt-3 rounded-2xl px-3 py-2 text-xs font-medium ${
            statusLine && !bubbleText
              ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
              : "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
          }`}
        >
          {bubbleText ?? statusLine}
        </div>
      )}

      {/* Progresso de checkboxes do dia */}
      {dayTotal > 0 && (
        <div className="mt-3 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-zinc-700 dark:text-zinc-200">
              {dayDone === dayTotal
                ? "Dia Perfeito alcançado! 🎉"
                : `${dayDone} de ${dayTotal} checkboxes feitos`}
            </span>
            <span className="font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
              {dayPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                dayDone === dayTotal ? "bg-emerald-500" : "bg-indigo-500"
              }`}
              style={{ width: `${dayPct}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
