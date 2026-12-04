<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Daily Chores (repositório `daily-alarm`)

App web pessoal (UI toda em **pt-BR**) para rotinas diárias com notificações. Tarefas recorrentes por dias da semana ou dia do mês, com hora fixa opcional; marcar o checkbox registra o timestamp real do clique.

> A especificação original se referia ao app como "Daily Alarm"; o produto chama-se **Daily Chores** (serviço `daily-chores`). Este bloco acima (`nextjs-agent-rules`) é gerado pelo `next dev` — não editar.

## Stack (com as pegadinhas de cada peça)

- **Next.js 16.3.8, App Router, `src/`, TypeScript, Tailwind v4** — build usa **webpack** (`next build --webpack`); telas na nav: `/` (hoje), `/shopping`, `/tasks`, `/stats`, `/people` (condicional para quem tem escopo profissional ou vínculos compartilhados) e `/settings`, mobile-first, claro/escuro automático.
- **Prisma 7** com driver adapter (`@prisma/adapter-pg`), generator `prisma-client` gerado em **`src/generated/prisma/`** (importar de `@/generated/prisma/client`; este diretório é commitado). Config em **`prisma7.config.ts`** (não é o `schema.prisma` clássico de config). `src/lib/prisma.ts` exporta um **Proxy lazy** — o import nunca constrói o client (o build do Next coleta dados de página sem segredos).
- **Neon Postgres** — runtime usa a string **POOLED** (`DATABASE_URL`, host com `-pooler`); migrations usam a string **DIRETA** (`DIRECT_URL`): `DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy`.
- **Auth.js v5 beta + Google** (sessão JWT). Ver gotcha do `user.id` em "Autenticação".
- **Web Push + PWA/Serwist** — service worker em `src/app/sw.ts` compilado para `public/sw.js` pelo `@serwist/next`. **Serwist fica DESLIGADO em dev** (`disable: NODE_ENV === "development"` no `next.config.ts`) — para testar push de verdade: `npm run build && npm start`.
- **Servidor MCP (SDK v2 `@modelcontextprotocol/server`)** em `/api/mcp` — `createMcpHandler` (revisão 2026-07-28 + fallback stateless 2025), factory async por requisição amarrada ao usuário do token (expondo `list_people` + `personId` quando há vínculos compartilhados). O app é o **próprio Authorization Server OAuth 2.1** (DCR + PKCE S256, tokens opacos com hash no banco). Ver "Servidor MCP".
- **Cloud Tasks** (fila `alarms`) + **Cloud Scheduler** (reconcile diário) + deploy no **Cloud Run** escalando a zero (`output: "standalone"`, Dockerfile multi-stage node:22-alpine). Sem `GCP_PROJECT_ID`/`GCP_LOCATION`, o `lib/alarms.ts` usa uma **fila local em memória** que chama o mesmo endpoint com `x-dev-token`.

## Comandos

```bash
npm install                  # postinstall roda prisma generate
npm run dev                  # dev server (webpack) — SW/push desligados
npm run build && npm start   # build de produção — necessário para testar SW/push
npm test                     # Vitest — domínio puro (src/**/*.test.ts)
npm run lint                 # ESLint
npm run gen:assets           # regenera ícones PNG + som WAV (scripts/gen-assets.mjs, sem deps)
DATABASE_URL="$DIRECT_URL" npx prisma migrate deploy   # migrations (string DIRETA)
```

## Variáveis de ambiente (`.env` dev / Secret Manager em produção)

| Var | Uso |
|---|---|
| `AUTH_SECRET` | Auth.js (obrigatório) |
| `AUTH_URL` / `NEXT_PUBLIC_APP_URL` | URL pública da app; usadas por `lib/env.ts` (`appUrl()`) para montar targets do Cloud Tasks e audience OIDC. Lidas **em runtime**, não inlinadas no build. |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | OAuth Google (origens autorizadas: localhost + URL do Cloud Run) |
| `DATABASE_URL` | Neon **pooled** (runtime) |
| `DIRECT_URL` | Neon direta (migrations) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web Push (`npx web-push generate-vapid-keys`). A pública chega ao client via Server Component (`settings/page.tsx` → `vapidPublicKey()`), não via inlining. |
| `VAPID_CONTACT_EMAIL` | Opcional, contato dos servidores de push |
| `GCP_PROJECT_ID` / `GCP_LOCATION` | Presentes ⇒ Cloud Tasks; ausentes ⇒ fila local de dev |
| `ALARM_SA_EMAIL` / `CLOUD_TASKS_AUDIENCE` | OIDC dos tasks (SA `alarm-runner`; audience = APP_URL) |
| `DEV_ALARM_TOKEN` | Aceito por `/api/internal/*` em dev (header `x-dev-token`) |

