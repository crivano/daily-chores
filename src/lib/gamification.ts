/**
 * Serviço de gamificação e mascote (server-only — usa Prisma).
 *
 * Responsabilidades:
 * - Fechamento diário lazy e determinístico (`settlePendingDays`);
 * - Recompensas/estornos idempotentes por checkbox (`applyTaskGamification` e
 *   `applyExerciseGamification`);
 * - Avaliação de conquistas permanentes;
 * - Hub do mascote, loja, equipar itens e uso de consumíveis.
 */

import type { MascotProfile, Prisma } from "@/generated/prisma/client";
import {
  ACHIEVEMENTS,
  MAX_HP,
  RECOVERY_DAYS_NEEDED,
  SHOP_ITEMS,
  STAGE_LABELS,
  baseStageForLevel,
  deriveMood,
  effectiveStage,
  evaluateDaySettlement,
  exerciseReward,
  findAchievement,
  findShopItem,
  isMascotSpecies,
  levelFromXp,
  meetsRank,
  nextRankAfter,
  rankFromPoints,
  speciesOf,
  streakMultiplier,
  taskReward,
  type AchievementStatusDTO,
  type GameDeltaDTO,
  type LedgerEntryDTO,
  type MascotHubDTO,
  type MascotSummaryDTO,
  type SettlementReportDTO,
  type ShopCategory,
  type ShopItemStatusDTO,
} from "./domain/gamification";
import { DEFAULT_TZ, addDays, dateInTZ, due } from "./domain/schedule";
import { COMPLETION_STATUSES, isConclusive, type TaskState } from "./domain/states";
import { isTaskKind, type TaskKind } from "./domain/taskKind";
import { prisma } from "./prisma";

type Tx = Prisma.TransactionClient;

const MAX_SETTLE_DAYS = 30;
const CONCLUSIVE_STATUSES = COMPLETION_STATUSES.filter((s) => isConclusive(s));
const MEAL_CLEAN_STATUSES = CONCLUSIVE_STATUSES.filter((s) => s !== "BOMB");

function isUniqueError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

/**
 * Garante a existência do MascotProfile. Usuários novos/existentes começam com
 * `lastSettledDate = ontem`, evitando punição retroativa por dias anteriores à
 * criação do perfil.
 */
async function ensureMascotProfileTx(tx: Tx, userId: string, todayD: string): Promise<MascotProfile> {
  const existing = await tx.mascotProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await tx.mascotProfile.create({
      data: {
        userId,
        lastSettledDate: addDays(todayD, -1),
      },
    });
  } catch (err) {
    if (isUniqueError(err)) {
      return await tx.mascotProfile.findUniqueOrThrow({ where: { userId } });
    }
    throw err;
  }
}

export async function ensureMascotProfile(userId: string, todayD: string): Promise<MascotProfile> {
  const existing = await prisma.mascotProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await prisma.mascotProfile.create({
      data: {
        userId,
        lastSettledDate: addDays(todayD, -1),
      },
    });
  } catch (err) {
    if (isUniqueError(err)) {
      return await prisma.mascotProfile.findUniqueOrThrow({ where: { userId } });
    }
    throw err;
  }
}

/** Constrói o DTO do mascote aplicando locks de patente em itens equipados. */
export function buildMascotSummary(
  profile: MascotProfile,
  opts?: { dayConcluded?: number; dayTotal?: number; shieldCount?: number },
): MascotSummaryDTO {
  const lv = levelFromXp(profile.xp);
  const baseStage = baseStageForLevel(lv.level);
  const stage = effectiveStage(lv.level, profile.stagePenalty);
  const rank = rankFromPoints(profile.consistencyPoints);
  const nextRank = nextRankAfter(rank.id);
  const mood = deriveMood({
    hp: profile.hp,
    isSick: profile.isSick,
    dayConcluded: opts?.dayConcluded ?? 0,
    dayTotal: opts?.dayTotal ?? 0,
  });

  const lockedEquipped: string[] = [];
  const checkEquipped = (itemId: string | null): string | null => {
    if (!itemId) return null;
    const def = findShopItem(itemId);
    if (def?.requiredRank && !meetsRank(profile.consistencyPoints, def.requiredRank)) {
      lockedEquipped.push(itemId);
      return null;
    }
    return itemId;
  };

  const effectiveHat = checkEquipped(profile.equippedHat);
  const effectiveAccessory = checkEquipped(profile.equippedAccessory);
  const effectiveBackdrop = checkEquipped(profile.equippedBackdrop) ?? "backdrop_morning";

  return {
    species: speciesOf(profile.species),
    name: profile.name,
    onboarded: profile.onboarded,
    xp: profile.xp,
    level: lv.level,
    currentLevelXp: lv.currentLevelXp,
    nextLevelXp: lv.nextLevelXp,
    levelProgress: lv.progress,
    baseStage,
    stage,
    stageLabel: STAGE_LABELS[stage],
    stagePenalty: profile.stagePenalty,
    recoveryDays: profile.recoveryDays,
    recoveryNeeded: RECOVERY_DAYS_NEEDED,
    isSick: profile.isSick,
    hp: profile.hp,
    maxHp: MAX_HP,
    coins: profile.coins,
    streak: profile.streak,
    bestStreak: profile.bestStreak,
    multiplier: streakMultiplier(profile.streak),
    consistencyPoints: profile.consistencyPoints,
    rank: rank.id,
    rankLabel: rank.label,
    rankEmoji: rank.emoji,
    nextRank: nextRank
      ? { id: nextRank.id, label: nextRank.label, minPoints: nextRank.minPoints }
      : null,
    mood,
    shieldCount: opts?.shieldCount ?? 0,
    equippedHat: profile.equippedHat,
    equippedAccessory: profile.equippedAccessory,
    equippedBackdrop: profile.equippedBackdrop,
    effectiveHat,
    effectiveAccessory,
    effectiveBackdrop,
    lockedEquipped,
    soundEnabled: profile.soundEnabled,
  };
}

