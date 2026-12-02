"use client";

/**
 * Selo discreto no topo enquanto a tela mostra dados do cache local e a rede
 * (às vezes um cold start do Cloud Run) ainda não respondeu. `offline` = a
 * revalidação falhou e os dados exibidos são os salvos.
 */
export function RefreshingPill({ state }: { state: "refreshing" | "offline" | null }) {
  if (!state) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed left-1/2 top-1.5 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-zinc-500 shadow-sm backdrop-blur dark:bg-zinc-800/90 dark:text-zinc-400"
    >
      {state === "refreshing" ? (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" className="h-3 w-3 animate-spin">
            <path d="M21 12a9 9 0 1 1-9-9" />
          </svg>
          Atualizando…
        </>
      ) : (
        "Sem conexão — dados salvos"
      )}
    </div>
  );
}