## Mapa do código

```
src/
├── proxy.ts                     # middleware edge-safe: protege páginas e /api/* (públicos: /login, /invite/**, /api/auth/**, /api/internal/**, /_next, /icons, /sounds, sw.js, manifest)
├── app/
│   ├── (app)/                   # layout autenticado (BottomNav + TimezoneSender + ServiceWorkerRegister)
│   │   ├── page.tsx             # Hoje — shell fino; dados vivem no DayBoard (client)
│   │   ├── shopping/page.tsx    # Lista de compras por locais (ShoppingBoard)
│   │   ├── tasks/page.tsx       # CRUD de tarefas (TasksManager)
│   │   ├── stats/page.tsx       # StatsBoard (recharts)
│   │   ├── people/              # Painel do profissional: lista resumida (/people) + detalhe (/people/[id])
│   │   └── settings/            # fuso + push + acesso compartilhado/profissional + IA + logout (SettingsClient)
│   ├── invite/[code]/           # link de indicação (login Google + confirmação explícita do vínculo)
│   ├── api/
│   │   ├── day/                 # GET payload do dia (?d=YYYY-MM-DD)
│   │   ├── shopping/            # GET lista; places/ + places/[id]/; items/ + items/[id]/
│   │   ├── tasks/ e tasks/[id]/ # POST/PATCH/DELETE (validação em lib/tasks.ts)
│   │   ├── completions/         # POST estado/hora; responde {ok, day} atualizado
│   │   ├── me/                  # GET perfil; POST fuso; PATCH professionalScopes
│   │   ├── access/ e access/[id]/ # GET/POST/PATCH/DELETE vínculos de acesso compartilhado
│   │   ├── invites/ e invites/[code]/ # GET/POST/DELETE links de indicação + accept/
│   │   ├── people/ e people/[id]/*    # resumo e sub-rotas escopadas (stats, day, tasks, completions, exercises/log, workouts)
│   │   ├── stats/               # GET estatísticas (?from&to)
│   │   ├── push/subscribe/      # POST upsert de PushSubscription (por endpoint)
│   │   ├── push/test/           # POST dispara push de teste para todas as assinaturas do usuário
│   │   ├── internal/alarm|reconcile/  # disparador (Cloud Tasks/fila local) e reconciliação diária — auth OIDC ou x-dev-token
│   │   ├── mcp/                 # servidor MCP (Bearer OAuth) — ferramentas em lib/mcp/server.ts
│   │   └── oauth/register|token|revoke/  # DCR (RFC 7591), token (code+PKCE / refresh com rotação), revogação (RFC 7009)
│   ├── .well-known/oauth-authorization-server + oauth-protected-resource/[[...path]]  # descoberta (RFC 8414/9728)
│   ├── oauth/authorize/         # tela de consentimento (sessão Google; sem sessão → /login?callbackUrl=…)
│   ├── manifest.ts / sw.ts / login/ / layout.tsx (fontes Geist, appleWebApp, viewport)
├── components/                  # ilhas client: DayBoard (hoje), ShoppingBoard/ShoppingItemRow/ShoppingPlacesModal, TasksManager, TaskFormModal, TaskRow, StatsBoard/Stats*, PeopleBoard, PersonDetailBoard, PersonWorkoutHistory, AccessSettings, InviteAcceptCard, SettingsClient, BottomNav, TimezoneSender, ServiceWorkerRegister
└── lib/
    ├── domain/schedule.ts       # ★ funções PURAS — ÚNICA fonte de verdade de due/nominal/nextOccurrence/alarmName
    ├── domain/states.ts         # ★ TaskState + STATE_META (conclusivo x CANCELLED) + allowedStates (isStateAllowed/nextStateAllowed/normalizeAllowedStates) — isomórfico
    ├── domain/access.ts         # ★ escopos de acesso compartilhado ("MEAL" | "WORKOUT"), normalização, e-mail (pure)
    ├── domain/shopping.ts       # ★ validação, normalização, separação não marcados/marcados e sugestões (pure)
    ├── domain/stats.ts / day.ts # tipos/DTOs do payload + mealAdherenceOf/Rate (pure)
    ├── access.ts                # ★ CRUD de vínculos (SharedAccess), convites (AccessInvite), professionalScopes e resolvePersonAccess (server-only)
    ├── people.ts                # getPeopleSummaryPayload — resumo dos acompanhados no período (server-only)
    ├── day.ts                   # getDayPayload — monta o dia (server-only; suporta allowedKinds)
    ├── shopping.ts              # CRUD/toggle da lista de compras por local (server-only)
    ├── stats.ts                 # getStatsPayload (server-only; suporta allowedKinds)
    ├── sync.ts                  # ★ sincronização idempotente dos alarmes (diff desejado x AlarmQueued)
    ├── alarms.ts                # enqueue/delete no Cloud Tasks + fila local de dev
    ├── tasks.ts                 # validação POST/PATCH (recorrência, hora, estados permitidos, kind)
    ├── push.ts                  # VAPID + sendPushToUser (fan-out p/ TODAS as assinaturas; 404/410 remove)
    ├── auth.config.ts           # edge-safe (sem Prisma) — usada pelo proxy
    ├── auth.ts + auth-callbacks.ts # instância completa (Google + callbacks com DB)
    ├── internal-auth.ts         # OIDC verifyIdToken + claim email == ALARM_SA_EMAIL; ou x-dev-token
    ├── taskService.ts / completions.ts # mutações compartilhadas por rotas REST e MCP (createTask/updateTask/deleteTask, setCompletion)
    ├── workoutHistory.ts        # histórico de execução de uma série (snapshots de ExerciseLog)
    ├── mcp/server.ts            # ★ ferramentas MCP — só delegam aos serviços acima (nunca regra própria)
    ├── oauth-core.ts / oauth.ts / oauth-http.ts # OAuth: regras puras (testadas) / persistência / respostas HTTP+CORS
    ├── prisma.ts                # Proxy lazy (ver acima)
    ├── dto.ts / dayCache.ts / shoppingCache.ts / clientEvents.ts / format.ts / env.ts
prisma/schema.prisma + migrations/
```

