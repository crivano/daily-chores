/**
 * Domínio de acesso compartilhado (isomórfico — client + server, sem Prisma).
 *
 * Modela escopos de acompanhamento entre um dono de dados (paciente/aluno) e
 * um convidado/profissional (nutricionista, personal trainer — e, no futuro,
 * vínculos familiares como lista de compras).
 */
import type { TaskKind } from "./taskKind";

/** Escopos de acesso compartilhado suportados atualmente (ordem canônica). */
export const ACCESS_SCOPES = ["MEAL", "WORKOUT"] as const;
export type AccessScope = (typeof ACCESS_SCOPES)[number];

export interface AccessScopeMeta {
  label: string;
  roleLabel: string;
  description: string;
}

export const ACCESS_SCOPE_META: Record<AccessScope, AccessScopeMeta> = {
  MEAL: {
    label: "Refeições",
    roleLabel: "Nutricionista",
    description: "Ver e editar refeições, cardápios e estatísticas de alimentação",
  },
  WORKOUT: {
    label: "Treinos",
    roleLabel: "Personal trainer",
    description: "Ver e editar séries de exercícios, registros e histórico de treino",
  },
};

export function isAccessScope(v: unknown): v is AccessScope {
  return typeof v === "string" && (ACCESS_SCOPES as readonly string[]).includes(v);
}

/**
 * Normaliza uma lista qualquer para a ordem canônica, sem duplicatas,
 * descartando valores desconhecidos.
 */
export function normalizeAccessScopes(raw: unknown): AccessScope[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (isAccessScope(item)) seen.add(item);
  }
  return ACCESS_SCOPES.filter((s) => seen.has(s));
}

export type ScopesValidation =
  | { ok: true; data: AccessScope[] }
  | { ok: false; message: string };

/** Valida escopos para criação/edição de vínculo ou convite (exige ≥ 1 válido). */
export function validateAccessScopes(raw: unknown): ScopesValidation {
  if (!Array.isArray(raw)) {
    return { ok: false, message: "Informe os escopos de acesso (MEAL e/ou WORKOUT)." };
  }
  for (const item of raw) {
    if (!isAccessScope(item)) {
      return { ok: false, message: "Escopo de acesso inválido (use MEAL ou WORKOUT)." };
    }
  }
  const normalized = normalizeAccessScopes(raw);
  if (normalized.length === 0) {
    return { ok: false, message: "Selecione pelo menos um escopo de acesso." };
  }
  return { ok: true, data: normalized };
}

/** União canônica de dois conjuntos de escopos. */
export function mergeAccessScopes(a: readonly string[], b: readonly string[]): AccessScope[] {
  return normalizeAccessScopes([...a, ...b]);
}

/** Converte escopos de acesso nos `TaskKind` visíveis/editáveis. */
export function scopesToTaskKinds(scopes: readonly string[]): TaskKind[] {
  return normalizeAccessScopes(scopes);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Normaliza (trim + lowercase) e valida um e-mail; devolve null se inválido. */
export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

/** Rótulo legível em pt-BR para um conjunto de escopos (ex.: "Refeições e Treinos"). */
export function formatScopesLabel(scopes: readonly string[]): string {
  const list = normalizeAccessScopes(scopes).map((s) => ACCESS_SCOPE_META[s].label);
  if (list.length === 0) return "";
  if (list.length === 1) return list[0];
  return `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`;
}
