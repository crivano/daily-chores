/**
 * Domínio puro de gamificação e mascote (Tamagotchi) — isomórfico (sem Prisma).
 *
 * Centraliza todas as regras de:
 * - Espécies, níveis/XP, estágios de evolução (com regressão por colapso) e humor;
 * - Patentes ativas (Bronze → Diamante) baseadas em Pontos de Consistência;
 * - Recompensas por checkbox (SIMPLE, MEDICATION, MEAL, WORKOUT + exercício);
 * - Fechamento diário (Dia Perfeito, Dia Bom, Escudo, Relaxo, Colapso, Recuperação);
 * - Catálogo da loja (chapéus, acessórios, cenários e consumíveis) e conquistas.
 */

import { isConclusive, type TaskState } from "./states";
import type { TaskKind } from "./taskKind";

export const MAX_HP = 100;
export const RECOVERY_DAYS_NEEDED = 2;

// ---------- Espécies do Mascote ----------

export const MASCOT_SPECIES = ["cat", "fox", "dragon", "robot"] as const;
export type MascotSpecies = (typeof MASCOT_SPECIES)[number];

export interface SpeciesMeta {
  id: MascotSpecies;
  label: string;
  defaultName: string;
  tagline: string;
  accentColor: string;
}

export const SPECIES_CATALOG: Record<MascotSpecies, SpeciesMeta> = {
  cat: {
    id: "cat",
    label: "Gatinho",
    defaultName: "Mochi",
    tagline: "Curioso, ágil e adora dias organizados.",
    accentColor: "#f59e0b",
  },
  fox: {
    id: "fox",
    label: "Raposinha",
    defaultName: "Koda",
    tagline: "Esperta e incansável em manter a sequência.",
    accentColor: "#f97316",
  },
  dragon: {
    id: "dragon",
    label: "Dragãozinho",
    defaultName: "Pingo",
    tagline: "Fica mais forte a cada treino e desafio.",
    accentColor: "#10b981",
  },
  robot: {
    id: "robot",
    label: "Robozinho",
    defaultName: "Bip",
    tagline: "Movido a checkboxes e precisão diária.",
    accentColor: "#0ea5e9",
  },
};

export function isMascotSpecies(value: unknown): value is MascotSpecies {
  return typeof value === "string" && (MASCOT_SPECIES as readonly string[]).includes(value);
}

export function speciesOf(value: unknown): MascotSpecies {
  return isMascotSpecies(value) ? value : "cat";
}

// ---------- Níveis, XP e Estágios de Evolução ----------

export const STAGE_LABELS = ["Filhote", "Jovem", "Adulto", "Lendário"] as const;
export type MascotStage = 0 | 1 | 2 | 3;

/** XP total acumulado necessário para atingir `level` (level >= 1). */
export function xpForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return 50 * (lv - 1) * lv;
}

export interface LevelInfo {
  level: number;
  /** XP já ganho dentro do nível atual. */
  currentLevelXp: number;
  /** XP necessário para avançar do nível atual para o próximo. */
  nextLevelXp: number;
  /** Progresso 0..1 dentro do nível atual. */
  progress: number;
}

export function levelFromXp(xp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(xp));
  let level = 1;
  while (xpForLevel(level + 1) <= safeXp) {
    level += 1;
  }
  const floorXp = xpForLevel(level);
  const ceilXp = xpForLevel(level + 1);
  const span = Math.max(1, ceilXp - floorXp);
  const currentLevelXp = safeXp - floorXp;
  return {
    level,
    currentLevelXp,
    nextLevelXp: span,
    progress: Math.min(1, Math.max(0, currentLevelXp / span)),
  };
}

/** Estágio base desbloqueado pelo nível (antes de penalidades de colapso). */
export function baseStageForLevel(level: number): MascotStage {
  if (level >= 25) return 3;
  if (level >= 12) return 2;
  if (level >= 5) return 1;
  return 0;
}