## Modelo de dados (Prisma)

- `User` (googleSub único, email único, `timezone` IANA nullable — null ⇒ `DEFAULT_TZ = "America/Sao_Paulo"` e UI avisa; `professionalScopes String[] @default([])`).
- `SharedAccess` (vínculo `ownerId` → `granteeEmail` / `granteeUserId` nullable com `scopes String[]`; único por `(ownerId, granteeEmail)`; permite múltiplos profissionais e nutri+personal no mesmo vínculo) + `AccessInvite` (`code` único, `creatorId`, `active`; link único por profissional cujos escopos vêm de `creator.professionalScopes`).
- `Task`: `scheduleType` "WEEKLY" (`weekdays Int[]`, 0=domingo..6) | "MONTHLY" (`monthDay` 1..31); `time "HH:mm"` nullable; `allowedStates String[] @default([])` = estados marcáveis (ARRAY vazio = sem restrição — default histórico; "NONE" nunca entra).
- `Task.kind`: "SIMPLE" (default) | "WORKOUT" (série de exercícios) | "MEAL" (refeição com cardápio estruturado em `Task.mealPlan` JsonB) | "MEDICATION" (remédio). Fora SIMPLE, os estados marcáveis são **fixos pelo tipo** (`KIND_FIXED_STATES` em `domain/taskKind.ts`).
- `Exercise`: exercícios de UMA série (sem biblioteca compartilhada) — nome, `sets`, `reps`, `durationSec`, `load` + `loadUnit` (kg|lb), `restSec`, `notes`, `position`. Remover = `archivedAt` (preserva histórico).
- `ExerciseLog`: único por `(exerciseId, localDate)` — um checkbox por exercício; `doneAt` = timestamp real do clique (`new Date()`) + SNAPSHOT dos valores executados.
- `ExerciseChange`: histórico estruturado das alterações feitas nos exercícios (`changeType`, `sets`, `reps`, `durationSec`, `load`, `loadUnit`, `localDate` para ajustes no dia, `actorUserId`, `source` `"UI" | "MCP"`, `createdAt`). Exposto na aba Treinos de `/people/[id]` e via MCP em `get_workout_history` (`changes`).
- `Completion`: única por `(taskId, localDate)`; `completedAt` = timestamp real (editável); `status` = DONE | CANCELLED | HAPPY | INDIFFERENT | SAD | BOMB.
- `PushSubscription`: **uma linha por dispositivo** (`endpoint` único); userId + chaves p256dh/auth. **Multi-dispositivo por usuário é suportado** — ver "Notificações".
- `AlarmDelivered`: idempotência do disparo — única por `(taskId, localDate, kind)`, kind = NOMINAL.
- `OAuthClient` (cliente MCP registrado por DCR, público), `OAuthCode` (uso único, 5 min, hash), `OAuthGrant` (par access 1 h / refresh 90 dias que rotaciona; revogar = apagar a linha).
- `AlarmQueued`: espelho do que está no Cloud Tasks (name = `alarm-{taskId}-{localDate}-{epochMs}`).
- `ShoppingPlace` (`name`, `position`) + `ShoppingItem` (`placeId`, `name`, `quantity`, `checked`, `addedAt`, `checkedAt`): lista de compras por local dividida entre não marcados ("A comprar") e marcados ("Marcados").

