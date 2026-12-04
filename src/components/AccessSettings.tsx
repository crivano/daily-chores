"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AccessInviteDTO, OutgoingAccessDTO } from "@/lib/access";
import { clearAppShellCache } from "@/lib/appShell";
import {
  ACCESS_SCOPES,
  ACCESS_SCOPE_META,
  type AccessScope,
} from "@/lib/domain/access";

interface Props {
  initialOutgoing: OutgoingAccessDTO[];
  initialProfessionalScopes: AccessScope[];
  initialInvite: AccessInviteDTO | null;
}

export function AccessSettings({
  initialOutgoing,
  initialProfessionalScopes,
  initialInvite,
}: Props) {
  const router = useRouter();
  const [outgoing, setOutgoing] = useState<OutgoingAccessDTO[]>(initialOutgoing);
  const [profScopes, setProfScopes] = useState<AccessScope[]>(initialProfessionalScopes);
  const [invite, setInvite] = useState<AccessInviteDTO | null>(initialInvite);

  // Formulário de vínculo manual (novo ou edição)
  const [formMode, setFormMode] = useState<"closed" | "new" | string>("closed");
  const [email, setEmail] = useState("");
  const [scopes, setScopes] = useState<AccessScope[]>(["MEAL"]);
  const [formError, setFormError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }

  function openNewForm() {
    setFormMode("new");
    setEmail("");
    setScopes(["MEAL"]);
    setFormError(null);
  }

  function openEditForm(item: OutgoingAccessDTO) {
    setFormMode(item.id);
    setEmail(item.granteeEmail);
    setScopes(item.scopes);
    setFormError(null);
  }

  function toggleFormScope(scope: AccessScope) {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  }

  async function saveAccess(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!email.trim()) return setFormError("Informe o e-mail da conta Google.");
    if (scopes.length === 0) return setFormError("Selecione pelo menos um acesso.");

    setBusy(true);
    try {
      const isNew = formMode === "new";
      const res = await fetch(isNew ? "/api/access" : `/api/access/${formMode}`, {
        method: isNew ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), scopes }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        access?: OutgoingAccessDTO;
        error?: string;
      };
      if (!res.ok || !json.access) {
        setFormError(json.error ?? "Não foi possível salvar o vínculo.");
        return;
      }
      const saved = json.access;
      setOutgoing((prev) =>
        isNew ? [...prev, saved] : prev.map((x) => (x.id === saved.id ? saved : x)),
      );
      setFormMode("closed");
      showToast(isNew ? "Acesso compartilhado adicionado." : "Acesso atualizado.");
      router.refresh();
    } catch {
      setFormError("Erro de rede ao salvar.");
    } finally {
      setBusy(false);
    }
  }

  async function removeAccess(item: OutgoingAccessDTO) {
    if (!window.confirm(`Remover acesso de ${item.granteeName ?? item.granteeEmail}?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/access/${item.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error ?? "Falha ao remover.");
      }
      setOutgoing((prev) => prev.filter((x) => x.id !== item.id));
      if (formMode === item.id) setFormMode("closed");
      showToast("Acesso removido.");
      router.refresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Falha ao remover.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleProfessionalScope(scope: AccessScope) {
    const next = profScopes.includes(scope)
      ? profScopes.filter((s) => s !== scope)
      : [...profScopes, scope];
    const ordered = ACCESS_SCOPES.filter((s) => next.includes(s));
    const prev = profScopes;
    setProfScopes(ordered);
    setBusy(true);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalScopes: ordered }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        professionalScopes?: AccessScope[];
        error?: string;
      };
      if (!res.ok || !json.professionalScopes) {
        setProfScopes(prev);
        showToast(json.error ?? "Não foi possível atualizar.");
        return;
      }
      setProfScopes(json.professionalScopes);
      await clearAppShellCache();
      showToast("Área profissional atualizada.");
      router.refresh();
    } catch {
      setProfScopes(prev);
      showToast("Erro de rede ao atualizar.");
    } finally {
      setBusy(false);
    }
  }

  async function ensureAndCopyInvite(regenerate = false) {
    setBusy(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        invite?: AccessInviteDTO;
        error?: string;
      };
      if (!res.ok || !json.invite) {
        showToast(json.error ?? "Não foi possível gerar o link.");
        return;
      }
      const created = json.invite;
      setInvite(created);
      try {
        await navigator.clipboard.writeText(created.url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        showToast(regenerate ? "Novo link gerado e copiado!" : "Link copiado!");
      } catch {
        showToast(regenerate ? "Novo link gerado!" : "Link pronto para copiar.");
      }
    } catch {
      showToast("Erro de rede ao gerar link.");
    } finally {
      setBusy(false);
    }
  }

  async function copyExisting(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast("Não foi possível copiar automaticamente.");
    }
  }

  const card = "rounded-2xl bg-white p-5 shadow-sm dark:bg-zinc-800";
  const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
  const input =
    "h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-indigo-500 dark:border-zinc-600 dark:bg-zinc-900";

  return (
    <>
      <section className={`${card} flex flex-col gap-3`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Acesso compartilhado</h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Compartilhe suas refeições e/ou treinos com nutricionistas ou personal trainers usando o
              e-mail da conta Google deles. Você pode editar ou remover a qualquer momento.
            </p>
          </div>
          {formMode === "closed" && (
            <button
              type="button"
              onClick={openNewForm}
              className="h-9 shrink-0 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white transition active:scale-[0.98]"
            >
              + Adicionar
            </button>
          )}
        </div>

        {outgoing.length === 0 && formMode === "closed" && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Nenhum profissional vinculado à sua conta.
          </p>
        )}

        {outgoing.length > 0 && (
          <ul className="flex flex-col divide-y divide-zinc-200 dark:divide-zinc-700">
            {outgoing.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {item.granteeName ?? item.granteeEmail}
                  </p>
                  {item.granteeName && (
                    <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                      {item.granteeEmail}
                    </p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {item.scopes.map((s) => (
                      <span
                        key={s}
                        className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      >
                        {ACCESS_SCOPE_META[s].label}
                      </span>
                    ))}
                    {!item.granteeUserId && (
                      <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-500 dark:bg-zinc-700 dark:text-zinc-300">
                        Aguardando 1º acesso
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditForm(item)}
                    className="h-9 rounded-xl border border-zinc-300 px-2.5 text-xs font-medium dark:border-zinc-600"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void removeAccess(item)}
                    className="h-9 rounded-xl border border-red-300 px-2.5 text-xs font-medium text-red-600 dark:border-red-800 dark:text-red-400"
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {formMode !== "closed" && (
          <form
            onSubmit={saveAccess}
            className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-700 dark:bg-zinc-900/50"
          >
            <div>
              <label htmlFor="access-email" className={label}>
                E-mail da conta Google do profissional
              </label>
              <input
                id="access-email"
                type="email"
                required
                className={input}
                placeholder="nome@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <span className={label}>O que pode ver e editar</span>
              <div className="flex flex-col gap-2">
                {ACCESS_SCOPES.map((s) => (
                  <label key={s} className="flex cursor-pointer items-center gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-indigo-600"
                      checked={scopes.includes(s)}
                      onChange={() => toggleFormScope(s)}
                    />
                    <span>
                      <strong>{ACCESS_SCOPE_META[s].label}</strong>{" "}
                      <span className="text-zinc-500 dark:text-zinc-400">
                        ({ACCESS_SCOPE_META[s].roleLabel})
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            {formError && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-400">
                {formError}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormMode("closed")}
                className="h-10 flex-1 rounded-xl border border-zinc-300 text-xs font-medium dark:border-zinc-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 flex-1 rounded-xl bg-indigo-600 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Salvando…" : "Salvar vínculo"}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className={`${card} flex flex-col gap-3`}>
        <div>
          <h2 className="font-semibold">Área profissional</h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Ative para habilitar a aba <strong>Pessoas</strong> e gerar links de indicação para seus
            pacientes ou alunos.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          {ACCESS_SCOPES.map((s) => (
            <label key={s} className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-indigo-600"
                disabled={busy}
                checked={profScopes.includes(s)}
                onChange={() => void toggleProfessionalScope(s)}
              />
              <span>
                <span className="font-medium">{ACCESS_SCOPE_META[s].roleLabel}</span>{" "}
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  ({ACCESS_SCOPE_META[s].label})
                </span>
              </span>
            </label>
          ))}
        </div>

        {profScopes.length > 0 && (
          <div className="mt-1 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
            <div className="flex items-center justify-between gap-2">
              <p className={label}>Link de indicação</p>
              {invite && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void ensureAndCopyInvite(true)}
                  className="mb-1.5 text-xs font-medium text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
                >
                  Gerar novo link
                </button>
              )}
            </div>
            {invite ? (
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-600">
                  {invite.url}
                </code>
                <button
                  type="button"
                  onClick={() => void copyExisting(invite.url)}
                  className="h-9 shrink-0 rounded-xl border border-zinc-300 px-3 text-xs font-medium dark:border-zinc-600"
                >
                  {copied ? "Copiado" : "Copiar"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void ensureAndCopyInvite(false)}
                className="h-9 rounded-xl bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition active:scale-[0.98] dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                Gerar e copiar link de indicação
              </button>
            )}
          </div>
        )}
      </section>

      {toast && (
        <div className="fixed inset-x-0 bottom-24 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-zinc-900 px-4 py-2 text-center text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
          {toast}
        </div>
      )}
    </>
  );
}
