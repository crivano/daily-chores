/**
 * Servidor MCP do Daily Chores (SDK v2, @modelcontextprotocol/server) —
 * exposto em /api/mcp. Cada requisição constrói um McpServer amarrado ao
 * usuário do token OAuth (factory por requisição, sem estado entre chamadas).
 *
 * As ferramentas NÃO reimplementam regra nenhuma: delegam aos mesmos
 * serviços das rotas REST (taskService, completions, exercises, day, stats,
 * access), que por sua vez chamam lib/domain/ — inclusive o re-sync dos alarmes.
 */
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";

import { listIncomingPeopleAccess, resolvePersonAccess } from "../access";
import { setCompletion } from "../completions";
import { getDayPayload } from "../day";
import { DEFAULT_TZ, dateInTZ } from "../domain/schedule";
import { TASK_KINDS, type TaskKind } from "../domain/taskKind";
import { buildScopedTaskDTOs, buildTaskDTOs, compareTaskDTOs } from "../dto";
import { setExerciseLog } from "../exercises";
import { prisma } from "../prisma";
import {
  addShoppingItem,
  createShoppingPlace,
  deleteShoppingItem,
  deleteShoppingPlace,
  getShoppingPayload,
  updateShoppingItem,
  updateShoppingPlace,
} from "../shopping";
import { getStatsPayload } from "../stats";
import { createTask, deleteTask, updateTask } from "../taskService";
import { getWorkoutHistory } from "../workoutHistory";

const BASE_INSTRUCTIONS = `Daily Chores é o app de rotinas diárias do usuário (UI em pt-BR). Converse com ele em português.

Conceitos:
- Tarefa recorrente: scheduleType "WEEKLY" (weekdays: 0=domingo … 6=sábado) ou "MONTHLY" (monthDay 1..31; meses sem o dia não ocorrem). time "HH:mm" opcional (null = tarefa sem horário fixo). Tarefas com hora disparam notificação push no horário.
- Estados do dia: NONE (não marcado), DONE (feito), CANCELLED (cancelado — silencia mas não conta), HAPPY/INDIFFERENT/SAD (feito com humor), BOMB (falha registrada, ex.: estourou a dieta). allowedStates restringe os estados marcáveis (null/[] = todos) — só é configurável em tarefas SIMPLE. Os demais tipos têm estados FIXOS (o allowedStates enviado é ignorado): MEDICATION e WORKOUT = DONE/CANCELLED; MEAL = DONE/CANCELLED/HAPPY/INDIFFERENT/SAD/BOMB.
- Remédios: kind "MEDICATION" — tarefa comum (tomou = DONE, não vai tomar = CANCELLED).
- Séries de exercícios: kind "WORKOUT" com lista de exercícios (sets, reps, durationSec, load + loadUnit kg|lb, restSec, notes). Marcar o último exercício do dia conclui a tarefa automaticamente. Ajustar valores de um exercício NÃO marcado no dia muda o plano dos próximos treinos; de um exercício marcado, corrige só o registro daquele dia (vale para qualquer data). Todas as alterações feitas nos exercícios (cadastro ou ajustes no dia) ficam registradas de forma estruturada em get_workout_history (campo changes: changeType, sets, reps, durationSec, load, loadUnit, localDate, actorUserId, actorName, source UI|MCP).
- Refeições (cardápio): kind "MEAL" com mealPlan para consulta rápida no dia. Estrutura: options (≥ 1 variação, ex.: Jantar "Comida" e "Opção lanche"; name obrigatório quando há ≥ 2 variações), cada uma com items (food, quantity opcional, substitutions[] com food + quantity opcional) e notes opcional; além de notes gerais opcionais no mealPlan. Na tela Hoje o usuário abre o cardápio para consultar opções/substituições e marca o estado da tarefa normalmente.
- Lista de compras: dividida por locais configuráveis (ex.: Supermercado, Feira). Cada local mantém itens persistentes separados entre não marcados (checked=false → a comprar) e marcados (checked=true → já comprados/em casa). Quando um item acaba, basta desmarcá-lo (ou re-adicioná-lo com add_shopping_item) para voltar para "a comprar".
- Datas são "YYYY-MM-DD" no fuso do usuário; marcações valem para dias passados (correção) e futuros (adiantar). list_tasks e get_day informam a data de hoje.

Boas práticas: consulte list_tasks (ou get_shopping_list para compras) antes de criar/alterar (para obter ids e evitar duplicatas); confirme com o usuário antes de excluir tarefas/locais/itens; em update_task com exercises, envie a lista COMPLETA (com o id dos exercícios mantidos — omitidos são arquivados).`;