/** Estágio efetivo considerando regressões acumuladas (`stagePenalty`). */
export function effectiveStage(level: number, stagePenalty: number): MascotStage {
  const base = baseStageForLevel(level);
  const penalty = Math.max(0, Math.floor(stagePenalty));
  return Math.max(0, Math.min(3, base - penalty)) as MascotStage;
}

// ---------- Patentes (Ranks ativos que sobem e caem) ----------

export type RankId = "BRONZE" | "SILVER" | "GOLD" | "PLATINUM" | "DIAMOND";

export interface RankMeta {
  id: RankId;
  label: string;
  minPoints: number;
  emoji: string;
  colorClass: string;
}

export const RANKS: readonly RankMeta[] = [
  { id: "BRONZE", label: "Bronze", minPoints: 0, emoji: "🥉", colorClass: "text-amber-700 dark:text-amber-400" },
  { id: "SILVER", label: "Prata", minPoints: 100, emoji: "🥈", colorClass: "text-slate-600 dark:text-slate-300" },
  { id: "GOLD", label: "Ouro", minPoints: 250, emoji: "🥇", colorClass: "text-yellow-600 dark:text-yellow-400" },
  { id: "PLATINUM", label: "Platina", minPoints: 500, emoji: "💠", colorClass: "text-cyan-600 dark:text-cyan-400" },
  { id: "DIAMOND", label: "Diamante", minPoints: 900, emoji: "💎", colorClass: "text-indigo-600 dark:text-indigo-300" },
] as const;

export function rankFromPoints(points: number): RankMeta {
  const safe = Math.max(0, points);
  let best = RANKS[0];
  for (const r of RANKS) {
    if (safe >= r.minPoints) best = r;
  }
  return best;
}

export function nextRankAfter(rankId: RankId): RankMeta | null {
  const idx = RANKS.findIndex((r) => r.id === rankId);
  return idx >= 0 && idx < RANKS.length - 1 ? RANKS[idx + 1] : null;
}

export function meetsRank(points: number, requiredRank?: RankId): boolean {
  if (!requiredRank) return true;
  const target = RANKS.find((r) => r.id === requiredRank);
  if (!target) return true;
  return Math.max(0, points) >= target.minPoints;
}

export function rankMeta(rankId: RankId): RankMeta {
  return RANKS.find((r) => r.id === rankId) ?? RANKS[0];
}

// ---------- Humor do Mascote ----------

export type MascotMood = "ECSTATIC" | "HAPPY" | "NEUTRAL" | "TIRED" | "SICK" | "SHOCKED";

export function deriveMood(args: {
  hp: number;
  isSick: boolean;
  dayConcluded: number;
  dayTotal: number;
}): MascotMood {
  if (args.isSick || args.hp < 20) return "SICK";
  if (args.hp < 40) return "TIRED";
  if (args.dayTotal > 0 && args.dayConcluded >= args.dayTotal && args.hp >= 60) return "ECSTATIC";
  if (args.hp >= 70) return "HAPPY";
  return "NEUTRAL";
}

// ---------- Multiplicador de Streak e Recompensas por Checkbox ----------

export function streakMultiplier(streak: number): number {
  const s = Math.max(0, Math.floor(streak));
  if (s >= 30) return 2.0;
  if (s >= 14) return 1.5;
  if (s >= 7) return 1.3;
  if (s >= 3) return 1.15;
  return 1.0;
}

export interface RewardValues {
  xp: number;
  coins: number;
  hp: number;
  /** True quando o estado representa dano/punição (ex.: BOMB). */
  isPenalty: boolean;
}

const ZERO_REWARD: RewardValues = { xp: 0, coins: 0, hp: 0, isPenalty: false };

/**
 * Recompensa (ou penalidade) de marcar uma tarefa num estado.
 * - `CANCELLED` e `NONE` são neutros (0).
 * - `BOMB` 💣 (ex.: estourou a dieta) dá dano no mascote e tira 5 moedas.
 * - `WORKOUT` dá bônus de conclusão da série (+25 XP / +20*m coins / +6 HP).
 * - `MEDICATION` dá +15 XP / +10*m coins / +4 HP.
 * - `SIMPLE` e `MEAL` (estados conclusivos fora BOMB) dão +15 XP / +10*m coins / +3 HP.
 */