/**
 * Avalia e desbloqueia conquistas elegíveis dentro da transação atual,
 * creditando as moedas bônus de cada conquista.
 */
async function evaluateAchievementsTx(
  tx: Tx,
  userId: string,
  profile: MascotProfile,
  hints?: { shopPurchase?: boolean; phoenix?: boolean },
): Promise<{
  profile: MascotProfile;
  unlocked: Array<{ id: string; title: string; emoji: string; rewardCoins: number }>;
}> {
  const existingRows = await tx.userAchievement.findMany({
    where: { userId },
    select: { achievementId: true },
  });
  const owned = new Set(existingRows.map((r) => r.achievementId));
  const candidates: string[] = [];

  const needChecks =
    !owned.has("first_check") ||
    !owned.has("checks_25") ||
    !owned.has("checks_100") ||
    !owned.has("checks_500");
  if (needChecks) {
    const count = await tx.completion.count({
      where: { userId, status: { in: CONCLUSIVE_STATUSES } },
    });
    if (count >= 1 && !owned.has("first_check")) candidates.push("first_check");
    if (count >= 25 && !owned.has("checks_25")) candidates.push("checks_25");
    if (count >= 100 && !owned.has("checks_100")) candidates.push("checks_100");
    if (count >= 500 && !owned.has("checks_500")) candidates.push("checks_500");
  }

  if (!owned.has("first_workout") || !owned.has("workouts_10")) {
    const count = await tx.completion.count({
      where: { userId, status: { in: CONCLUSIVE_STATUSES }, task: { kind: "WORKOUT" } },
    });
    if (count >= 1 && !owned.has("first_workout")) candidates.push("first_workout");
    if (count >= 10 && !owned.has("workouts_10")) candidates.push("workouts_10");
  }

  if (!owned.has("meals_15")) {
    const count = await tx.completion.count({
      where: { userId, status: { in: MEAL_CLEAN_STATUSES }, task: { kind: "MEAL" } },
    });
    if (count >= 15) candidates.push("meals_15");
  }

  if (!owned.has("meds_15")) {
    const count = await tx.completion.count({
      where: { userId, status: { in: CONCLUSIVE_STATUSES }, task: { kind: "MEDICATION" } },
    });
    if (count >= 15) candidates.push("meds_15");
  }

  const peakStreak = Math.max(profile.streak, profile.bestStreak);
  if (peakStreak >= 3 && !owned.has("streak_3")) candidates.push("streak_3");
  if (peakStreak >= 7 && !owned.has("streak_7")) candidates.push("streak_7");
  if (peakStreak >= 30 && !owned.has("streak_30")) candidates.push("streak_30");

  if (!owned.has("perfect_1") || !owned.has("perfect_7")) {
    const count = await tx.gamificationLedger.count({
      where: { userId, kind: "SETTLE_PERFECT" },
    });
    if (count >= 1 && !owned.has("perfect_1")) candidates.push("perfect_1");
    if (count >= 7 && !owned.has("perfect_7")) candidates.push("perfect_7");
  }

  if (meetsRank(profile.consistencyPoints, "SILVER") && !owned.has("rank_silver")) {
    candidates.push("rank_silver");
  }
  if (meetsRank(profile.consistencyPoints, "GOLD") && !owned.has("rank_gold")) {
    candidates.push("rank_gold");
  }
  if (meetsRank(profile.consistencyPoints, "DIAMOND") && !owned.has("rank_diamond")) {
    candidates.push("rank_diamond");
  }

  if (hints?.shopPurchase && !owned.has("shop_first")) {
    candidates.push("shop_first");
  }
  if (hints?.phoenix && !owned.has("phoenix")) {
    candidates.push("phoenix");
  }

  if (candidates.length === 0) return { profile, unlocked: [] };

  let bonusCoins = 0;
  const unlocked: Array<{ id: string; title: string; emoji: string; rewardCoins: number }> = [];
  const todayStr = profile.lastSettledDate ? addDays(profile.lastSettledDate, 1) : "1970-01-01";

  for (const id of candidates) {
    const def = findAchievement(id);
    if (!def) continue;
    try {
      await tx.userAchievement.create({ data: { userId, achievementId: id } });
      await tx.gamificationLedger.create({
        data: {
          userId,
          sourceKey: `ACH:${id}`,
          localDate: todayStr,
          kind: "ACHIEVEMENT",
          summary: `Conquista: ${def.title}`,
          coinsDelta: def.rewardCoins,
        },
      });
      bonusCoins += def.rewardCoins;
      unlocked.push({
        id: def.id,
        title: def.title,
        emoji: def.emoji,
        rewardCoins: def.rewardCoins,
      });
    } catch (err) {
      if (!isUniqueError(err)) throw err;
    }
  }

  if (bonusCoins > 0) {
    profile = await tx.mascotProfile.update({
      where: { id: profile.id },
      data: { coins: { increment: bonusCoins } },
    });
  }

  return { profile, unlocked };
}

