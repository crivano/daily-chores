/**
 * Casca do app servida pelo service worker (stale-while-revalidate) para abrir
 * na hora mesmo com o Cloud Run frio. Compartilhado entre o SW (`app/sw.ts`) e
 * o client (logout limpa a casca, que carrega o userId da sessão).
 */
export const APP_SHELL_CACHE = "app-shell-v1";

/** Telas cujo HTML é só casca — os dados vêm do client com cache localStorage. */
export const APP_SHELL_PATHS = ["/", "/compras", "/estatisticas"];

/** Apaga a casca guardada (logout / troca de conta). Best-effort. */
export async function clearAppShellCache(): Promise<void> {
  try {
    if (typeof caches !== "undefined") await caches.delete(APP_SHELL_CACHE);
  } catch {
    // Cache Storage indisponível — nada a limpar.
  }
}

/**
 * 401 numa carga de dados = sessão expirou enquanto a casca vinha do cache do
 * SW. Limpa a casca e vai ao login. Devolve true se tratou (o chamador para).
 */
export function redirectIfUnauthorized(res: Response): boolean {
  if (res.status !== 401) return false;
  // Navegação de documento proposital: zera o estado do client da sessão morta.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  void clearAppShellCache().finally(() => window.location.assign("/login"));
  return true;
}