## Regras de domínio (resumo operacional)

- **Conclusivos** (DONE, HAPPY, INDIFFERENT, SAD, **BOMB** 💣 "Bomba" — falha registrada, ex.: estourou a dieta): param o alarme e contam no progresso. **CANCELLED**: silencia o alarme mas NÃO conta.
- **Estados permitidos por tipo/tarefa**: só tarefas **SIMPLE** escolhem (`Task.allowedStates`, no form de edição). MEDICATION e WORKOUT = Feito/Cancelado; MEAL = Feito/Cancelado/Feliz/Indiferente/Triste/Bomba. Nesses tipos o form mostra os estados só para leitura, `validateTaskInput` grava a lista fixa (ignora o input) e toda leitura usa `effectiveAllowedStates(kind, allowedStates)` (tarefas legadas obedecem ao tipo sem migração). Em SIMPLE: no banco ARRAY vazio = sem restrição (todas as tarefas legadas); no domínio/DTO isso vira `null` (`normalizeAllowedStates`). No TaskRow, toque simples alterna marcado/desmarcado (`toggleState`: "DONE" ou o 1º conclusivo/permitido) e toque longo (ou clique direito / tecla de menu) abre o `StatePicker` com "NONE" + os permitidos (`selectableStates`); "NONE" é sempre possível (não configurável). O form exige ≥ 1 estado (nova tarefa nasce com só "Feito"); `POST /api/completions` rejeita estado fora da lista com 400.
- **Refeições / Cardápio** (`domain/meal.ts`, `lib/meals.ts`, `MealPlanView`, `MealPlanEditor`): `Task.kind = "MEAL"` guarda em `Task.mealPlan` (JsonB) variações (`options[]`, ex.: Jantar "Comida" e "Opção lanche"), itens (`food`, `quantity`, `substitutions[]`) e observações (`notes`). Consulta rápida no `TaskRow` (toca na linha para expandir; estado da tarefa segue em 1 toque no ícone à esquerda). Editável no `TaskFormModal` e via MCP (`create_task`/`update_task`).
- **Séries de exercícios** (`domain/workout.ts`, persistência em `lib/exercises.ts`, rota `POST /api/exercises/log`): marcar o ÚLTIMO exercício ativo grava a Completion automática (DONE, ou o 1º conclusivo permitido) com `completedAt` = hora do último; desmarcar de uma série completa desfaz o automático; arquivar pelo cadastro os pendentes de hoje também conclui (mas incluir exercício numa série já concluída NÃO reabre o dia — `completeWorkoutAfterEdit`); estados escolhidos à mão nunca são tocados. Lápis de ajuste sempre visível no dia: exercício NÃO marcado ⇒ altera o plano (vale para os próximos treinos); marcado ⇒ corrige só o snapshot daquele dia — vale para qualquer data (hoje, passado ou futuro). A lista de exercícios vai completa em POST/PATCH `/api/tasks` (`exercises`, ordem = position; ausente no PATCH = mantém).
- **Dias futuros** são navegáveis e marcáveis (adiantar tarefas): `getDayPayload`, `setCompletion` e `setExerciseLog` aceitam qualquer data válida. Registro novo em dia futuro sem hora informada usa o nominal (ou "agora" se a tarefa não tem hora). Marcar o futuro não chama `syncAlarms`: o alarme daquele dia é descartado no disparo ("completed"), que então re-sincroniza para enfileirar a próxima ocorrência. No DayBoard, troca de dia por setas, arrasto horizontal (celular) e ←/→.
- Datas são strings "YYYY-MM-DD" no fuso do usuário; toda conversão local↔UTC via `date-fns-tz` (DST-correct). `nextOccurrence` busca até 400 dias (mês sem dia 31 ⇒ não ocorre).
- **Nunca duplique lógica de agendamento/estado em rotas ou componentes — sempre chame `lib/domain/`** (é o contrato testado).