export function taskReward(kind: TaskKind, status: TaskState, streak: number): RewardValues {
  if (status === "NONE" || status === "CANCELLED") return ZERO_REWARD;
  if (status === "BOMB") {
    return { xp: 0, coins: -5, hp: -10, isPenalty: true };
  }
  if (!isConclusive(status)) return ZERO_REWARD;

  const mult = streakMultiplier(streak);
  switch (kind) {
    case "WORKOUT":
      return { xp: 25, coins: Math.round(20 * mult), hp: 6, isPenalty: false };
    case "MEDICATION":
      return { xp: 15, coins: Math.round(10 * mult), hp: 4, isPenalty: false };
    case "MEAL":
    case "SIMPLE":
    default:
      return { xp: 15, coins: Math.round(10 * mult), hp: 3, isPenalty: false };
  }
}

/** Micro-recompensa ao marcar um exercício individual de uma série WORKOUT. */
export function exerciseReward(streak: number): RewardValues {
  const mult = streakMultiplier(streak);
  return {
    xp: 5,
    coins: Math.max(3, Math.round(3 * mult)),
    hp: 1,
    isPenalty: false,
  };
}

// ---------- Fechamento Diário (Avaliação de Consistência & Perdas) ----------

export type DayOutcome = "REST" | "PERFECT" | "GOOD" | "SHIELDED" | "MISSED";

export interface DaySettlementInput {
  localDate: string;
  dueCount: number;
  concludedCount: number;
  cancelledCount: number;
  currentXp: number;
  currentCoins: number;
  currentHp: number;
  currentStreak: number;
  currentBestStreak: number;
  currentConsistencyPoints: number;
  currentStagePenalty: number;
  currentRecoveryDays: number;
  currentIsSick: boolean;
  shieldCount: number;
}

export interface DaySettlementOutput {
  localDate: string;
  outcome: DayOutcome;
  dueCount: number;
  effectiveDue: number;
  concludedCount: number;
  missedCount: number;
  xpDelta: number;
  coinsDelta: number;
  hpDelta: number;
  consistencyDelta: number;
  newXp: number;
  newCoins: number;
  newHp: number;
  newStreak: number;
  newBestStreak: number;
  newConsistencyPoints: number;
  newStagePenalty: number;
  newRecoveryDays: number;
  newIsSick: boolean;
  shieldUsed: boolean;
  collapsed: boolean;
  regressedStage: boolean;
  recoveredStage: boolean;
  curedSickness: boolean;
  prevRank: RankId;
  newRank: RankId;
  summary: string;
}

/**
 * Avalia um dia fechado (ontem ou anterior) de forma determinística.
 *
 * Regras:
 * - `effectiveDue = dueCount - cancelledCount`. Se `<= 0` → `REST` (neutro).
 * - `missedCount === 0 && concludedCount > 0` → `PERFECT` (+streak, bônus XP/moedas/HP, +20 consistência).
 * - `concludedCount / effectiveDue >= 0.75` → `GOOD` (+streak, dano leve -5 HP por falta até -15, +10 consistência).
 * - `< 0.75`:
 *   - Com streak > 0 e escudo disponível → `SHIELDED` (consome 1 escudo, mantém streak, metade do dano de HP, -10 consistência).
 *   - Sem escudo → `MISSED` (zera streak, -10 HP por tarefa até -40, taxa de 10% das moedas mín 10 / máx 60, -25 consistência).
 * - Colapso (HP <= 0): mascote fica `isSick`, renasce com 25 HP e se estágio efetivo > 0 regride 1 estágio (`stagePenalty += 1`).
 * - Recuperação: 2 dias bons seguidos (`PERFECT` ou `GOOD`) curam `isSick` e restauram 1 nível de `stagePenalty`.
 */