/**
 * Fechamento diário lazy: avalia dias entre `lastSettledDate + 1` e `ontem` no
 * fuso do usuário. Idempotente por `lastSettledDate` e `GamificationLedger`.
 */
export async function settlePendingDays(userId: string): Promise<{
  profile: MascotProfile;
  shieldCount: number;
  reports: SettlementReportDTO[];
}> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const todayD = dateInTZ(new Date(), tz);
  const yesterday = addDays(todayD, -1);

  const initialProfile = await ensureMascotProfile(userId, todayD);
  const shieldRow = await prisma.userItem.findUnique({
    where: { userId_itemId: { userId, itemId: "item_shield" } },
  });
  const initialShields = shieldRow?.quantity ?? 0;

  if (initialProfile.lastSettledDate && initialProfile.lastSettledDate >= yesterday) {
    return { profile: initialProfile, shieldCount: initialShields, reports: [] };
  }

  const startCandidate = initialProfile.lastSettledDate
    ? addDays(initialProfile.lastSettledDate, 1)
    : yesterday;
  const earliestAllowed = addDays(yesterday, -(MAX_SETTLE_DAYS - 1));
  const startDate = startCandidate < earliestAllowed ? earliestAllowed : startCandidate;

  const dates: string[] = [];
  for (let d = startDate; d <= yesterday; d = addDays(d, 1)) {
    dates.push(d);
  }
  if (dates.length === 0) {
    return { profile: initialProfile, shieldCount: initialShields, reports: [] };
  }

  const [tasks, completions] = await Promise.all([
    prisma.task.findMany({ where: { userId, active: true } }),
    prisma.completion.findMany({ where: { userId, localDate: { in: dates } } }),
  ]);

  const complByDate = new Map<string, Map<string, string>>();
  for (const c of completions) {
    let map = complByDate.get(c.localDate);
    if (!map) {
      map = new Map();
      complByDate.set(c.localDate, map);
    }
    map.set(c.taskId, c.status);
  }

  return await prisma.$transaction(async (tx) => {
    const profile = await ensureMascotProfileTx(tx, userId, todayD);
    if (profile.lastSettledDate && profile.lastSettledDate >= yesterday) {
      const sh = await tx.userItem.findUnique({
        where: { userId_itemId: { userId, itemId: "item_shield" } },
      });
      return { profile, shieldCount: sh?.quantity ?? 0, reports: [] };
    }

    const shRow = await tx.userItem.findUnique({
      where: { userId_itemId: { userId, itemId: "item_shield" } },
    });
    let shields = shRow?.quantity ?? 0;
    let shieldsUsed = 0;

    let xp = profile.xp;
    let coins = profile.coins;
    let hp = profile.hp;
    let streak = profile.streak;
    let bestStreak = profile.bestStreak;
    let consistencyPoints = profile.consistencyPoints;
    let stagePenalty = profile.stagePenalty;
    let recoveryDays = profile.recoveryDays;
    let isSick = profile.isSick;
    let phoenixTriggered = false;

    const reports: SettlementReportDTO[] = [];
    const ledgerRows: Prisma.GamificationLedgerCreateManyInput[] = [];

    for (const d of dates) {
      if (profile.lastSettledDate && d <= profile.lastSettledDate) continue;

      const dayCompls = complByDate.get(d);
      // Tarefa só conta no fechamento se já existia naquela data local e era devida.
      const dueTasks = tasks.filter((t) => t.active && dateInTZ(t.createdAt, tz) <= d && due(t, d));
      let concludedCount = 0;
      let cancelledCount = 0;
      for (const t of dueTasks) {
        const status = dayCompls?.get(t.id);
        if (!status) continue;
        if (isConclusive(status)) concludedCount += 1;
        else if (status === "CANCELLED") cancelledCount += 1;
      }

      const out = evaluateDaySettlement({
        localDate: d,
        dueCount: dueTasks.length,
        concludedCount,
        cancelledCount,
        currentXp: xp,
        currentCoins: coins,
        currentHp: hp,
        currentStreak: streak,
        currentBestStreak: bestStreak,
        currentConsistencyPoints: consistencyPoints,
        currentStagePenalty: stagePenalty,
        currentRecoveryDays: recoveryDays,
        currentIsSick: isSick,
        shieldCount: shields,
      });

      xp = out.newXp;
      coins = out.newCoins;
      hp = out.newHp;
      streak = out.newStreak;
      bestStreak = out.newBestStreak;
      consistencyPoints = out.newConsistencyPoints;
      stagePenalty = out.newStagePenalty;
      recoveryDays = out.newRecoveryDays;
      isSick = out.newIsSick;
      if (out.shieldUsed) {
        shields = Math.max(0, shields - 1);
        shieldsUsed += 1;
      }
      if (out.curedSickness || out.recoveredStage) {
        phoenixTriggered = true;
      }

      if (out.outcome !== "REST") {
        reports.push({
          localDate: out.localDate,
          outcome: out.outcome,
          dueCount: out.dueCount,
          effectiveDue: out.effectiveDue,
          concludedCount: out.concludedCount,
          missedCount: out.missedCount,
          xpDelta: out.xpDelta,
          coinsDelta: out.coinsDelta,
          hpDelta: out.hpDelta,
          consistencyDelta: out.consistencyDelta,
          shieldUsed: out.shieldUsed,
          collapsed: out.collapsed,
          regressedStage: out.regressedStage,
          recoveredStage: out.recoveredStage,
          curedSickness: out.curedSickness,
          prevRank: out.prevRank,
          newRank: out.newRank,
          summary: out.summary,
        });
        ledgerRows.push({
          userId,
          sourceKey: `SETTLE:${d}`,
          localDate: d,
          kind: `SETTLE_${out.outcome}`,
          summary: out.summary,
          xpDelta: out.xpDelta,
          coinsDelta: out.coinsDelta,
          hpDelta: out.hpDelta,
          consistencyDelta: out.consistencyDelta,
        });
      }
    }

    if (shieldsUsed > 0 && shRow) {
      if (shields <= 0) {
        await tx.userItem.delete({ where: { id: shRow.id } });
      } else {
        await tx.userItem.update({ where: { id: shRow.id }, data: { quantity: shields } });
      }
    }

    if (ledgerRows.length > 0) {
      await tx.gamificationLedger.createMany({ data: ledgerRows, skipDuplicates: true });
    }

    let updated = await tx.mascotProfile.update({
      where: { id: profile.id },
      data: {
        xp,
        coins,
        hp,
        streak,
        bestStreak,
        consistencyPoints,
        stagePenalty,
        recoveryDays,
        isSick,
        lastSettledDate: yesterday,
      },
    });

    const achRes = await evaluateAchievementsTx(tx, userId, updated, {
      phoenix: phoenixTriggered,
    });
    updated = achRes.profile;

    return { profile: updated, shieldCount: shields, reports };
  });
}