## Agendamento e notificações (como funciona de ponta a ponta)

1. **Disparo é dirigido por eventos, sem polling**: qualquer mutação de tarefa/completion, cada disparo e o reconcile diário chamam `syncAlarms(taskId)`. Para tarefas ativas com hora fixa, o conjunto desejado = alarme de HOJE (se devido, não concluído, não entregue e no futuro) + NOMINAL da próxima ocorrência. O diff com `AlarmQueued` deleta/cria no Cloud Tasks.
2. Cloud Tasks chama `POST /api/internal/alarm` (OIDC da SA `alarm-runner`) → valida (ativa? devida? hoje? concluída?) → grava `AlarmDelivered` (P2002 = já entregue, descarta) → `sendPushToUser` → re-sync.
3. **A entrega na ponta é UM único caminho: Web Push (notificação)**. O overlay in-page de alarme (tela cheia + som em loop) existiu e foi **removido em 2026-10-17** — não recriar. O SW (`sw.ts`) recebe o push e SEMPRE faz `showNotification` com `requireInteraction: true` (mantém o toast aberto até o usuário interagir no Chrome/Edge desktop; Firefox/Safari ignoram a flag) — vibra/som/tag/renotify. Se há aba visível, o SW também manda `postMessage` (`PUSH_RECEIVED`) para o DayBoard revalidar o dia. Requer **opt-in por dispositivo**.
4. **Push é opt-in POR DISPOSITIVO**: Configurações → "Ativar notificações neste dispositivo" → `pushManager.subscribe` com a VAPID pública → `POST /api/push/subscribe` (upsert por `endpoint`). **Multi-dispositivo é suportado**: N linhas `PushSubscription` por usuário, uma por endpoint; `sendPushToUser` faz fan-out para todas e remove as que devolvem 404/410. iOS 16.4+ exige o PWA instalado (Adicionar à Tela de Início); Android/desktop exigem HTTPS. "Enviar notificação de teste" envia para todas as assinaturas e retorna `{sent}` — `sent: 0` significa que nenhum dispositivo está inscrito.

### Checklist de diagnóstico de push

1. Quantas assinaturas existem? (0 ⇒ nenhum dispositivo ativou — sem assinatura não há entrega nenhuma)
   ```sql
   SELECT u.email, split_part(split_part(ps.endpoint,'//',2),'/',1) AS push_service
   FROM "PushSubscription" ps JOIN "User" u ON u.id = ps."userId";
   ```
2. O pipeline disparou? `SELECT count(*) FROM "AlarmDelivered" WHERE "deliveredAt" > now() - interval '7 days';`
3. Testar em build de produção (`npm run build && npm start`) — o SW não existe em dev.

## Servidor MCP (assistentes de IA)

- URL do conector: `{APP_URL}/api/mcp` (Ajustes → "Assistentes de IA" mostra e copia; lista e revoga conexões). Funciona como conector remoto no Claude/ChatGPT e no Claude Code (`claude mcp add --transport http daily-chores {APP_URL}/api/mcp`).
- Fluxo: 401 com `WWW-Authenticate … resource_metadata` → cliente lê `/.well-known/oauth-protected-resource/api/mcp` → AS em `/.well-known/oauth-authorization-server` → `POST /api/oauth/register` → `/oauth/authorize` (login Google + "Permitir") → `POST /api/oauth/token`. `redirect_uri`: https, ou http só em loopback (porta livre, RFC 8252).
- Ferramentas: `list_tasks`, `get_day`, `get_stats`, `get_workout_history`, `get_shopping_list` (leitura); `create_task`, `update_task` (patch; `exercises` = lista COMPLETA com ids), `delete_task`, `set_task_state`, `log_exercise`; `create_shopping_place`, `update_shopping_place`, `delete_shopping_place`, `add_shopping_item`, `update_shopping_item`, `delete_shopping_item`. Quando o usuário acompanha outras pessoas (`SharedAccess`), o servidor registra também `list_people` e aceita `personId` opcional nas ferramentas de tarefas/dia/estatísticas/treinos, restringindo leitura e escrita aos `scopes` autorizados. As `instructions` do servidor explicam o domínio ao modelo.
- **Regra**: ferramenta nova chama um serviço de `lib/` (o mesmo das rotas REST) — se a lógica estiver dentro de uma rota, extraia para um serviço antes.
- Dev: depois de mudar o schema, **reinicie o `next dev`** — o PrismaClient fica em `globalThis` e não enxerga modelos novos via HMR.

