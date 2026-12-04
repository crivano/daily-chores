"use client";

import { rankMeta, type SettlementReportDTO } from "@/lib/domain/gamification";

interface Props {
  reports: SettlementReportDTO[];
  onClose: () => void;
}

export function SettlementModal({ reports, onClose }: Props) {
  if (reports.length === 0) return null;

  const hasNegative = reports.some((r) => r.outcome === "MISSED" || r.collapsed);
  const totalXp = reports.reduce((s, r) => s + r.xpDelta, 0);
  const totalCoins = reports.reduce((s, r) => s + r.coinsDelta, 0);
  const totalHp = reports.reduce((s, r) => s + r.hpDelta, 0);

  return (
    <div data-pull-ignore className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label="Fechar resumo"
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Resumo do fechamento diário"
        className="relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="text-center">
          <p className="text-3xl">{hasNegative ? "🩹" : "🌟"}</p>
          <h2 className="mt-1 text-lg font-bold tracking-tight">
            {hasNegative ? "Enquanto você esteve fora..." : "Fechamento do dia!"}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Resumo dos {reports.length} dia(s) fechado(s) recentemente
          </p>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-zinc-50 p-2.5 dark:bg-zinc-800">
            <p className="text-[11px] font-medium text-zinc-500">XP</p>
            <p className={`text-sm font-bold tabular-nums ${totalXp >= 0 ? "text-indigo-600 dark:text-indigo-400" : "text-rose-600"}`}>
              {totalXp >= 0 ? `+${totalXp}` : totalXp}
            </p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-2.5 dark:bg-zinc-800">
            <p className="text-[11px] font-medium text-zinc-500">Moedas</p>
            <p className={`text-sm font-bold tabular-nums ${totalCoins >= 0 ? "text-amber-600 dark:text-amber-400" : "text-rose-600"}`}>
              {totalCoins >= 0 ? `+${totalCoins}` : totalCoins} 🪙
            </p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-2.5 dark:bg-zinc-800">
            <p className="text-[11px] font-medium text-zinc-500">HP</p>
            <p className={`text-sm font-bold tabular-nums ${totalHp >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"}`}>
              {totalHp >= 0 ? `+${totalHp}` : totalHp} ❤️
            </p>
          </div>
        </div>

        <ul className="mt-4 flex flex-col gap-2">
          {reports.map((r) => {
            const rankChanged = r.prevRank !== r.newRank;
            const badge =
              r.outcome === "PERFECT"
                ? "🎯 Perfeito"
                : r.outcome === "GOOD"
                  ? "👍 Bom"
                  : r.outcome === "SHIELDED"
                    ? "🛡️ Escudo"
                    : "⚠️ Relaxou";
            const tone =
              r.outcome === "PERFECT"
                ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                : r.outcome === "GOOD" || r.outcome === "SHIELDED"
                  ? "border-indigo-200 bg-indigo-50/70 dark:border-indigo-500/30 dark:bg-indigo-500/10"
                  : "border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10";
            return (
              <li key={r.localDate} className={`rounded-2xl border p-3 text-xs ${tone}`}>
                <div className="flex items-center justify-between font-bold">
                  <span>{r.localDate}</span>
                  <span>{badge}</span>
                </div>
                <p className="mt-1 text-zinc-700 dark:text-zinc-200">{r.summary}</p>
                {r.regressedStage && (
                  <p className="mt-1 font-semibold text-rose-600 dark:text-rose-400">
                    O mascote regrediu 1 estágio e ficou doente! Retome 2 dias bons para recuperar.
                  </p>
                )}
                {(r.curedSickness || r.recoveredStage) && (
                  <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-300">
                    Recuperação completa! O mascote voltou à forma!
                  </p>
                )}
                {rankChanged && (
                  <p className="mt-1 font-semibold">
                    Patente: {rankMeta(r.prevRank).emoji} {rankMeta(r.prevRank).label} →{" "}
                    {rankMeta(r.newRank).emoji} {rankMeta(r.newRank).label}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 flex h-11 w-full items-center justify-center rounded-2xl border-b-[3px] border-indigo-800 bg-indigo-600 text-sm font-bold text-white transition active:translate-y-0.5"
        >
          Continuar
        </button>
      </div>
    </div>
  );
}