/**
 * Aplica recompensa ou estorno idempotente ao alterar o estado de uma tarefa.
 */
export async function applyTaskGamification(args: {
  userId: string;
  taskId: string;
  taskKind: TaskKind;
  taskName: string;
  localDate: string;
  newStatus: TaskState;
}): Promise<GameDeltaDTO> {
  const { userId, taskId, taskKind, taskName, localDate, newStatus } = args;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);

  const taskKey = `TASK:${taskId}:${localDate}`;
  const bombKey = `BOMB:${taskId}:${localDate}`;

  return await prisma.$transaction(async (tx) => {
    let profile = await ensureMascotProfileTx(tx, userId, todayD);
    const prevLevel = levelFromXp(profile.xp).level;

    const existingRows = await tx.gamificationLedger.findMany({
      where: { userId, sourceKey: { in: [taskKey, bombKey] } },
    });
    const prevTaskRow = existingRows.find((r) => r.sourceKey === taskKey) ?? null;
    const prevBombRow = existingRows.find((r) => r.sourceKey === bombKey) ?? null;

    let xpDelta = 0;
    let coinsDelta = 0;
    let hpDelta = 0;
    let isPenalty = false;
    let bubbleText: string | null = null;

    const reward = taskReward(taskKind, newStatus, profile.streak);

    if (newStatus === "BOMB") {
      // Sai de recompensa positiva (se havia) e aplica penalidade de bomba.
      if (prevTaskRow) {
        xpDelta -= prevTaskRow.xpDelta;
        coinsDelta -= prevTaskRow.coinsDelta;
        hpDelta -= prevTaskRow.hpDelta;
        await tx.gamificationLedger.delete({ where: { id: prevTaskRow.id } });
      }
      if (!prevBombRow) {
        xpDelta += reward.xp;
        coinsDelta += reward.coins;
        hpDelta += reward.hp;
        await tx.gamificationLedger.create({
          data: {
            userId,
            sourceKey: bombKey,
            localDate,
            kind: "TASK_BOMB",
            summary: `Bomba em ${taskName}`,
            xpDelta: reward.xp,
            coinsDelta: reward.coins,
            hpDelta: reward.hp,
          },
        });
      }
      isPenalty = true;
      bubbleText = `Eita! Bomba em "${taskName}" (${reward.hp} HP)`;
    } else if (isConclusive(newStatus)) {
      // Sai de bomba (se havia) e garante a recompensa positiva do checkbox.
      if (prevBombRow) {
        xpDelta -= prevBombRow.xpDelta;
        coinsDelta -= prevBombRow.coinsDelta;
        hpDelta -= prevBombRow.hpDelta;
        await tx.gamificationLedger.delete({ where: { id: prevBombRow.id } });
      }
      if (!prevTaskRow) {
        xpDelta += reward.xp;
        coinsDelta += reward.coins;
        hpDelta += reward.hp;
        await tx.gamificationLedger.create({
          data: {
            userId,
            sourceKey: taskKey,
            localDate,
            kind: taskKind === "WORKOUT" ? "WORKOUT_DONE" : "TASK_DONE",
            summary:
              taskKind === "WORKOUT"
                ? `Treino concluído: ${taskName}`
                : `Concluído: ${taskName}`,
            xpDelta: reward.xp,
            coinsDelta: reward.coins,
            hpDelta: reward.hp,
          },
        });
        bubbleText =
          taskKind === "WORKOUT"
            ? `Treino fechado! +${reward.xp} XP · +${reward.coins} 🪙`
            : `Mandou bem! +${reward.xp} XP · +${reward.coins} 🪙`;
      }
    } else {
      // NONE ou CANCELLED: estorna o que estava creditado neste dia.
      if (prevTaskRow) {
        xpDelta -= prevTaskRow.xpDelta;
        coinsDelta -= prevTaskRow.coinsDelta;
        hpDelta -= prevTaskRow.hpDelta;
        await tx.gamificationLedger.delete({ where: { id: prevTaskRow.id } });
      }
      if (prevBombRow) {
        xpDelta -= prevBombRow.xpDelta;
        coinsDelta -= prevBombRow.coinsDelta;
        hpDelta -= prevBombRow.hpDelta;
        await tx.gamificationLedger.delete({ where: { id: prevBombRow.id } });
      }
    }

    if (xpDelta !== 0 || coinsDelta !== 0 || hpDelta !== 0) {
      const nextXp = Math.max(0, profile.xp + xpDelta);
      const nextCoins = Math.max(0, profile.coins + coinsDelta);
      // Nunca causa colapso no meio do dia (mínimo 1 HP); colapso só no fechamento diário.
      const nextHp = Math.max(1, Math.min(MAX_HP, profile.hp + hpDelta));
      profile = await tx.mascotProfile.update({
        where: { id: profile.id },
        data: { xp: nextXp, coins: nextCoins, hp: nextHp },
      });
    }

    const achRes = await evaluateAchievementsTx(tx, userId, profile);
    profile = achRes.profile;
    const newLevel = levelFromXp(profile.xp).level;
    const leveledUp = newLevel > prevLevel;

    if (leveledUp) {
      bubbleText = `Subiu para o Nível ${newLevel}! 🎉`;
    }

    return {
      taskId,
      xpDelta,
      coinsDelta,
      hpDelta,
      leveledUp,
      newLevel,
      isPenalty,
      unlockedAchievements: achRes.unlocked,
      bubbleText,
    };
  });
}