export function evaluateDaySettlement(input: DaySettlementInput): DaySettlementOutput {
  const prevRank = rankFromPoints(input.currentConsistencyPoints).id;
  const effectiveDue = Math.max(0, input.dueCount - input.cancelledCount);
  const concluded = Math.max(0, Math.min(effectiveDue, input.concludedCount));
  const missedCount = Math.max(0, effectiveDue - concluded);

  let outcome: DayOutcome = "REST";
  let xpDelta = 0;
  let coinsDelta = 0;
  let hpDelta = 0;
  let consistencyDelta = 0;
  let newStreak = input.currentStreak;
  let newRecoveryDays = input.currentRecoveryDays;
  let newIsSick = input.currentIsSick;
  let newStagePenalty = input.currentStagePenalty;
  let shieldUsed = false;
  let collapsed = false;
  let regressedStage = false;
  let recoveredStage = false;
  let curedSickness = false;

  if (effectiveDue === 0) {
    outcome = "REST";
  } else {
    const ratio = concluded / effectiveDue;
    if (missedCount === 0 && concluded > 0) {
      outcome = "PERFECT";
      newStreak = input.currentStreak + 1;
      const mult = streakMultiplier(newStreak);
      xpDelta = 40;
      coinsDelta = Math.round(30 * mult);
      hpDelta = 15;
      consistencyDelta = 20;
    } else if (ratio >= 0.75) {
      outcome = "GOOD";
      newStreak = input.currentStreak + 1;
      hpDelta = -Math.min(15, missedCount * 5);
      consistencyDelta = 10;
    } else if (input.currentStreak > 0 && input.shieldCount > 0) {
      outcome = "SHIELDED";
      shieldUsed = true;
      hpDelta = -Math.min(20, Math.max(5, missedCount * 5));
      consistencyDelta = -10;
      newRecoveryDays = 0;
    } else {
      outcome = "MISSED";
      newStreak = 0;
      hpDelta = -Math.min(40, Math.max(10, missedCount * 10));
      if (input.currentCoins > 0) {
        const rawTax = Math.max(10, Math.round(input.currentCoins * 0.1));
        coinsDelta = -Math.min(60, input.currentCoins, rawTax);
      }
      consistencyDelta = -25;
      newRecoveryDays = 0;
    }
  }

  const newXp = Math.max(0, input.currentXp + xpDelta);
  const newCoins = Math.max(0, input.currentCoins + coinsDelta);
  const newConsistencyPoints = Math.max(0, input.currentConsistencyPoints + consistencyDelta);
  const newBestStreak = Math.max(input.currentBestStreak, newStreak);

  let newHp = Math.min(MAX_HP, input.currentHp + hpDelta);
  if (newHp <= 0) {
    collapsed = true;
    const prevLevel = levelFromXp(input.currentXp).level;
    const curStage = effectiveStage(prevLevel, input.currentStagePenalty);
    if (curStage > 0) {
      newStagePenalty += 1;
      regressedStage = true;
    }
    newIsSick = true;
    newRecoveryDays = 0;
    newHp = 25;
    hpDelta = newHp - input.currentHp;
  } else if (outcome === "PERFECT" || outcome === "GOOD") {
    if (newIsSick || newStagePenalty > 0) {
      newRecoveryDays += 1;
      if (newRecoveryDays >= RECOVERY_DAYS_NEEDED) {
        if (newIsSick) {
          newIsSick = false;
          curedSickness = true;
        }
        if (newStagePenalty > 0) {
          newStagePenalty -= 1;
          recoveredStage = true;
        }
        newRecoveryDays = 0;
      }
    } else {
      newRecoveryDays = 0;
    }
  }

  const newRank = rankFromPoints(newConsistencyPoints).id;

  let summary = "Dia de descanso — rotina preservada.";
  if (outcome === "PERFECT") {
    summary = `Dia perfeito (${concluded}/${effectiveDue})! Bônus de +${xpDelta} XP e +${coinsDelta} moedas.`;
  } else if (outcome === "GOOD") {
    summary = `Dia bom (${concluded}/${effectiveDue}) — sequência mantida.`;
  } else if (outcome === "SHIELDED") {
    summary = `Escudo de Sequência ativado (${concluded}/${effectiveDue}) — sequência salva!`;
  } else if (outcome === "MISSED") {
    summary = collapsed
      ? `Dia relaxado (${concluded}/${effectiveDue}) causou colapso do mascote!`
      : `Dia relaxado (${concluded}/${effectiveDue}) — sequência zerada e perda de recursos.`;
  }

  return {
    localDate: input.localDate,
    outcome,
    dueCount: input.dueCount,
    effectiveDue,
    concludedCount: concluded,
    missedCount,
    xpDelta,
    coinsDelta,
    hpDelta,
    consistencyDelta,
    newXp,
    newCoins,
    newHp,
    newStreak,
    newBestStreak,
    newConsistencyPoints,
    newStagePenalty,
    newRecoveryDays,
    newIsSick,
    shieldUsed,
    collapsed,
    regressedStage,
    recoveredStage,
    curedSickness,
    prevRank,
    newRank,
    summary,
  };
}

