"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ACCESS_SCOPES,
  ACCESS_SCOPE_META,
  formatScopesLabel,
  mergeAccessScopes,
  type AccessScope,
} from "@/lib/domain/access";

interface Props {
  code: string;
  inviterName: string;
  inviterEmail: string;
  userEmail: string;
  inviteScopes: AccessScope[];
  existingScopes: AccessScope[];
}

export function InviteAcceptCard({
  code,
  inviterName,
  inviterEmail,
  userEmail,
  inviteScopes,
  existingScopes,
}: Props) {
  const [selectedScopes, setSelectedScopes] = useState<AccessScope[]>(inviteScopes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedScopes, setAcceptedScopes] = useState<AccessScope[] | null>(null);

  const multiple = inviteScopes.length > 1;
  const merged = mergeAccessScopes(existingScopes, selectedScopes);

  function toggleScope(scope: AccessScope) {
    setSelectedScopes((prev) => {
      const next = prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope];
      return ACCESS_SCOPES.filter((s) => next.includes(s));
    });
  }

  async function accept() {
    if (selectedScopes.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/invites/${code}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scopes: selectedScopes }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        access?: { scopes?: AccessScope[] };
        error?: string;
      };
      if (!res.ok) {
        setError(json.error ?? "Não foi possível confirmar o vínculo.");
        return;
      }
      setAcceptedScopes(json.access?.scopes ?? merged);
    } catch {
      setError("Erro de rede ao confirmar.");
    } finally {
      setBusy(false);
    }
  }

  if (acceptedScopes) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-xl text-white">
          ✓
        </div>
        <div>
          <h1 className="text-lg font-semibold">Acesso compartilhado!</h1>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            <strong>{inviterName}</strong> agora pode acompanhar{" "}
            <strong>{formatScopesLabel(acceptedScopes)}</strong> na sua conta ({userEmail}).
          </p>
        </div>
        <div className="flex flex-col gap-2 pt-2">
          <Link
            href="/"
            className="flex h-11 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-semibold text-white transition active:scale-[0.98]"
          >
            Ir para o meu dia
          </Link>
          <Link
            href="/settings"
            className="flex h-11 items-center justify-center rounded-2xl border border-zinc-200 text-sm font-medium dark:border-zinc-700"
          >
            Gerenciar em Ajustes
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-6 w-6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M19 8v6M22 11h-6" />
        </svg>
      </div>
      <div>
        <h1 className="text-lg font-semibold leading-snug">
          Compartilhar com <span className="text-indigo-600 dark:text-indigo-400">{inviterName}</span>?
        </h1>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Profissional: {inviterEmail} · Sua conta: {userEmail}
        </p>
      </div>

      {multiple ? (
        <div className="space-y-2 text-sm">
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Escolha o que deseja compartilhar:
          </p>
          {inviteScopes.map((s) => {
            const checked = selectedScopes.includes(s);
            const already = existingScopes.includes(s);
            return (
              <label
                key={s}
                className="flex cursor-pointer items-start gap-3 rounded-xl bg-zinc-50 px-3 py-2.5 dark:bg-zinc-900/60"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  onChange={() => toggleScope(s)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {ACCESS_SCOPE_META[s].label} ({ACCESS_SCOPE_META[s].roleLabel})
                    {already && (
                      <span className="ml-1.5 text-[11px] font-normal text-indigo-600 dark:text-indigo-400">
                        · já compartilhado
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {ACCESS_SCOPE_META[s].description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      ) : (
        <ul className="space-y-2 text-sm">
          {inviteScopes.map((s) => (
            <li key={s} className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900/60">
              <p className="font-medium">
                {ACCESS_SCOPE_META[s].label} ({ACCESS_SCOPE_META[s].roleLabel})
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {ACCESS_SCOPE_META[s].description}
              </p>
            </li>
          ))}
        </ul>
      )}

      {existingScopes.length > 0 && (
        <p className="rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-200">
          Você já compartilha {formatScopesLabel(existingScopes)} com este e-mail. Ao confirmar, o
          acesso passará a incluir{" "}
          <strong>{formatScopesLabel(merged.length > 0 ? merged : existingScopes)}</strong>.
        </p>
      )}

      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Você poderá alterar ou remover esse acesso a qualquer momento em Ajustes.
      </p>

      {error && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-400">
          {error}
        </p>
      )}

      <div className="flex gap-3 pt-1">
        <Link
          href="/"
          className="flex h-11 flex-1 items-center justify-center rounded-2xl border border-zinc-200 text-sm font-medium dark:border-zinc-600"
        >
          Cancelar
        </Link>
        <button
          type="button"
          disabled={busy || selectedScopes.length === 0}
          onClick={() => void accept()}
          className="h-11 flex-1 rounded-2xl bg-indigo-600 text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? "Confirmando…" : "Permitir acesso"}
        </button>
      </div>
    </div>
  );
}