/**
 * Micro-recompensa ou estorno idempotente ao marcar/desmarcar um exercício de treino.
 * Quando a série fecha ou reabre automaticamente, combina com `applyTaskGamification`.
 */
export async function applyExerciseGamification(args: {
  userId: string;
  taskId: string;
  taskName: string;
  exerciseId: string;
  exerciseName: string;
  localDate: string;
  done: boolean;
  workoutAutoState: "NONE" | "DONE" | null;
}): Promise<GameDeltaDTO> {
  const { userId, taskId, taskName, exerciseId, exerciseName, localDate, done, workoutAutoState } = args;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);
  const exKey = `EX:${exerciseId}:${localDate}`;

  const exDelta = await prisma.$transaction(async (tx) => {
    let profile = await ensureMascotProfileTx(tx, userId, todayD);
    const prevLevel = levelFromXp(profile.xp).level;
    const existing = await tx.gamificationLedger.findUnique({
      where: { userId_sourceKey: { userId, sourceKey: exKey } },
    });

    let xpDelta = 0;
    let coinsDelta = 0;
    let hpDelta = 0;

    if (done && !existing) {
      const r = exerciseReward(profile.streak);
      xpDelta = r.xp;
      coinsDelta = r.coins;
      hpDelta = r.hp;
      await tx.gamificationLedger.create({
        data: {
          userId,
          sourceKey: exKey,
          localDate,
          kind: "EXERCISE_DONE",
          summary: `Exercício: ${exerciseName}`,
          xpDelta,
          coinsDelta,
          hpDelta,
        },
      });
    } else if (!done && existing) {
      xpDelta = -existing.xpDelta;
      coinsDelta = -existing.coinsDelta;
      hpDelta = -existing.hpDelta;
      await tx.gamificationLedger.delete({ where: { id: existing.id } });
    }

    if (xpDelta !== 0 || coinsDelta !== 0 || hpDelta !== 0) {
      profile = await tx.mascotProfile.update({
        where: { id: profile.id },
        data: {
          xp: Math.max(0, profile.xp + xpDelta),
          coins: Math.max(0, profile.coins + coinsDelta),
          hp: Math.max(1, Math.min(MAX_HP, profile.hp + hpDelta)),
        },
      });
    }

    const newLevel = levelFromXp(profile.xp).level;
    return {
      xpDelta,
      coinsDelta,
      hpDelta,
      leveledUp: newLevel > prevLevel,
      newLevel,
    };
  });

  let taskDelta: GameDeltaDTO | null = null;
  if (workoutAutoState !== null) {
    taskDelta = await applyTaskGamification({
      userId,
      taskId,
      taskKind: "WORKOUT",
      taskName,
      localDate,
      newStatus: workoutAutoState,
    });
  }

  const totalXp = exDelta.xpDelta + (taskDelta?.xpDelta ?? 0);
  const totalCoins = exDelta.coinsDelta + (taskDelta?.coinsDelta ?? 0);
  const totalHp = exDelta.hpDelta + (taskDelta?.hpDelta ?? 0);
  const newLevel = taskDelta?.newLevel ?? exDelta.newLevel;
  const leveledUp = exDelta.leveledUp || Boolean(taskDelta?.leveledUp);

  let bubbleText: string | null = taskDelta?.bubbleText ?? null;
  if (!bubbleText && totalXp > 0) {
    bubbleText = `+${totalXp} XP · +${totalCoins} 🪙`;
  }
  if (leveledUp) {
    bubbleText = `Subiu para o Nível ${newLevel}! 🎉`;
  }

  return {
    taskId,
    exerciseId,
    xpDelta: totalXp,
    coinsDelta: totalCoins,
    hpDelta: totalHp,
    leveledUp,
    newLevel,
    isPenalty: false,
    unlockedAchievements: taskDelta?.unlockedAchievements ?? [],
    bubbleText,
  };
}