// ---------- Catálogo da Loja ----------

export type ShopCategory = "hat" | "accessory" | "backdrop" | "consumable";

export interface ShopItemDef {
  id: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  emoji: string;
  requiredRank?: RankId;
  maxQuantity?: number;
  defaultOwned?: boolean;
}

export const SHOP_ITEMS: readonly ShopItemDef[] = [
  // Chapéus
  {
    id: "hat_cap",
    category: "hat",
    name: "Boné Urbano",
    description: "Estilo casual para encarar as rotinas do dia.",
    price: 40,
    emoji: "🧢",
  },
  {
    id: "hat_headband",
    category: "hat",
    name: "Faixa Fitness",
    description: "Foco total nos treinos e séries pesadas.",
    price: 50,
    emoji: "🥋",
  },
  {
    id: "hat_flower",
    category: "hat",
    name: "Tiara Floral",
    description: "Leveza e equilíbrio para dias tranquilos.",
    price: 60,
    emoji: "🌸",
  },
  {
    id: "hat_headphones",
    category: "hat",
    name: "Fone Neon",
    description: "Ritmo constante para não falhar nenhuma tarefa.",
    price: 90,
    emoji: "🎧",
  },
  {
    id: "hat_wizard",
    category: "hat",
    name: "Chapéu de Mago",
    description: "Exige patente Prata ativa para equipar.",
    price: 140,
    emoji: "🧙",
    requiredRank: "SILVER",
  },
  {
    id: "hat_crown",
    category: "hat",
    name: "Coroa Real",
    description: "Exige patente Ouro ativa para equipar.",
    price: 250,
    emoji: "👑",
    requiredRank: "GOLD",
  },

  // Acessórios
  {
    id: "acc_nerd",
    category: "accessory",
    name: "Óculos Clássicos",
    description: "Visual inteligente para planejar a semana.",
    price: 45,
    emoji: "🤓",
  },
  {
    id: "acc_bowtie",
    category: "accessory",
    name: "Gravata Borboleta",
    description: "Elegância até nos dias mais corridos.",
    price: 55,
    emoji: "🎀",
  },
  {
    id: "acc_shades",
    category: "accessory",
    name: "Óculos Escuros",
    description: "Atitude de quem fecha o dia em 100%.",
    price: 80,
    emoji: "🕶️",
  },
  {
    id: "acc_cape",
    category: "accessory",
    name: "Capa de Herói",
    description: "Exige patente Ouro ativa para equipar.",
    price: 180,
    emoji: "🦸",
    requiredRank: "GOLD",
  },

  // Cenários
  {
    id: "backdrop_morning",
    category: "backdrop",
    name: "Manhã Clara",
    description: "Cenário inicial ensolarado e acolhedor.",
    price: 0,
    emoji: "🌤️",
    defaultOwned: true,
  },
  {
    id: "backdrop_garden",
    category: "backdrop",
    name: "Jardim Zen",
    description: "Bambus e brisa suave para manter o foco.",
    price: 60,
    emoji: "🎋",
  },
  {
    id: "backdrop_beach",
    category: "backdrop",
    name: "Praia Tropical",
    description: "Areia dourada, mar azul e sol radiante.",
    price: 90,
    emoji: "🏖️",
  },
  {
    id: "backdrop_gym",
    category: "backdrop",
    name: "Academia Neon",
    description: "Luzes vibrantes para bater recordes.",
    price: 110,
    emoji: "🏋️",
  },
  {
    id: "backdrop_night",
    category: "backdrop",
    name: "Noite Estrelada",
    description: "Exige patente Prata ativa para equipar.",
    price: 120,
    emoji: "🌙",
    requiredRank: "SILVER",
  },
  {
    id: "backdrop_space",
    category: "backdrop",
    name: "Espaço Sideral",
    description: "Exige patente Platina ativa para equipar.",
    price: 220,
    emoji: "🚀",
    requiredRank: "PLATINUM",
  },

  // Consumíveis
  {
    id: "item_potion",
    category: "consumable",
    name: "Poção de Cura",
    description: "Recupera +30 HP imediatamente (e alivia cansaço).",
    price: 45,
    emoji: "🧪",
    maxQuantity: 5,
  },
  {
    id: "item_shield",
    category: "consumable",
    name: "Escudo de Sequência",
    description: "Protege seu streak automaticamente em 1 dia ruim.",
    price: 80,
    emoji: "🛡️",
    maxQuantity: 2,
  },
  {
    id: "item_elixir",
    category: "consumable",
    name: "Elixir de Recuperação",
    description: "Cura doença e restaura 1 estágio regredido do mascote.",
    price: 120,
    emoji: "✨",
    maxQuantity: 2,
  },
] as const;