const PEOPLE_INSTRUCTIONS = `

Acompanhamento de outras pessoas (profissional):
- Você tem acesso compartilhado a outras pessoas (pacientes/alunos). Use list_people para listar personId, nome, e-mail e scopes autorizados ("MEAL" para refeições/nutrição, "WORKOUT" para treinos/personal).
- Para consultar ou alterar refeições/treinos de uma pessoa acompanhada, passe o parâmetro opcional personId em list_tasks, get_day, get_stats, get_workout_history, create_task, update_task, delete_task, set_task_state ou log_exercise.
- Omitir personId opera na sua própria conta. Com personId, leitura e escrita ficam restritas exclusivamente aos tipos autorizados em scopes (ex.: só MEAL e/ou só WORKOUT).`;

const STATE_VALUES = ["DONE", "CANCELLED", "HAPPY", "INDIFFERENT", "SAD", "BOMB"] as const;
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const TIME = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use HH:mm");

const exerciseSchema = z.object({
  id: z.string().optional().describe("Id de exercício existente (preserva o histórico). Omita para criar um novo."),
  name: z.string().describe("Nome do exercício (máx. 80)."),
  sets: z.number().int().min(1).max(99).nullable().optional().describe("Séries."),
  reps: z.number().int().min(1).max(999).nullable().optional().describe("Repetições por série."),
  durationSec: z.number().int().min(1).max(36000).nullable().optional().describe("Duração em segundos (exercícios por tempo)."),
  load: z.number().min(0).max(9999).nullable().optional().describe("Carga."),
  loadUnit: z.enum(["kg", "lb"]).optional().describe("Unidade da carga (padrão kg)."),
  restSec: z.number().int().min(0).max(3600).nullable().optional().describe("Descanso em segundos."),
  notes: z.string().max(300).nullable().optional().describe("Observações."),
});

const mealSubstitutionSchema = z.object({
  food: z.string().max(140).describe("Alimento ou opção de substituição (ex.: 'Arroz branco cozido' ou 'Ou escolha 3 porções do grupo 5')."),
  quantity: z.string().max(120).nullable().optional().describe("Quantidade equivalente (ex.: '3 colheres de sopa cheias (75g)')."),
});

const mealItemSchema = z.object({
  food: z.string().max(140).describe("Alimento principal (ex.: 'Batata doce, cozida')."),
  quantity: z.string().max(120).nullable().optional().describe("Quantidade recomendada (ex.: '3 fatias pequenas (120g)')."),
  substitutions: z
    .array(mealSubstitutionSchema)
    .max(20)
    .optional()
    .describe("Opções de substituição equivalentes para este item (pode ser vazio)."),
});

const mealOptionSchema = z.object({
  name: z
    .string()
    .max(60)
    .nullable()
    .optional()
    .describe("Nome da variação (ex.: 'Comida', 'Opção lanche'). Obrigatório quando há 2 ou mais opções; opcional quando há só 1."),
  items: z.array(mealItemSchema).min(1).max(30).describe("Itens desta variação na ordem de exibição."),
  notes: z.string().max(1500).nullable().optional().describe("Observações desta variação (suplementos, preparo, ordem de consumo; aceita quebras de linha)."),
});

const mealPlanSchema = z.object({
  options: z.array(mealOptionSchema).min(1).max(10).describe("Variações do cardápio da refeição (≥ 1)."),
  notes: z.string().max(1500).nullable().optional().describe("Observações gerais válidas para toda a refeição (opcional)."),
});

