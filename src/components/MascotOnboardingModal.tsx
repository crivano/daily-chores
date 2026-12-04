"use client";

import { useState } from "react";

import {
  MASCOT_SPECIES,
  SPECIES_CATALOG,
  type MascotSpecies,
} from "@/lib/domain/gamification";
import { MascotAvatar } from "./MascotAvatar";

interface Props {
  initialSpecies: MascotSpecies;
  initialName: string;
  onComplete: () => Promise<void>;
}

export function MascotOnboardingModal({ initialSpecies, initialName, onComplete }: Props) {
  const [species, setSpecies] = useState<MascotSpecies>(initialSpecies);
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function selectSpecies(next: MascotSpecies) {
    const prevDefault = SPECIES_CATALOG[species].defaultName;
    setSpecies(next);
    if (!name.trim() || name.trim() === prevDefault) {
      setName(SPECIES_CATALOG[next].defaultName);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Escolha um nome para o seu mascote.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/mascot", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ species, name: trimmed, onboarded: true }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? "Não foi possível salvar.");
      }
      await onComplete();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
      setSaving(false);
    }
  }

  return (
    <div data-pull-ignore className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-label="Escolha seu mascote"
        className="relative w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex flex-col items-center text-center">
          <MascotAvatar
            species={species}
            stage={0}
            mood="ECSTATIC"
            backdrop="backdrop_morning"
            animation="celebrate"
            className="h-28 w-28 shadow-sm"
          />
          <h2 className="mt-3 text-lg font-bold tracking-tight">Conheça seu companheiro!</h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Cada checkbox concluído dá XP, moedas e vida. Se relaxar demais, ele sente a perda — mas sempre dá para recuperar.
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          {MASCOT_SPECIES.map((id) => {
            const meta = SPECIES_CATALOG[id];
            const active = species === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectSpecies(id)}
                className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition active:scale-[0.98] ${
                  active
                    ? "border-indigo-500 bg-indigo-50/80 ring-2 ring-indigo-500/20 dark:bg-indigo-500/15"
                    : "border-zinc-200 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"
                }`}
              >
                <MascotAvatar species={id} stage={0} mood="HAPPY" className="h-11 w-11 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{meta.label}</p>
                  <p className="line-clamp-2 text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
                    {meta.tagline}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Nome do mascote
          </label>
          <input
            type="text"
            maxLength={24}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Mochi"
            className="h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm font-medium outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>

        {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="mt-4 flex h-12 w-full items-center justify-center rounded-2xl border-b-[3px] border-indigo-800 bg-indigo-600 text-sm font-bold text-white transition active:translate-y-0.5 disabled:opacity-60"
        >
          {saving ? "Preparando..." : "Começar aventura"}
        </button>
      </form>
    </div>
  );
}