export function findShopItem(itemId: string): ShopItemDef | undefined {
  return SHOP_ITEMS.find((i) => i.id === itemId);
}

// ---------- Conquistas Permanentes ----------

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  emoji: string;
  rewardCoins: number;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: "first_check", title: "Primeiro Passo", description: "Concluiu sua primeira tarefa.", emoji: "✅", rewardCoins: 15 },
  { id: "checks_25", title: "Embalado", description: "Alcançou 25 tarefas concluídas.", emoji: "⚡", rewardCoins: 25 },
  { id: "checks_100", title: "Centurião", description: "Alcançou 100 tarefas concluídas.", emoji: "💯", rewardCoins: 50 },
  { id: "checks_500", title: "Lenda dos Checkboxes", description: "Alcançou 500 tarefas concluídas.", emoji: "🏆", rewardCoins: 100 },
  { id: "first_workout", title: "Primeiro Treino", description: "Fechou sua primeira série de exercícios.", emoji: "💪", rewardCoins: 20 },
  { id: "workouts_10", title: "Atleta Firme", description: "Concluiu 10 treinos completos.", emoji: "🏋️", rewardCoins: 45 },
  { id: "meals_15", title: "Prato Limpo", description: "Registrou 15 refeições sem bomba.", emoji: "🥗", rewardCoins: 35 },
  { id: "meds_15", title: "Cuidado em Dia", description: "Tomou 15 doses de remédios no ritmo.", emoji: "💊", rewardCoins: 35 },
  { id: "streak_3", title: "Ritmo Inicial", description: "Manteve 3 dias seguidos de sequência.", emoji: "🔥", rewardCoins: 20 },
  { id: "streak_7", title: "Semana Invicta", description: "Manteve 7 dias seguidos de sequência.", emoji: "🌟", rewardCoins: 40 },
  { id: "streak_30", title: "Mês Imparável", description: "Manteve 30 dias seguidos de sequência.", emoji: "🌋", rewardCoins: 100 },
  { id: "perfect_1", title: "Dia Perfeito", description: "Fechou 100% de um dia no fechamento.", emoji: "🎯", rewardCoins: 25 },
  { id: "perfect_7", title: "Colecionador de Perfeitos", description: "Acumulou 7 Dias Perfeitos.", emoji: "🌈", rewardCoins: 60 },
  { id: "rank_silver", title: "Patente Prata", description: "Alcançou a patente Prata.", emoji: "🥈", rewardCoins: 25 },
  { id: "rank_gold", title: "Patente Ouro", description: "Alcançou a patente Ouro.", emoji: "🥇", rewardCoins: 45 },
  { id: "rank_diamond", title: "Patente Diamante", description: "Alcançou a patente Diamante.", emoji: "💎", rewardCoins: 90 },
  { id: "shop_first", title: "Primeiro Mimo", description: "Comprou o primeiro item para o mascote.", emoji: "🛍️", rewardCoins: 20 },
  { id: "phoenix", title: "Fênix", description: "Recuperou o mascote após um colapso.", emoji: "🐦‍🔥", rewardCoins: 50 },
] as const;