const taskFields = {
  name: z.string().describe("Nome da tarefa (máx. 80)."),
  scheduleType: z.enum(["WEEKLY", "MONTHLY"]).describe("Recorrência."),
  weekdays: z.array(z.number().int().min(0).max(6)).describe("WEEKLY: dias da semana, 0=domingo … 6=sábado."),
  monthDay: z.number().int().min(1).max(31).nullable().describe("MONTHLY: dia do mês."),
  time: TIME.nullable().describe("Horário fixo HH:mm; null = sem hora."),
  allowedStates: z.array(z.enum(STATE_VALUES)).nullable().describe("Estados marcáveis (só kind SIMPLE); null ou [] = todos. Ignorado nos demais tipos, que têm estados fixos."),
  active: z.boolean().describe("false desativa (sem notificações) sem excluir."),
  kind: z.enum(TASK_KINDS).describe("SIMPLE = tarefa comum; MEDICATION = remédio; WORKOUT = série de exercícios (exige exercises); MEAL = refeição com cardápio (exige mealPlan)."),
  exercises: z
    .array(exerciseSchema)
    .describe("Lista COMPLETA de exercícios da série, na ordem de execução. Exercícios ativos omitidos são arquivados."),
  mealPlan: mealPlanSchema.describe("Cardápio COMPLETO da refeição (usado quando kind = MEAL)."),
};

