import { describe, expect, it } from "vitest";

import {
  baseStageForLevel,
  deriveMood,
  effectiveStage,
  evaluateDaySettlement,
  exerciseReward,
  levelFromXp,
  meetsRank,
  rankFromPoints,
  streakMultiplier,
  taskReward,
  xpForLevel,
} from "./gamification";

describe("domain/gamification — XP, níveis e estágios", () => {
  it("calcula xpForLevel e levelFromXp consistentemente", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(300);

    expect(levelFromXp(0)).toEqual({ level: 1, currentLevelXp: 0, nextLevelXp: 100, progress: 0 });
    expect(levelFromXp(50)).toEqual({ level: 1, currentLevelXp: 50, nextLevelXp: 100, progress: 0.5 });
    expect(levelFromXp(100)).toEqual({ level: 2, currentLevelXp: 0, nextLevelXp: 200, progress: 0 });
    expect(levelFromXp(299).level).toBe(2);
    expect(levelFromXp(300).level).toBe(3);
  });

  it("deriva estágio base e aplica penalidade de regressão limitada a 0..3", () => {
    expect(baseStageForLevel(1)).toBe(0);
    expect(baseStageForLevel(5)).toBe(1);
    expect(baseStageForLevel(12)).toBe(2);
    expect(baseStageForLevel(25)).toBe(3);

    expect(effectiveStage(12, 0)).toBe(2);
    expect(effectiveStage(12, 1)).toBe(1);
    expect(effectiveStage(12, 5)).toBe(0);
  });
});

describe("domain/gamification — Patentes e humor", () => {
  it("mapeia pontos de consistência para patentes e valida meetsRank", () => {
    expect(rankFromPoints(0).id).toBe("BRONZE");
    expect(rankFromPoints(99).id).toBe("BRONZE");
    expect(rankFromPoints(100).id).toBe("SILVER");
    expect(rankFromPoints(250).id).toBe("GOLD");
    expect(rankFromPoints(500).id).toBe("PLATINUM");
    expect(rankFromPoints(900).id).toBe("DIAMOND");

    expect(meetsRank(99, "SILVER")).toBe(false);
    expect(meetsRank(100, "SILVER")).toBe(true);
    expect(meetsRank(10, undefined)).toBe(true);
  });

  it("deriva humor do mascote com prioridade para SICK/TIRED/ECSTATIC", () => {
    expect(deriveMood({ hp: 80, isSick: true, dayConcluded: 3, dayTotal: 3 })).toBe("SICK");
    expect(deriveMood({ hp: 15, isSick: false, dayConcluded: 3, dayTotal: 3 })).toBe("SICK");
    expect(deriveMood({ hp: 35, isSick: false, dayConcluded: 3, dayTotal: 3 })).toBe("TIRED");
    expect(deriveMood({ hp: 80, isSick: false, dayConcluded: 3, dayTotal: 3 })).toBe("ECSTATIC");
    expect(deriveMood({ hp: 80, isSick: false, dayConcluded: 1, dayTotal: 3 })).toBe("HAPPY");
    expect(deriveMood({ hp: 55, isSick: false, dayConcluded: 1, dayTotal: 3 })).toBe("NEUTRAL");
  });
});

describe("domain/gamification — Recompensas por checkbox", () => {
  it("aplica multiplicador de streak apenas nas moedas", () => {
    expect(streakMultiplier(0)).toBe(1.0);
    expect(streakMultiplier(3)).toBe(1.15);
    expect(streakMultiplier(7)).toBe(1.3);
    expect(streakMultiplier(14)).toBe(1.5);
    expect(streakMultiplier(30)).toBe(2.0);

    expect(taskReward("SIMPLE", "DONE", 0)).toEqual({ xp: 15, coins: 10, hp: 3, isPenalty: false });
    expect(taskReward("SIMPLE", "DONE", 30)).toEqual({ xp: 15, coins: 20, hp: 3, isPenalty: false });
    expect(taskReward("WORKOUT", "DONE", 0)).toEqual({ xp: 25, coins: 20, hp: 6, isPenalty: false });
    expect(taskReward("MEDICATION", "DONE", 0)).toEqual({ xp: 15, coins: 10, hp: 4, isPenalty: false });
  });

  it("trata CANCELLED/NONE como neutro e BOMB como penalidade", () => {
    expect(taskReward("SIMPLE", "NONE", 10)).toEqual({ xp: 0, coins: 0, hp: 0, isPenalty: false });
    expect(taskReward("MEAL", "CANCELLED", 10)).toEqual({ xp: 0, coins: 0, hp: 0, isPenalty: false });
    expect(taskReward("MEAL", "BOMB", 10)).toEqual({ xp: 0, coins: -5, hp: -10, isPenalty: true });
    expect(taskReward("MEAL", "HAPPY", 0)).toEqual({ xp: 15, coins: 10, hp: 3, isPenalty: false });
    expect(exerciseReward(0)).toEqual({ xp: 5, coins: 3, hp: 1, isPenalty: false });
    expect(exerciseReward(30)).toEqual({ xp: 5, coins: 6, hp: 1, isPenalty: false });
  });
});