/** Monta os dados completos da página `/mascot` (loja, conquistas, diário). */
export async function getMascotHubPayload(userId: string): Promise<MascotHubDTO> {
  const { profile, shieldCount } = await settlePendingDays(userId);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const todayD = dateInTZ(new Date(), tz);

  const [tasks, todayCompletions, ownedRows, achRows, ledgerRows] = await Promise.all([
    prisma.task.findMany({ where: { userId, active: true } }),
    prisma.completion.findMany({ where: { userId, localDate: todayD } }),
    prisma.userItem.findMany({ where: { userId } }),
    prisma.userAchievement.findMany({ where: { userId } }),
    prisma.gamificationLedger.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const dueToday = tasks.filter((t) => due(t, todayD));
  const complIds = new Map(todayCompletions.map((c) => [c.taskId, c.status]));
  const dayConcluded = dueToday.filter((t) => {
    const s = complIds.get(t.id);
    return s ? isConclusive(s) : false;
  }).length;

  const mascot = buildMascotSummary(profile, {
    dayConcluded,
    dayTotal: dueToday.length,
    shieldCount,
  });

  const qtyByItem = new Map(ownedRows.map((r) => [r.itemId, r.quantity]));
  const achMap = new Map(achRows.map((a) => [a.achievementId, a.unlockedAt]));

  const shop: ShopItemStatusDTO[] = SHOP_ITEMS.map((item) => {
    const qty = item.defaultOwned ? 1 : (qtyByItem.get(item.id) ?? 0);
    const owned = item.category === "consumable" ? qty > 0 : qty >= 1;
    const equipped =
      profile.equippedHat === item.id ||
      profile.equippedAccessory === item.id ||
      profile.equippedBackdrop === item.id;
    const rankLocked = !meetsRank(profile.consistencyPoints, item.requiredRank);
    return {
      ...item,
      owned,
      quantity: qty,
      equipped,
      rankLocked,
      canAfford: profile.coins >= item.price,
    };
  });

  const achievements: AchievementStatusDTO[] = ACHIEVEMENTS.map((a) => {
    const unlockedAt = achMap.get(a.id);
    return {
      ...a,
      unlocked: unlockedAt != null,
      unlockedAt: unlockedAt ? unlockedAt.toISOString() : null,
    };
  });

  const ledger: LedgerEntryDTO[] = ledgerRows.map((l) => ({
    id: l.id,
    localDate: l.localDate,
    kind: l.kind,
    summary: l.summary,
    xpDelta: l.xpDelta,
    coinsDelta: l.coinsDelta,
    hpDelta: l.hpDelta,
    consistencyDelta: l.consistencyDelta,
    createdAt: l.createdAt.toISOString(),
  }));

  return { mascot, shop, achievements, ledger };
}

export async function updateMascotProfile(
  userId: string,
  patch: {
    name?: unknown;
    species?: unknown;
    onboarded?: unknown;
    soundEnabled?: unknown;
  },
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);
  await ensureMascotProfile(userId, todayD);

  const data: Prisma.MascotProfileUpdateInput = {};
  if (patch.name !== undefined) {
    if (typeof patch.name !== "string") {
      return { ok: false, status: 400, message: "Nome inválido." };
    }
    const trimmed = patch.name.trim();
    if (trimmed.length < 1 || trimmed.length > 24) {
      return { ok: false, status: 400, message: "Nome do mascote deve ter entre 1 e 24 caracteres." };
    }
    data.name = trimmed;
  }
  if (patch.species !== undefined) {
    if (!isMascotSpecies(patch.species)) {
      return { ok: false, status: 400, message: "Espécie inválida." };
    }
    data.species = patch.species;
  }
  if (patch.onboarded !== undefined) {
    if (typeof patch.onboarded !== "boolean") {
      return { ok: false, status: 400, message: "Valor de onboarded inválido." };
    }
    data.onboarded = patch.onboarded;
  }
  if (patch.soundEnabled !== undefined) {
    if (typeof patch.soundEnabled !== "boolean") {
      return { ok: false, status: 400, message: "Valor de som inválido." };
    }
    data.soundEnabled = patch.soundEnabled;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, status: 400, message: "Nada para atualizar." };
  }

  await prisma.mascotProfile.update({ where: { userId }, data });
  return { ok: true };
}