function json(data: unknown): CallToolResult {
  // JSON compacto: indentação só gastaria contexto do modelo.
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

function fail(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

async function todayFor(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const timezone = user?.timezone ?? DEFAULT_TZ;
  return { timezone, today: dateInTZ(new Date(), timezone) };
}

export async function buildMcpServer(userId: string): Promise<McpServer> {
  const incoming = await listIncomingPeopleAccess(userId);
  const hasPeople = incoming.length > 0;

  const server = new McpServer(
    { name: "daily-chores", title: "Daily Chores", version: "1.0.0" },
    { instructions: hasPeople ? BASE_INSTRUCTIONS + PEOPLE_INSTRUCTIONS : BASE_INSTRUCTIONS },
  );

  const personIdField = hasPeople
    ? {
        personId: z
          .string()
          .optional()
          .describe("Id de uma pessoa acompanhada (de list_people). Omita para atuar na sua própria conta."),
      }
    : {};

  type TargetResult =
    | { ok: true; targetUserId: string; allowedKinds?: TaskKind[] }
    | { ok: false; message: string };

  async function resolveTarget(personId?: string): Promise<TargetResult> {
    if (!personId) return { ok: true, targetUserId: userId };
    const access = await resolvePersonAccess(userId, personId);
    if (!access) return { ok: false, message: "Pessoa não encontrada ou sem permissão de acesso." };
    return { ok: true, targetUserId: access.personId, allowedKinds: access.allowedKinds };
  }

  // ---------------- pessoas acompanhadas ----------------

  if (hasPeople) {
    server.registerTool(
      "list_people",
      {
        title: "Listar pessoas acompanhadas",
        description:
          "Lista as pessoas que compartilharam acesso com você (pacientes/alunos), com personId, nome, e-mail e scopes permitidos (MEAL e/ou WORKOUT).",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => {
        const fresh = await listIncomingPeopleAccess(userId);
        return json({
          people: fresh.map((p) => ({
            personId: p.personId,
            name: p.owner.name,
            email: p.owner.email,
            scopes: p.scopes,
          })),
        });
      },
    );
  }

  // ---------------- leitura ----------------

  server.registerTool(
    "list_tasks",
    {
      title: "Listar tarefas",
      description:
        "Lista todas as tarefas cadastradas (ativas e inativas) com recorrência, horário, estados permitidos, exercícios das séries e cardápios das refeições. Também informa o fuso e a data de hoje.",
      inputSchema: z.object({ ...personIdField }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const target = await resolveTarget((args as { personId?: string }).personId);
      if (!target.ok) return fail(target.message);

      const tasks = await prisma.task.findMany({
        where: {
          userId: target.targetUserId,
          ...(target.allowedKinds ? { kind: { in: target.allowedKinds } } : {}),
        },
        include: { exercises: { where: { archivedAt: null }, orderBy: { position: "asc" } } },
      });
      const dtos = target.allowedKinds
        ? buildScopedTaskDTOs(tasks, target.allowedKinds)
        : buildTaskDTOs(tasks);
      return json({ ...(await todayFor(target.targetUserId)), tasks: dtos.sort(compareTaskDTOs) });
    },
  );

  server.registerTool(
    "get_day",
    {
      title: "Ver o dia",
      description:
        "Tarefas devidas em um dia (hoje por padrão) com o estado de cada uma, horários previstos/executados, progresso, exercícios das séries e cardápios das refeições.",
      inputSchema: z.object({
        date: DATE.optional().describe("Dia YYYY-MM-DD (padrão: hoje; passado ou futuro)."),
        ...personIdField,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const { date, personId } = args as { date?: string; personId?: string };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      return json(
        await getDayPayload(
          target.targetUserId,
          date ?? null,
          target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
        ),
      );
    },
  );

  server.registerTool(
    "get_stats",
    {
      title: "Estatísticas",
      description:
        "Estatísticas de um intervalo (padrão: últimos 7 dias): por tarefa, quantas vezes era devida, contagem por estado, faltas e taxa de conclusão; e a série temporal agregada (dia/semana/mês).",
      inputSchema: z.object({
        from: DATE.optional().describe("Início YYYY-MM-DD (inclusive)."),
        to: DATE.optional().describe("Fim YYYY-MM-DD (inclusive; padrão hoje)."),
        ...personIdField,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const { from, to, personId } = args as { from?: string; to?: string; personId?: string };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      return json(
        await getStatsPayload(
          target.targetUserId,
          from ?? null,
          to ?? null,
          target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
        ),
      );
    },
  );

  server.registerTool(
    "get_workout_history",
    {
      title: "Histórico do treino",
      description:
        "Plano atual de uma série de exercícios (kind WORKOUT), histórico do que foi realmente executado em cada dia (séries, reps, carga, hora) e histórico estruturado das alterações feitas nos exercícios (campo changes: changeType, sets, reps, durationSec, load, loadUnit, localDate, actorUserId, actorName e source UI|MCP). Padrão: últimos 30 dias.",
      inputSchema: z.object({
        taskId: z.string().describe("Id da tarefa WORKOUT."),
        from: DATE.optional(),
        to: DATE.optional(),
        ...personIdField,
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const { taskId, from, to, personId } = args as {
        taskId: string;
        from?: string;
        to?: string;
        personId?: string;
      };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      if (target.allowedKinds && !target.allowedKinds.includes("WORKOUT")) {
        return fail("Sem permissão para acessar treinos desta pessoa.");
      }
      const r = await getWorkoutHistory(target.targetUserId, taskId, from ?? null, to ?? null);
      return r.ok ? json(r.data) : fail(r.message);
    },
  );

  // ---------------- cadastro ----------------

  // Criação: só nome e recorrência são obrigatórios; patch: tudo opcional + taskId.
  const createSchema = z
    .object({ ...taskFields, ...personIdField })
    .partial()
    .required({ name: true, scheduleType: true });
  const updateSchema = z
    .object({ ...taskFields, ...personIdField })
    .partial()
    .extend({ taskId: z.string().describe("Id da tarefa.") });

  server.registerTool(
    "create_task",
    {
      title: "Criar tarefa",
      description:
        "Cria uma tarefa recorrente (simples, remédio com kind MEDICATION, série de exercícios com kind WORKOUT + exercises, ou refeição com kind MEAL + mealPlan). WEEKLY exige weekdays; MONTHLY exige monthDay. Em SIMPLE, sem allowedStates todos os estados ficam disponíveis; nos demais tipos os estados são fixos.",
      inputSchema: createSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (rawArgs) => {
      const { personId, ...args } = rawArgs as Record<string, unknown> & { personId?: string };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      const r = await createTask(
        target.targetUserId,
        args,
        target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
      );
      return r.ok ? json({ created: r.data }) : fail(r.message);
    },
  );

  server.registerTool(
    "update_task",
    {
      title: "Alterar tarefa",
      description:
        "Altera campos de uma tarefa existente (patch: só os campos enviados mudam). Para ajustar uma série, envie exercises com a lista completa — inclua o id dos exercícios mantidos; os omitidos são arquivados (o histórico é preservado). Para ajustar um cardápio, envie kind='MEAL' e mealPlan completo. Para só ativar/desativar, envie active.",
      inputSchema: updateSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (rawArgs) => {
      const { taskId, personId, ...patch } = rawArgs as Record<string, unknown> & {
        taskId: string;
        personId?: string;
      };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      const r = await updateTask(target.targetUserId, taskId, patch, {
        ...(target.allowedKinds ? { allowedKinds: target.allowedKinds } : {}),
        actorUserId: userId,
        source: "MCP",
      });
      return r.ok ? json({ updated: r.data }) : fail(r.message);
    },
  );

  server.registerTool(
    "delete_task",
    {
      title: "Excluir tarefa",
      description:
        "Exclui a tarefa e todo o seu histórico de marcações (irreversível — prefira update_task com active=false para pausar). Confirme com o usuário antes.",
      inputSchema: z.object({ taskId: z.string(), ...personIdField }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const { taskId, personId } = args as { taskId: string; personId?: string };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      const r = await deleteTask(
        target.targetUserId,
        taskId,
        target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
      );
      return r.ok ? json({ deleted: taskId }) : fail(r.message);
    },
  );

  // ---------------- marcações do dia ----------------

  server.registerTool(
    "set_task_state",
    {
      title: "Marcar tarefa",
      description:
        "Marca o estado de uma tarefa num dia (hoje por padrão; dias passados e futuros permitidos — futuro = adiantar). NONE desmarca. time (HH:mm) registra a hora da execução; sem state, só corrige a hora de um registro existente. Retorna o dia atualizado.",
      inputSchema: z.object({
        taskId: z.string(),
        state: z.enum(["NONE", ...STATE_VALUES]).optional().describe("Novo estado."),
        date: DATE.optional().describe("Dia YYYY-MM-DD (padrão hoje)."),
        time: TIME.optional().describe("Hora real da execução HH:mm (padrão: agora / nominal em dia passado)."),
        ...personIdField,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const { taskId, state, date, time, personId } = args as {
        taskId: string;
        state?: "NONE" | (typeof STATE_VALUES)[number];
        date?: string;
        time?: string;
        personId?: string;
      };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      const r = await setCompletion({
        userId: target.targetUserId,
        taskId,
        status: state ?? null,
        time: time ?? null,
        date: date ?? null,
        allowedKinds: target.allowedKinds,
      });
      return r.ok
        ? json(
            await getDayPayload(
              target.targetUserId,
              r.localDate,
              target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
            ),
          )
        : fail(r.message);
    },
  );

  server.registerTool(
    "log_exercise",
    {
      title: "Registrar exercício",
      description:
        "Marca/desmarca um exercício de uma série num dia e/ou ajusta os valores executados (patch parcial). Se o exercício fica marcado, os valores corrigem só o registro daquele dia; se fica desmarcado, viram o novo plano do exercício (qualquer data). Marcar o último exercício conclui a tarefa automaticamente. Os ids dos exercícios vêm de list_tasks ou get_day.",
      inputSchema: z.object({
        exerciseId: z.string(),
        done: z.boolean().optional().describe("true marca, false desmarca; omitido = mantém."),
        date: DATE.optional().describe("Dia YYYY-MM-DD (padrão hoje)."),
        values: z
          .object({
            sets: exerciseSchema.shape.sets,
            reps: exerciseSchema.shape.reps,
            durationSec: exerciseSchema.shape.durationSec,
            load: exerciseSchema.shape.load,
            loadUnit: exerciseSchema.shape.loadUnit,
          })
          .optional()
          .describe("Valores executados; só as chaves enviadas mudam (null limpa)."),
        ...personIdField,
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const { exerciseId, done, date, values, personId } = args as {
        exerciseId: string;
        done?: boolean;
        date?: string;
        values?: Record<string, unknown>;
        personId?: string;
      };
      const target = await resolveTarget(personId);
      if (!target.ok) return fail(target.message);
      // Só as chaves presentes entram no patch (validateValuesPatch usa `key in raw`).
      const patch = values
        ? Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined))
        : null;
      const r = await setExerciseLog({
        userId: target.targetUserId,
        exerciseId,
        date: date ?? null,
        done,
        values: patch,
        allowedKinds: target.allowedKinds,
        actorUserId: userId,
        source: "MCP",
      });
      return r.ok
        ? json(
            await getDayPayload(
              target.targetUserId,
              r.localDate,
              target.allowedKinds ? { allowedKinds: target.allowedKinds } : undefined,
            ),
          )
        : fail(r.message);
    },
  );

  // ---------------- lista de compras ----------------

  server.registerTool(
    "get_shopping_list",
    {
      title: "Ver lista de compras",
      description:
        "Lista todos os locais configurados (ex.: Supermercado, Feira) com seus itens divididos em não marcados (checked=false, a comprar) e marcados (checked=true, já comprados).",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => json(await getShoppingPayload(userId)),
  );

  server.registerTool(
    "create_shopping_place",
    {
      title: "Criar local de compras",
      description: "Cria um novo local na lista de compras (ex.: Supermercado, Feira, Farmácia).",
      inputSchema: z.object({
        name: z.string().describe("Nome do local (máx. 50)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ name }) => {
      const r = await createShoppingPlace(userId, { name });
      return r.ok ? json(r.data) : fail(r.message);
    },
  );

  server.registerTool(
    "update_shopping_place",
    {
      title: "Alterar local de compras",
      description: "Renomeia ou reordena um local de compras (position 0 = primeiro).",
      inputSchema: z.object({
        placeId: z.string().describe("Id do local."),
        name: z.string().optional().describe("Novo nome do local (máx. 50)."),
        position: z.number().int().min(0).optional().describe("Nova posição na lista de locais (0 = primeiro)."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ placeId, name, position }) => {
      const r = await updateShoppingPlace(userId, placeId, {
        ...(name !== undefined ? { name } : {}),
        ...(position !== undefined ? { position } : {}),
      });
      return r.ok ? json(r.data) : fail(r.message);
    },
  );

  server.registerTool(
    "delete_shopping_place",
    {
      title: "Excluir local de compras",
      description: "Exclui um local de compras e todos os seus itens (irreversível). Confirme com o usuário antes.",
      inputSchema: z.object({
        placeId: z.string().describe("Id do local."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ placeId }) => {
      const r = await deleteShoppingPlace(userId, placeId);
      return r.ok ? json({ deleted: placeId, shopping: r.data }) : fail(r.message);
    },
  );

  server.registerTool(
    "add_shopping_item",
    {
      title: "Adicionar item à lista de compras",
      description:
        "Adiciona um item a um local (ou desmarca automaticamente caso ele já exista entre os marcados daquele local).",
      inputSchema: z.object({
        placeId: z.string().describe("Id do local (obtenha via get_shopping_list)."),
        name: z.string().describe("Nome do item (máx. 100)."),
        quantity: z.string().max(60).nullable().optional().describe("Quantidade ou observação (ex.: '2 caixas', '1 kg')."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ placeId, name, quantity }) => {
      const r = await addShoppingItem(userId, { placeId, name, quantity });
      return r.ok ? json(r.data) : fail(r.message);
    },
  );

  server.registerTool(
    "update_shopping_item",
    {
      title: "Atualizar item de compra",
      description:
        "Marca/desmarca um item (checked=false coloca em 'a comprar'; checked=true coloca em 'marcados'), edita nome/quantidade ou move para outro local.",
      inputSchema: z.object({
        itemId: z.string().describe("Id do item."),
        name: z.string().optional().describe("Novo nome (máx. 100)."),
        quantity: z.string().max(60).nullable().optional().describe("Quantidade/obs. (null ou '' limpa)."),
        checked: z.boolean().optional().describe("false = a comprar; true = já comprado/marcado."),
        placeId: z.string().optional().describe("Id de outro local para mover o item."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ itemId, name, quantity, checked, placeId }) => {
      const r = await updateShoppingItem(userId, itemId, {
        ...(name !== undefined ? { name } : {}),
        ...(quantity !== undefined ? { quantity } : {}),
        ...(checked !== undefined ? { checked } : {}),
        ...(placeId !== undefined ? { placeId } : {}),
      });
      return r.ok ? json(r.data) : fail(r.message);
    },
  );

  server.registerTool(
    "delete_shopping_item",
    {
      title: "Excluir item de compra",
      description:
        "Exclui permanentemente um item da lista de compras. Prefira update_shopping_item com checked=true se for um item recorrente que já foi comprado.",
      inputSchema: z.object({
        itemId: z.string().describe("Id do item."),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ itemId }) => {
      const r = await deleteShoppingItem(userId, itemId);
      return r.ok ? json({ deleted: itemId, shopping: r.data }) : fail(r.message);
    },
  );

  return server;
}
