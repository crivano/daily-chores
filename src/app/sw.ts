/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import type { SerwistPlugin } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";

import { APP_SHELL_CACHE, APP_SHELL_PATHS } from "@/lib/appShell";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/**
 * Casca das telas cujos dados vivem no client (DayBoard/ShoppingBoard/
 * StatsBoard, com cache localStorage). Só guarda 200 "de verdade": resposta
 * que terminou num redirect (sessão expirada → /login) NÃO entra — e ainda
 * apaga a casca guardada, para a próxima abertura cair no login em vez de
 * mostrar a casca de uma sessão morta.
 */
const appShellPlugin: SerwistPlugin = {
  cacheWillUpdate: async ({ response }) => {
    if (response.status === 200 && !response.redirected) return response;
    // Navegações usam redirect "manual" ⇒ o 307 do proxy chega como opaqueredirect.
    if (response.redirected || response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
      await caches.delete(APP_SHELL_CACHE);
    }
    return null;
  },
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // Abertura instantânea mesmo com o Cloud Run frio (escala a zero): a
      // navegação de documento para as telas "casca" responde do cache e
      // revalida em segundo plano (o que também acorda a instância). Antes
      // caía no NetworkFirst sem timeout do defaultCache e esperava o cold
      // start inteiro com tela branca. /tasks e /settings ficam de
      // fora: renderizam dados no servidor, e servir esses dados velhos
      // induziria edições sobre estado antigo.
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin && request.mode === "navigate" && APP_SHELL_PATHS.includes(url.pathname),
      handler: new StaleWhileRevalidate({
        cacheName: APP_SHELL_CACHE,
        // Ignora ?d=… etc. — a casca é a mesma; o client lê a query.
        matchOptions: { ignoreSearch: true },
        plugins: [appShellPlugin],
      }),
    },
    {
      // Payloads com cache próprio no client (localStorage) ou dados dinâmicos
      // de acesso/acompanhamento: nunca servir resposta velha do Cache Storage.
      matcher: ({ url, sameOrigin }) =>
        sameOrigin &&
        (["/api/day", "/api/shopping", "/api/stats", "/api/me"].includes(url.pathname) ||
          url.pathname.startsWith("/api/people") ||
          url.pathname.startsWith("/api/access") ||
          url.pathname.startsWith("/api/invites")),
      handler: new NetworkOnly(),
    },
    ...defaultCache,
    {
      // network-first nas rotas vem do defaultCache; assets estáticos são cache-first.
      matcher: ({ url }) =>
        url.origin === self.location.origin && (url.pathname.startsWith("/sounds/") || url.pathname.startsWith("/icons/")),
      handler: new CacheFirst({
        cacheName: "static-assets",
        plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
  ],
});

/**
 * Push: sempre mostra a NOTIFICAÇÃO — não existe mais overlay/alarme in-page.
 * `requireInteraction: true` mantém o toast aberto até o usuário interagir no
 * Chrome/Edge desktop (ex.: Windows); navegadores sem suporte (Firefox/Safari)
 * ignoram a flag e seguem o timeout padrão deles, com o toast guardado na
 * central de notificações. Se houver aba visível, avisa a página para
 * revalidar os dados do dia (a notificação continua aparecendo).
 */
self.addEventListener("push", (event) => {
  let payload: { taskId?: string; title?: string; body?: string; tag?: string } = {};
  try {
    payload = event.data?.json() ?? {};
  } catch {
    payload = { title: "Daily Chores" };
  }
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const visible = clients.find((c) => c.visibilityState === "visible");
      if (visible && "postMessage" in visible) {
        visible.postMessage({ type: "PUSH_RECEIVED" });
      }
      // vibrate/sound/renotate não estão em todos os lib.d.ts — cast deliberado.
      const options = {
        body: payload.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        vibrate: [400, 200, 400],
        sound: "/sounds/alarm.wav",
        tag: payload.tag,
        renotify: true,
        requireInteraction: true,
        data: { url: "/" },
      } as NotificationOptions;
      await self.registration.showNotification(payload.title ?? "Daily Chores", options);
    })(),
  );
});

/** notificationclick → foca/abre a raiz. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("/");
    })(),
  );
});

/**
 * SW novo = build novo: a casca guardada referencia chunks do build anterior
 * (que o precache do SW novo acaba de descartar e o servidor já não serve).
 * Descarta-a — a abertura seguinte a um deploy vai à rede uma vez.
 */
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.delete(APP_SHELL_CACHE));
});

serwist.addEventListeners();
