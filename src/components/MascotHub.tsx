"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { redirectIfUnauthorized } from "@/lib/appShell";
import {
  MASCOT_SPECIES,
  RANKS,
  SPECIES_CATALOG,
  rankMeta,
  type MascotHubDTO,
  type MascotSpecies,
  type ShopCategory,
  type ShopItemStatusDTO,
} from "@/lib/domain/gamification";
import { playBuySound, playCheckSound, playLevelUpSound } from "@/lib/sound";
import { MascotAvatar } from "./MascotAvatar";

type Tab = "shop" | "ranks" | "diary";

const CATEGORY_LABELS: Record<ShopCategory, string> = {
  hat: "Chapéus",
  accessory: "Acessórios",
  backdrop: "Cenários",
  consumable: "Consumíveis",
};

export function MascotHub() {
  const [hub, setHub] = useState<MascotHubDTO | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("shop");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftSpecies, setDraftSpecies] = useState<MascotSpecies>("cat");
  const [anim, setAnim] = useState<"idle" | "celebrate" | "hurt">("idle");

  const load = useCallback(async () => {
    setError(false);
    try {
      const res = await fetch("/api/mascot", { cache: "no-store" });
      if (redirectIfUnauthorized(res)) return;
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as MascotHubDTO;
      setHub(data);
      setDraftName(data.mascot.name);
      setDraftSpecies(data.mascot.species);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  function showMessage(text: string, tone: "ok" | "err" = "ok") {
    setFeedback({ text, tone });
    setTimeout(() => setFeedback(null), 3500);
  }

  function triggerCelebrate() {
    setAnim("celebrate");
    setTimeout(() => setAnim("idle"), 800);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!hub || busyId) return;
    setBusyId("profile");
    try {
      const res = await fetch("/api/mascot", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: draftName, species: draftSpecies, onboarded: true }),
      });
      const json = (await res.json().catch(() => null)) as (MascotHubDTO & { error?: string }) | null;
      if (!res.ok || !json?.mascot) throw new Error(json?.error ?? "Erro ao salvar.");
      setHub(json);
      setEditingProfile(false);
      triggerCelebrate();
      showMessage("Mascote atualizado!");
    } catch (err) {
      showMessage(err instanceof Error ? err.message : "Erro ao salvar.", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSound() {
    if (!hub || busyId) return;
    const next = !hub.mascot.soundEnabled;
    setBusyId("sound");
    try {
      const res = await fetch("/api/mascot", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ soundEnabled: next }),
      });
      const json = (await res.json().catch(() => null)) as MascotHubDTO | null;
      if (res.ok && json?.mascot) {
        setHub(json);
        if (next) playCheckSound(true);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function buyItem(item: ShopItemStatusDTO) {
    if (!hub || busyId) return;
    setBusyId(item.id);
    try {
      const res = await fetch("/api/mascot/shop/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      });
      const json = (await res.json().catch(() => null)) as
        | (MascotHubDTO & { error?: string; unlockedAchievements?: Array<{ title: string }> })
        | null;
      if (!res.ok || !json?.mascot) throw new Error(json?.error ?? "Não foi possível comprar.");
      setHub(json);
      playBuySound(json.mascot.soundEnabled);
      triggerCelebrate();
      const achText = json.unlockedAchievements?.length
        ? ` · Conquista: ${json.unlockedAchievements[0].title}!`
        : "";
      showMessage(`${item.name} adquirido!${achText}`);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : "Erro na compra.", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function equipItem(slot: ShopCategory, itemId: string | null) {
    if (!hub || busyId) return;
    setBusyId(itemId ?? `unequip-${slot}`);
    try {
      const res = await fetch("/api/mascot/equip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slot, itemId }),
      });
      const json = (await res.json().catch(() => null)) as (MascotHubDTO & { error?: string }) | null;
      if (!res.ok || !json?.mascot) throw new Error(json?.error ?? "Não foi possível equipar.");
      setHub(json);
      playCheckSound(json.mascot.soundEnabled);
    } catch (err) {
      showMessage(err instanceof Error ? err.message : "Erro ao equipar.", "err");
    } finally {
      setBusyId(null);
    }
  }

  async function applyConsumable(itemId: string) {
    if (!hub || busyId) return;
    setBusyId(`use-${itemId}`);
    try {
      const res = await fetch("/api/mascot/use", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });
      const json = (await res.json().catch(() => null)) as
        | (MascotHubDTO & { error?: string; message?: string })
        | null;
      if (!res.ok || !json?.mascot) throw new Error(json?.error ?? "Não foi possível usar.");
      setHub(json);
      playLevelUpSound(json.mascot.soundEnabled);
      triggerCelebrate();
      showMessage(json.message ?? "Item utilizado!");
    } catch (err) {
      showMessage(err instanceof Error ? err.message : "Erro ao usar item.", "err");
    } finally {
      setBusyId(null);
    }
  }

  if (!hub) {
    if (error) {
      return (
        <div className="flex flex-col items-center gap-4 rounded-3xl border border-zinc-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-3xl">⚠️</p>
          <p className="text-sm font-medium">Não foi possível carregar o mascote.</p>
          <button
            type="button"
            onClick={() => void load()}
            className="h-10 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white"
          >
            Tentar de novo
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-52 animate-pulse rounded-3xl bg-white dark:bg-zinc-900" />
        <div className="h-11 animate-pulse rounded-2xl bg-white dark:bg-zinc-900" />
        <div className="h-48 animate-pulse rounded-3xl bg-white dark:bg-zinc-900" />
      </div>
    );
  }

  const { mascot, shop, achievements, ledger } = hub;
  const hpPct = Math.round((mascot.hp / mascot.maxHp) * 100);
  const xpPct = Math.round(mascot.levelProgress * 100);
  const potionItem = shop.find((s) => s.id === "item_potion");
  const elixirItem = shop.find((s) => s.id === "item_elixir");
  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-zinc-700 shadow-sm ring-1 ring-zinc-200 transition active:scale-95 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-800"
        >
          ← Hoje
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleSound()}
            disabled={busyId === "sound"}
            aria-label={mascot.soundEnabled ? "Silenciar efeitos sonoros" : "Ativar efeitos sonoros"}
            className="flex h-8 items-center gap-1 rounded-full bg-white px-3 text-xs font-semibold text-zinc-600 shadow-sm ring-1 ring-zinc-200 transition active:scale-95 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800"
          >
            <span>{mascot.soundEnabled ? "🔊" : "🔇"}</span>
            <span>{mascot.soundEnabled ? "Som" : "Mudo"}</span>
          </button>
          <span className="flex h-8 items-center gap-1 rounded-full bg-amber-100 px-3 text-xs font-bold tabular-nums text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            <span>🪙</span>
            <span>{mascot.coins}</span>
          </span>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-2.5 text-xs font-bold ${
            feedback.tone === "err"
              ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300"
              : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Card principal do Mascote */}
      <section className="rounded-3xl border border-zinc-200/80 border-b-[3px] bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col items-center text-center sm:flex-row sm:items-stretch sm:text-left sm:gap-4">
          <MascotAvatar
            species={mascot.species}
            stage={mascot.stage}
            mood={mascot.mood}
            hat={mascot.effectiveHat}
            accessory={mascot.effectiveAccessory}
            backdrop={mascot.effectiveBackdrop}
            animation={anim}
            className="h-36 w-36 shrink-0 shadow-sm ring-2 ring-zinc-200 dark:ring-zinc-700"
          />

          <div className="mt-3 flex min-w-0 flex-1 flex-col justify-between gap-2 sm:mt-0">
            <div>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h1 className="text-xl font-bold tracking-tight">{mascot.name}</h1>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  Nv. {mascot.level} · {mascot.stageLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setEditingProfile((v) => !v)}
                  className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  {editingProfile ? "Fechar" : "Editar"}
                </button>
              </div>
              <p className="mt-1 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {mascot.rankEmoji} Patente {mascot.rankLabel} ({mascot.consistencyPoints} pts) · 🔥 {mascot.streak}d (recorde {mascot.bestStreak}d)
              </p>
            </div>

            <div className="space-y-1.5 text-left">
              <div className="flex items-center gap-2">
                <span className="w-8 text-xs font-bold text-rose-500">❤️ HP</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      hpPct >= 65 ? "bg-emerald-500" : hpPct >= 35 ? "bg-amber-500" : "bg-rose-500"
                    }`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
                <span className="w-12 text-right text-xs font-bold tabular-nums">{mascot.hp}/{mascot.maxHp}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-8 text-xs font-bold text-indigo-500">⭐ XP</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${xpPct}%` }} />
                </div>
                <span className="w-12 text-right text-xs font-bold tabular-nums">
                  {mascot.currentLevelXp}/{mascot.nextLevelXp}
                </span>
              </div>
            </div>

            {/* Consumíveis de uso rápido */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 sm:justify-start">
              <button
                type="button"
                disabled={!potionItem || potionItem.quantity <= 0 || busyId !== null}
                onClick={() => void applyConsumable("item_potion")}
                className="flex h-8 items-center gap-1.5 rounded-xl border border-zinc-200 bg-stone-50 px-2.5 text-xs font-semibold transition active:scale-95 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-800"
              >
                <span>🧪 Poção ({potionItem?.quantity ?? 0})</span>
              </button>
              <button
                type="button"
                disabled={!elixirItem || elixirItem.quantity <= 0 || busyId !== null}
                onClick={() => void applyConsumable("item_elixir")}
                className="flex h-8 items-center gap-1.5 rounded-xl border border-zinc-200 bg-stone-50 px-2.5 text-xs font-semibold transition active:scale-95 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-800"
              >
                <span>✨ Elixir ({elixirItem?.quantity ?? 0})</span>
              </button>
              <span className="flex h-8 items-center gap-1 rounded-xl bg-sky-50 px-2.5 text-xs font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                🛡️ {mascot.shieldCount} Escudo(s)
              </span>
            </div>
          </div>
        </div>

        {mascot.lockedEquipped.length > 0 && (
          <p className="mt-3 rounded-2xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            🔒 {mascot.lockedEquipped.length} item(ns) equipado(s) está(ão) oculto(s) porque sua patente atual caiu. Recupere consistência para reativar!
          </p>
        )}

        {editingProfile && (
          <form onSubmit={saveProfile} className="mt-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {MASCOT_SPECIES.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraftSpecies(id)}
                  className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-bold transition ${
                    draftSpecies === id
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15"
                      : "border-zinc-200 dark:border-zinc-700"
                  }`}
                >
                  <MascotAvatar species={id} stage={mascot.stage} mood="HAPPY" className="h-8 w-8 shrink-0" />
                  <span>{SPECIES_CATALOG[id].label}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                maxLength={24}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Nome do mascote"
                className="h-10 flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-sm font-medium outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950"
              />
              <button
                type="submit"
                disabled={busyId === "profile"}
                className="h-10 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50"
              >
                Salvar
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Abas */}
      <div className="flex rounded-2xl bg-zinc-200/70 p-1 dark:bg-zinc-800">
        {(
          [
            ["shop", "🛍️ Loja & Visual"],
            ["ranks", `🏆 Conquistas (${unlockedCount}/${achievements.length})`],
            ["diary", "📜 Diário"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-9 flex-1 rounded-xl text-xs font-bold transition ${
              tab === id
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-600 dark:text-zinc-400"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Aba 1: Loja & Visual */}
      {tab === "shop" && (
        <div className="flex flex-col gap-4">
          {(["hat", "accessory", "backdrop", "consumable"] as const).map((cat) => {
            const list = shop.filter((i) => i.category === cat);
            const hasEquipped =
              (cat === "hat" && mascot.equippedHat != null) ||
              (cat === "accessory" && mascot.equippedAccessory != null);
            return (
              <section key={cat} className="rounded-3xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-bold">{CATEGORY_LABELS[cat]}</h2>
                  {hasEquipped && (
                    <button
                      type="button"
                      onClick={() => void equipItem(cat, null)}
                      disabled={busyId !== null}
                      className="text-xs font-semibold text-zinc-500 hover:underline"
                    >
                      Remover equipado
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {list.map((item) => {
                    const reqMeta = item.requiredRank ? rankMeta(item.requiredRank) : null;
                    const maxConsumable = item.category === "consumable" && item.quantity >= (item.maxQuantity ?? 5);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
                          item.equipped
                            ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-500/10"
                            : "border-zinc-200/80 dark:border-zinc-800"
                        } ${item.rankLocked ? "opacity-65" : ""}`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl dark:bg-zinc-800">
                            {item.emoji}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold">{item.name}</p>
                            <p className="line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              {item.description}
                            </p>
                            {reqMeta && (
                              <p className="mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                {item.rankLocked ? "🔒 " : ""}Exige {reqMeta.emoji} {reqMeta.label}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0">
                          {item.category === "consumable" ? (
                            <button
                              type="button"
                              disabled={!item.canAfford || maxConsumable || busyId !== null}
                              onClick={() => void buyItem(item)}
                              className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 transition active:scale-95 disabled:opacity-45"
                            >
                              {maxConsumable ? `Máx (${item.quantity})` : `${item.price} 🪙`}
                            </button>
                          ) : item.owned ? (
                            item.equipped ? (
                              <span className="inline-block rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white">
                                Equipado
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={item.rankLocked || busyId !== null}
                                onClick={() => void equipItem(item.category, item.id)}
                                className="rounded-xl bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white transition active:scale-95 disabled:opacity-45 dark:bg-zinc-100 dark:text-zinc-900"
                              >
                                {item.rankLocked ? "🔒" : "Equipar"}
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              disabled={item.rankLocked || !item.canAfford || busyId !== null}
                              onClick={() => void buyItem(item)}
                              className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 transition active:scale-95 disabled:opacity-45"
                            >
                              {item.rankLocked ? "🔒" : `${item.price} 🪙`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Aba 2: Patentes & Conquistas */}
      {tab === "ranks" && (
        <div className="flex flex-col gap-4">
          <section className="rounded-3xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-bold">Escada de Patentes (Consistência)</h2>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Dias perfeitos (+20 pts) e dias bons (+10 pts) elevam sua patente. Dias relaxados tiram pontos (-25 pts) e podem rebaixar sua patente e trancar itens exclusivos.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              {RANKS.map((r) => {
                const active = mascot.rank === r.id;
                const reached = mascot.consistencyPoints >= r.minPoints;
                return (
                  <div
                    key={r.id}
                    className={`flex items-center justify-between rounded-2xl border px-3 py-2 text-xs ${
                      active
                        ? "border-indigo-500 bg-indigo-50/70 font-bold dark:bg-indigo-500/15"
                        : reached
                          ? "border-zinc-200 bg-stone-50 dark:border-zinc-800 dark:bg-zinc-800/40"
                          : "border-zinc-200/60 opacity-55 dark:border-zinc-800"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="text-base">{r.emoji}</span>
                      <span>{r.label}</span>
                      {active && (
                        <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] text-white">
                          Atual
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                      {r.minPoints}+ pts
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-3xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-3 text-sm font-bold">Conquistas ({unlockedCount}/{achievements.length})</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {achievements.map((a) => (
                <div
                  key={a.id}
                  className={`flex items-center gap-3 rounded-2xl border p-3 ${
                    a.unlocked
                      ? "border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-500/10"
                      : "border-zinc-200/70 opacity-55 dark:border-zinc-800"
                  }`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-xl shadow-sm dark:bg-zinc-800">
                    {a.unlocked ? a.emoji : "🔒"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{a.title}</p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{a.description}</p>
                    <p className="mt-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                      +{a.rewardCoins} 🪙
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Aba 3: Diário */}
      {tab === "diary" && (
        <section className="rounded-3xl border border-zinc-200/80 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-bold">Histórico Recente</h2>
          {ledger.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              Marque seu primeiro checkbox para começar o diário!
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {ledger.map((l) => (
                <li
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-100 bg-stone-50/70 px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{l.summary}</p>
                    <p className="text-[11px] text-zinc-400">{l.localDate}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 font-bold tabular-nums">
                    {l.xpDelta !== 0 && (
                      <span className={l.xpDelta > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-rose-600"}>
                        {l.xpDelta > 0 ? `+${l.xpDelta}` : l.xpDelta} XP
                      </span>
                    )}
                    {l.coinsDelta !== 0 && (
                      <span className={l.coinsDelta > 0 ? "text-amber-600 dark:text-amber-400" : "text-rose-600"}>
                        {l.coinsDelta > 0 ? `+${l.coinsDelta}` : l.coinsDelta} 🪙
                      </span>
                    )}
                    {l.hpDelta !== 0 && (
                      <span className={l.hpDelta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600"}>
                        {l.hpDelta > 0 ? `+${l.hpDelta}` : l.hpDelta} ❤️
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