export function findAchievement(id: string): AchievementDef | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id);
}

// ---------- DTOs compartilhados entre Server e Client ----------

export interface MascotSummaryDTO {
  species: MascotSpecies;
  name: string;
  onboarded: boolean;
  xp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  levelProgress: number;
  baseStage: MascotStage;
  stage: MascotStage;
  stageLabel: string;
  stagePenalty: number;
  recoveryDays: number;
  recoveryNeeded: number;
  isSick: boolean;
  hp: number;
  maxHp: number;
  coins: number;
  streak: number;
  bestStreak: number;
  multiplier: number;
  consistencyPoints: number;
  rank: RankId;
  rankLabel: string;
  rankEmoji: string;
  nextRank: { id: RankId; label: string; minPoints: number } | null;
  mood: MascotMood;
  shieldCount: number;
  equippedHat: string | null;
  equippedAccessory: string | null;
  equippedBackdrop: string;
  /** Itens efetivos no palco (itens trancados por queda de patente são ocultados). */
  effectiveHat: string | null;
  effectiveAccessory: string | null;
  effectiveBackdrop: string;
  lockedEquipped: string[];
  soundEnabled: boolean;
}

export interface GameDeltaDTO {
  taskId?: string;
  exerciseId?: string;
  xpDelta: number;
  coinsDelta: number;
  hpDelta: number;
  leveledUp: boolean;
  newLevel: number;
  isPenalty: boolean;
  unlockedAchievements: Array<{ id: string; title: string; emoji: string; rewardCoins: number }>;
  bubbleText: string | null;
}

export interface SettlementReportDTO {
  localDate: string;
  outcome: DayOutcome;
  dueCount: number;
  effectiveDue: number;
  concludedCount: number;
  missedCount: number;
  xpDelta: number;
  coinsDelta: number;
  hpDelta: number;
  consistencyDelta: number;
  shieldUsed: boolean;
  collapsed: boolean;
  regressedStage: boolean;
  recoveredStage: boolean;
  curedSickness: boolean;
  prevRank: RankId;
  newRank: RankId;
  summary: string;
}

export interface ShopItemStatusDTO extends ShopItemDef {
  owned: boolean;
  quantity: number;
  equipped: boolean;
  rankLocked: boolean;
  canAfford: boolean;
}

export interface AchievementStatusDTO extends AchievementDef {
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface LedgerEntryDTO {
  id: string;
  localDate: string;
  kind: string;
  summary: string;
  xpDelta: number;
  coinsDelta: number;
  hpDelta: number;
  consistencyDelta: number;
  createdAt: string;
}

export interface MascotHubDTO {
  mascot: MascotSummaryDTO;
  shop: ShopItemStatusDTO[];
  achievements: AchievementStatusDTO[];
  ledger: LedgerEntryDTO[];
}