describe("domain/gamification — Fechamento diário (evaluateDaySettlement)", () => {
  const base = {
    localDate: "2026-12-03",
    dueCount: 4,
    concludedCount: 4,
    cancelledCount: 0,
    currentXp: 100,
    currentCoins: 100,
    currentHp: 80,
    currentStreak: 4,
    currentBestStreak: 4,
    currentConsistencyPoints: 120,
    currentStagePenalty: 0,
    currentRecoveryDays: 0,
    currentIsSick: false,
    shieldCount: 0,
  };

  it("mantém neutro em dia de descanso (sem devidas efetivas)", () => {
    const out = evaluateDaySettlement({ ...base, dueCount: 2, concludedCount: 0, cancelledCount: 2 });
    expect(out.outcome).toBe("REST");
    expect(out.newStreak).toBe(4);
    expect(out.xpDelta).toBe(0);
    expect(out.coinsDelta).toBe(0);
    expect(out.hpDelta).toBe(0);
  });

  it("premia Dia Perfeito com XP, moedas com multiplicador, HP e consistência", () => {
    const out = evaluateDaySettlement(base);
    expect(out.outcome).toBe("PERFECT");
    expect(out.newStreak).toBe(5);
    expect(out.newBestStreak).toBe(5);
    expect(out.xpDelta).toBe(40);
    expect(out.coinsDelta).toBe(35); // round(30 * 1.15)
    expect(out.newHp).toBe(95);
    expect(out.newConsistencyPoints).toBe(140);
  });

  it("mantém streak em Dia Bom (>= 75%) com dano leve de HP por tarefa faltante", () => {
    const out = evaluateDaySettlement({ ...base, concludedCount: 3 }); // 3/4 = 75%
    expect(out.outcome).toBe("GOOD");
    expect(out.newStreak).toBe(5);
    expect(out.hpDelta).toBe(-5);
    expect(out.newHp).toBe(75);
    expect(out.newConsistencyPoints).toBe(130);
  });

  it("consome Escudo de Sequência em dia ruim quando disponível", () => {
    const out = evaluateDaySettlement({ ...base, concludedCount: 1, shieldCount: 1 });
    expect(out.outcome).toBe("SHIELDED");
    expect(out.shieldUsed).toBe(true);
    expect(out.newStreak).toBe(4);
    expect(out.hpDelta).toBe(-15); // 3 missed * 5
    expect(out.coinsDelta).toBe(0);
    expect(out.newConsistencyPoints).toBe(110);
  });

  it("pune Dia Relaxado (< 75% sem escudo) zerando streak e cobrando taxa de moedas", () => {
    const out = evaluateDaySettlement({ ...base, concludedCount: 1, currentCoins: 200 });
    expect(out.outcome).toBe("MISSED");
    expect(out.newStreak).toBe(0);
    expect(out.hpDelta).toBe(-30);
    expect(out.newHp).toBe(50);
    expect(out.coinsDelta).toBe(-20); // 10% de 200
    expect(out.newCoins).toBe(180);
    expect(out.newConsistencyPoints).toBe(95);
    expect(out.prevRank).toBe("SILVER");
    expect(out.newRank).toBe("BRONZE");
  });

  it("causa colapso, deixa doente e regride estágio quando HP chega a 0", () => {
    const out = evaluateDaySettlement({
      ...base,
      currentXp: xpForLevel(12), // estágio 2 (Adulto)
      currentHp: 20,
      concludedCount: 0,
    });
    expect(out.outcome).toBe("MISSED");
    expect(out.collapsed).toBe(true);
    expect(out.newIsSick).toBe(true);
    expect(out.newHp).toBe(25);
    expect(out.regressedStage).toBe(true);
    expect(out.newStagePenalty).toBe(1);
    expect(effectiveStage(12, out.newStagePenalty)).toBe(1);
  });

  it("cura doença e restaura estágio regredido após 2 dias bons seguidos", () => {
    const d1 = evaluateDaySettlement({
      ...base,
      currentXp: xpForLevel(12),
      currentHp: 25,
      currentIsSick: true,
      currentStagePenalty: 1,
      currentRecoveryDays: 0,
    });
    expect(d1.newIsSick).toBe(true);
    expect(d1.newRecoveryDays).toBe(1);
    expect(d1.recoveredStage).toBe(false);

    const d2 = evaluateDaySettlement({
      ...base,
      currentXp: xpForLevel(12),
      currentHp: d1.newHp,
      currentIsSick: d1.newIsSick,
      currentStagePenalty: d1.newStagePenalty,
      currentRecoveryDays: d1.newRecoveryDays,
    });
    expect(d2.newIsSick).toBe(false);
    expect(d2.curedSickness).toBe(true);
    expect(d2.newStagePenalty).toBe(0);
    expect(d2.recoveredStage).toBe(true);
    expect(d2.newRecoveryDays).toBe(0);
  });
});
