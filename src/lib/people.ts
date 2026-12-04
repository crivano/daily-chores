/**
 * Agregação da lista de pessoas acompanhadas pelo profissional (server-only).
 * Para cada pessoa vinculada, resume adesão no período em seus escopos
 * autorizados (`MEAL` e/ou `WORKOUT`) e aponta quando houve o último registro.
 */
import { getMyInvite, listIncomingPeopleAccess, type AccessInviteDTO } from "./access";
import { normalizeAccessScopes, type AccessScope } from "./domain/access";
import { DEFAULT_TZ, dateInTZ } from "./domain/schedule";
import { buildStatsPayload, clampStatsRange, diffDays, mealAdherenceOf, mealAdherenceRate, conclusivesOf } from "./domain/stats";
import { prisma } from "./prisma";

export interface PersonMealSummary {
  due: number;
  marked: number;
  onPlan: number;
  bombs: number;
  cancelled: number;
  missed: number;
  adherenceRate: number; // 0..1 (conclusivos sem BOMB / due)
  conclusionRate: number; // 0..1 (todos os conclusivos / due)
}

export interface PersonWorkoutSummary {
  due: number;
  marked: number;
  concluded: number;
  cancelled: number;
  missed: number;
  conclusionRate: number; // 0..1
}

export interface PersonSummaryDTO {
  accessId: string;
  personId: string;
  name: string | null;
  email: string;
  timezone: string;
  scopes: AccessScope[];
  from: string;
  to: string;
  today: string;
  lastActivityDate: string | null;
  daysSinceActivity: number | null;
  meal: PersonMealSummary | null;
  workout: PersonWorkoutSummary | null;
}

export interface PeopleSummaryPayload {
  people: PersonSummaryDTO[];
  invite: AccessInviteDTO | null;
  professionalScopes: AccessScope[];
}

export async function getPeopleSummaryPayload(
  actorUserId: string,
  fromRaw?: string | null,
  toRaw?: string | null,
): Promise<PeopleSummaryPayload> {
  const [actor, incoming, invite] = await Promise.all([
    prisma.user.findUnique({ where: { id: actorUserId }, select: { professionalScopes: true } }),
    listIncomingPeopleAccess(actorUserId),
    getMyInvite(actorUserId),
  ]);
  const professionalScopes = normalizeAccessScopes(actor?.professionalScopes ?? []);
  const now = new Date();

  const people = await Promise.all(
    incoming.map(async (access): Promise<PersonSummaryDTO> => {
      const tz = access.owner.timezone ?? DEFAULT_TZ;
      const todayD = dateInTZ(now, tz);
      const range = clampStatsRange(fromRaw, toRaw, todayD);

      const tasks = await prisma.task.findMany({
        where: { userId: access.personId, kind: { in: access.allowedKinds } },
      });
      const taskIds = tasks.map((t) => t.id);

      const [completions, lastCompletion, lastExerciseLog] = taskIds.length
        ? await Promise.all([
            prisma.completion.findMany({
              where: {
                userId: access.personId,
                taskId: { in: taskIds },
                localDate: { gte: range.from, lte: range.to },
              },
            }),
            prisma.completion.findFirst({
              where: { userId: access.personId, taskId: { in: taskIds } },
              orderBy: { localDate: "desc" },
              select: { localDate: true },
            }),
            access.scopes.includes("WORKOUT")
              ? prisma.exerciseLog.findFirst({
                  where: { userId: access.personId, taskId: { in: taskIds } },
                  orderBy: { localDate: "desc" },
                  select: { localDate: true },
                })
              : Promise.resolve(null),
          ])
        : [[], null, null];

      const lastCandidates = [lastCompletion?.localDate, lastExerciseLog?.localDate].filter(
        (d): d is string => Boolean(d),
      );
      const lastActivityDate =
        lastCandidates.length > 0 ? lastCandidates.reduce((a, b) => (a > b ? a : b)) : null;
      const daysSinceActivity =
        lastActivityDate != null ? Math.max(0, diffDays(lastActivityDate, todayD)) : null;

      let meal: PersonMealSummary | null = null;
      if (access.scopes.includes("MEAL")) {
        const mealTasks = tasks.filter((t) => t.kind === "MEAL");
        const mealIds = new Set(mealTasks.map((t) => t.id));
        const mealCompletions = completions.filter((c) => mealIds.has(c.taskId));
        const stats = buildStatsPayload(
          mealTasks,
          mealCompletions,
          range.from,
          range.to,
          todayD,
          tz,
          !access.owner.timezone,
        );
        const onPlan = mealAdherenceOf(stats.totals);
        const bombs = stats.totals.BOMB;
        const cancelled = stats.totals.CANCELLED;
        const marked = onPlan + bombs + cancelled;
        meal = {
          due: stats.totalDue,
          marked,
          onPlan,
          bombs,
          cancelled,
          missed: Math.max(0, stats.totalDue - marked),
          adherenceRate: mealAdherenceRate(stats.totals, stats.totalDue),
          conclusionRate: stats.conclusionRate,
        };
      }

      let workout: PersonWorkoutSummary | null = null;
      if (access.scopes.includes("WORKOUT")) {
        const workoutTasks = tasks.filter((t) => t.kind === "WORKOUT");
        const workoutIds = new Set(workoutTasks.map((t) => t.id));
        const workoutCompletions = completions.filter((c) => workoutIds.has(c.taskId));
        const stats = buildStatsPayload(
          workoutTasks,
          workoutCompletions,
          range.from,
          range.to,
          todayD,
          tz,
          !access.owner.timezone,
        );
        const concluded = conclusivesOf(stats.totals);
        const cancelled = stats.totals.CANCELLED;
        const marked = concluded + cancelled;
        workout = {
          due: stats.totalDue,
          marked,
          concluded,
          cancelled,
          missed: Math.max(0, stats.totalDue - marked),
          conclusionRate: stats.conclusionRate,
        };
      }

      return {
        accessId: access.accessId,
        personId: access.personId,
        name: access.owner.name,
        email: access.owner.email,
        timezone: tz,
        scopes: access.scopes,
        from: range.from,
        to: range.to,
        today: todayD,
        lastActivityDate,
        daysSinceActivity,
        meal,
        workout,
      };
    }),
  );

  return { people, invite, professionalScopes };
}