export async function buyShopItem(
  userId: string,
  itemId: string,
): Promise<{ ok: true; unlockedAchievements: GameDeltaDTO["unlockedAchievements"] } | { ok: false; status: number; message: string }> {
  const def = findShopItem(itemId);
  if (!def) return { ok: false, status: 404, message: "Item não encontrado." };
  if (def.defaultOwned || def.price <= 0) {
    return { ok: false, status: 400, message: "Este item já vem desbloqueado." };
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);

  return await prisma.$transaction(async (tx) => {
    let profile = await ensureMascotProfileTx(tx, userId, todayD);

    if (def.requiredRank && !meetsRank(profile.consistencyPoints, def.requiredRank)) {
      return { ok: false, status: 403, message: "Patente insuficiente para desbloquear este item." };
    }
    if (profile.coins < def.price) {
      return { ok: false, status: 400, message: "Moedas insuficientes." };
    }

    const existing = await tx.userItem.findUnique({
      where: { userId_itemId: { userId, itemId } },
    });

    if (def.category === "consumable") {
      const curQty = existing?.quantity ?? 0;
      const maxQty = def.maxQuantity ?? 5;
      if (curQty >= maxQty) {
        return { ok: false, status: 400, message: `Você já atingiu o limite de ${maxQty} unidades.` };
      }
      await tx.userItem.upsert({
        where: { userId_itemId: { userId, itemId } },
        update: { quantity: curQty + 1 },
        create: { userId, itemId, quantity: 1 },
      });
    } else {
      if (existing && existing.quantity >= 1) {
        return { ok: false, status: 400, message: "Você já possui este item." };
      }
      await tx.userItem.create({ data: { userId, itemId, quantity: 1 } });
    }

    const equipPatch: Prisma.MascotProfileUpdateInput = {};
    if (def.category === "hat") equipPatch.equippedHat = def.id;
    if (def.category === "accessory") equipPatch.equippedAccessory = def.id;
    if (def.category === "backdrop") equipPatch.equippedBackdrop = def.id;

    profile = await tx.mascotProfile.update({
      where: { id: profile.id },
      data: {
        coins: { decrement: def.price },
        ...equipPatch,
      },
    });

    await tx.gamificationLedger.create({
      data: {
        userId,
        sourceKey: `BUY:${def.id}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
        localDate: todayD,
        kind: "SHOP_BUY",
        summary: `Comprou: ${def.name}`,
        coinsDelta: -def.price,
      },
    });

    const achRes = await evaluateAchievementsTx(tx, userId, profile, { shopPurchase: true });
    return { ok: true, unlockedAchievements: achRes.unlocked };
  });
}

export async function equipShopItem(
  userId: string,
  slot: ShopCategory,
  itemId: string | null,
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  if (slot !== "hat" && slot !== "accessory" && slot !== "backdrop") {
    return { ok: false, status: 400, message: "Slot de equipamento inválido." };
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);
  const profile = await ensureMascotProfile(userId, todayD);

  if (itemId !== null) {
    const def = findShopItem(itemId);
    if (!def || def.category !== slot) {
      return { ok: false, status: 400, message: "Item incompatível com este slot." };
    }
    if (def.requiredRank && !meetsRank(profile.consistencyPoints, def.requiredRank)) {
      return { ok: false, status: 403, message: "Patente insuficiente para equipar este item." };
    }
    if (!def.defaultOwned) {
      const owned = await prisma.userItem.findUnique({
        where: { userId_itemId: { userId, itemId } },
      });
      if (!owned || owned.quantity < 1) {
        return { ok: false, status: 403, message: "Você precisa comprar este item primeiro." };
      }
    }
  } else if (slot === "backdrop") {
    itemId = "backdrop_morning";
  }

  const data: Prisma.MascotProfileUpdateInput =
    slot === "hat"
      ? { equippedHat: itemId }
      : slot === "accessory"
        ? { equippedAccessory: itemId }
        : { equippedBackdrop: itemId ?? "backdrop_morning" };

  await prisma.mascotProfile.update({ where: { id: profile.id }, data });
  return { ok: true };
}

export async function consumeItem(
  userId: string,
  itemId: string,
): Promise<
  | { ok: true; message: string; unlockedAchievements: GameDeltaDTO["unlockedAchievements"] }
  | { ok: false; status: number; message: string }
> {
  if (itemId !== "item_potion" && itemId !== "item_elixir") {
    return { ok: false, status: 400, message: "Este item é usado automaticamente ou não é consumível." };
  }

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const todayD = dateInTZ(new Date(), user?.timezone ?? DEFAULT_TZ);

  return await prisma.$transaction(async (tx) => {
    let profile = await ensureMascotProfileTx(tx, userId, todayD);
    const owned = await tx.userItem.findUnique({
      where: { userId_itemId: { userId, itemId } },
    });
    if (!owned || owned.quantity < 1) {
      return { ok: false, status: 400, message: "Você não possui unidades deste item." };
    }

    let message = "";
    let hpDelta = 0;
    let phoenix = false;
    const patch: Prisma.MascotProfileUpdateInput = {};

    if (itemId === "item_potion") {
      if (profile.hp >= MAX_HP) {
        return { ok: false, status: 400, message: "O HP do mascote já está cheio!" };
      }
      const nextHp = Math.min(MAX_HP, profile.hp + 30);
      hpDelta = nextHp - profile.hp;
      patch.hp = nextHp;
      if (profile.isSick && nextHp >= 50) {
        patch.isSick = false;
        phoenix = true;
      }
      message = `Poção usada! +${hpDelta} HP recuperados.`;
    } else {
      if (!profile.isSick && profile.stagePenalty === 0 && profile.hp >= MAX_HP) {
        return { ok: false, status: 400, message: "O mascote já está saudável e sem regressões." };
      }
      const nextHp = Math.max(profile.hp, 60);
      hpDelta = nextHp - profile.hp;
      patch.hp = nextHp;
      if (profile.isSick || profile.stagePenalty > 0) phoenix = true;
      patch.isSick = false;
      patch.stagePenalty = Math.max(0, profile.stagePenalty - 1);
      patch.recoveryDays = 0;
      message = "Elixir aplicado! Mascote curado e estágio restaurado.";
    }

    if (owned.quantity <= 1) {
      await tx.userItem.delete({ where: { id: owned.id } });
    } else {
      await tx.userItem.update({ where: { id: owned.id }, data: { quantity: owned.quantity - 1 } });
    }

    profile = await tx.mascotProfile.update({ where: { id: profile.id }, data: patch });

    await tx.gamificationLedger.create({
      data: {
        userId,
        sourceKey: `USE:${itemId}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`,
        localDate: todayD,
        kind: "ITEM_USE",
        summary: message,
        hpDelta,
      },
    });

    const achRes = await evaluateAchievementsTx(tx, userId, profile, { phoenix });
    return { ok: true, message, unlockedAchievements: achRes.unlocked };
  });
}

export function normalizeTaskKind(kind: unknown): TaskKind {
  return isTaskKind(kind) ? kind : "SIMPLE";
}