## Autenticação (gotchas)

- `src/proxy.ts` (middleware) usa `authConfig` **edge-safe sem Prisma**; protege tudo exceto os caminhos públicos (incl. `/api/mcp`, `/api/oauth/**`, `/.well-known/**`, que têm auth própria). Páginas sem sessão vão para `/login?callbackUrl=…` (só caminhos internos são aceitos). As rotas de API validam sessão inline (`auth()` → `session.user.id`).
- **Gotcha Auth.js v5 beta**: o `user.id` dos callbacks NÃO é o googleSub — é um `crypto.randomUUID()`. O googleSub real vem em `profile.sub` / `account.providerAccountId`; o id do banco viaja no JWT como `token.uid` (com auto-recuperação para cookies antigos). Detalhes em `lib/auth-callbacks.ts` (testado em `auth-callbacks.test.ts`).
- Endpoints internos (`/api/internal/*`): produção = OIDC (`verifyIdToken` audience `CLOUD_TASKS_AUDIENCE` + email da SA); dev = header `x-dev-token: $DEV_ALARM_TOKEN`.

## Convenções

- Comentários e UI em pt-BR; comentários explicam "por quê"/restrições, são densos nos arquivos de domínio — manter o estilo.
- Testes (Vitest) cobrem o domínio puro (`domain/*.test.ts`) e os callbacks de auth; rodam sem banco. Ao mudar `domain/schedule.ts` ou `states.ts`, atualize/estenda os casos canônicos (DST, dia 31).
- Mutations de API respondem 401 sem sessão; erros de validação em pt-BR com status 400/404/409.
- `Cache-Control: no-store` nas APIs de payload (day/stats); DayBoard usa cache localStorage stale-while-revalidate (`lib/dayCache.ts`, chave `dc:day:v1:{userId}`, podado a 30 datas).
- Deploy completo (SAs, filas, secrets, Cloud Scheduler) está no README.md — fonte canônica dos comandos gcloud.

## Histórico de diagnóstico relevante

- **2026-12-02** — "Push de teste chega, mas nenhum alarme durante o dia": no projeto `daily-chores-510515` (região `us-west1`) as APIs Cloud Tasks/Scheduler **nunca tinham sido ativadas** (todo `syncAlarms` logava `PERMISSION_DENIED`), não havia fila `alarms`, SA `alarm-runner` nem job de reconcile; `AUTH_URL`/`NEXT_PUBLIC_APP_URL`/`CLOUD_TASKS_AUDIENCE` tinham **espaço inicial** e `ALARM_SA_EMAIL` apontava para o projeto errado. Corrigido no GCP; `lib/env.ts` passou a aparar as env vars. `DEV_ALARM_TOKEN` removido de produção. Diagnóstico: `gcloud logging read 'textPayload:"[sync]"'` e `gcloud tasks list --queue=alarms`.
- **2026-10-17** — Alarme in-page (overlay + som) **desativado e removido** (`AlarmListener`/`AlarmOverlay`/`alarms` do payload do dia): a entrega passou a ser exclusivamente a notificação push, com `requireInteraction: true` para o toast ficar aberto até o usuário interagir. Na mesma data a TaskRow passou a exibir **um único horário por linha** (previsto quando pendente; executado quando há registro, editável pela caneta — o pill de shift saiu da UI).
- **2026-10-07** — "Notificações chegam no browser mas não no telefone": o banco tinha **0 assinaturas push** e 10 `AlarmDelivered` nos últimos 7 dias — ou seja, o pipeline disparava, o push não tinha para quem enviar, e o browser era atendido pelo **overlay in-page** (que não dependia de push). Não é bug de "canal único por usuário": o modelo é multi-dispositivo por design; faltava o opt-in por dispositivo (no iOS, com o PWA instalado).
