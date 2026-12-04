/**
 * Serviço de acesso compartilhado e convites (server-only — usa Prisma).
 * Compartilhado pelas rotas REST (/api/access, /api/invites, /api/people),
 * páginas server-side (/settings, /people, /invite/[code]) e servidor MCP.
 */
import crypto from "node:crypto";

import {
  ACCESS_SCOPES,
  isAccessScope,
  mergeAccessScopes,
  normalizeAccessScopes,
  normalizeEmail,
  scopesToTaskKinds,
  validateAccessScopes,
  type AccessScope,
} from "./domain/access";
import type { TaskKind } from "./domain/taskKind";
import { appUrl } from "./env";
import { prisma } from "./prisma";

export type AccessServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

export interface OutgoingAccessDTO {
  id: string;
  granteeEmail: string;
  granteeUserId: string | null;
  granteeName: string | null;
  scopes: AccessScope[];
  createdAt: string;
}

export interface AccessInviteDTO {
  id: string;
  code: string;
  url: string;
  createdAt: string;
}

export interface PublicInviteInfo {
  code: string;
  creatorId: string;
  creatorName: string | null;
  creatorEmail: string;
  scopes: AccessScope[];
}

export interface PersonAccess {
  accessId: string;
  personId: string;
  owner: {
    id: string;
    name: string | null;
    email: string;
    timezone: string | null;
  };
  scopes: AccessScope[];
  allowedKinds: TaskKind[];
}

function inviteUrl(code: string): string {
  return `${appUrl()}/invite/${code}`;
}

/** true se o usuário atua como profissional OU tem ≥ 1 pessoa compartilhada com ele. */
export async function canAccessPeople(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, professionalScopes: true },
  });
  if (!user) return false;
  if (normalizeAccessScopes(user.professionalScopes).length > 0) return true;
  const email = user.email.toLowerCase();
  const shared = await prisma.sharedAccess.findFirst({
    where: { OR: [{ granteeUserId: userId }, { granteeEmail: email }] },
    select: { id: true },
  });
  return shared != null;
}

/** Lista quem tem acesso aos dados do usuário autenticado (visão do dono). */
export async function listOutgoingAccess(ownerId: string): Promise<OutgoingAccessDTO[]> {
  const rows = await prisma.sharedAccess.findMany({
    where: { ownerId },
    include: { grantee: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({
    id: r.id,
    granteeEmail: r.granteeEmail,
    granteeUserId: r.granteeUserId,
    granteeName: r.grantee?.name ?? null,
    scopes: normalizeAccessScopes(r.scopes),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function createOutgoingAccess(
  ownerId: string,
  input: { email?: unknown; scopes?: unknown },
): Promise<AccessServiceResult<OutgoingAccessDTO>> {
  const email = normalizeEmail(input.email);
  if (!email) return { ok: false, status: 400, message: "Informe um e-mail válido." };

  const scopesCheck = validateAccessScopes(input.scopes);
  if (!scopesCheck.ok) return { ok: false, status: 400, message: scopesCheck.message };

  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { email: true } });
  if (!owner) return { ok: false, status: 404, message: "Usuário não encontrado." };
  if (email === owner.email.toLowerCase()) {
    return { ok: false, status: 400, message: "Você não pode compartilhar acesso com o seu próprio e-mail." };
  }

  const existing = await prisma.sharedAccess.findUnique({
    where: { ownerId_granteeEmail: { ownerId, granteeEmail: email } },
  });
  if (existing) {
    return { ok: false, status: 409, message: "Este e-mail já está vinculado. Edite o acesso existente." };
  }

  const grantee = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true },
  });

  const created = await prisma.sharedAccess.create({
    data: {
      ownerId,
      granteeEmail: email,
      granteeUserId: grantee?.id ?? null,
      scopes: scopesCheck.data,
    },
  });

  return {
    ok: true,
    data: {
      id: created.id,
      granteeEmail: created.granteeEmail,
      granteeUserId: created.granteeUserId,
      granteeName: grantee?.name ?? null,
      scopes: scopesCheck.data,
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function updateOutgoingAccess(
  ownerId: string,
  accessId: string,
  input: { email?: unknown; scopes?: unknown },
): Promise<AccessServiceResult<OutgoingAccessDTO>> {
  const access = await prisma.sharedAccess.findUnique({
    where: { id: accessId },
    include: { grantee: { select: { name: true } } },
  });
  if (!access || access.ownerId !== ownerId) {
    return { ok: false, status: 404, message: "Vínculo não encontrado." };
  }

  let nextEmail = access.granteeEmail;
  let nextGranteeUserId = access.granteeUserId;
  let nextGranteeName = access.grantee?.name ?? null;

  if (input.email !== undefined) {
    const email = normalizeEmail(input.email);
    if (!email) return { ok: false, status: 400, message: "Informe um e-mail válido." };

    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { email: true } });
    if (owner && email === owner.email.toLowerCase()) {
      return { ok: false, status: 400, message: "Você não pode compartilhar acesso com o seu próprio e-mail." };
    }

    if (email !== access.granteeEmail) {
      const collision = await prisma.sharedAccess.findUnique({
        where: { ownerId_granteeEmail: { ownerId, granteeEmail: email } },
      });
      if (collision) {
        return { ok: false, status: 409, message: "Já existe um vínculo com este e-mail." };
      }
      const grantee = await prisma.user.findUnique({
        where: { email },
        select: { id: true, name: true },
      });
      nextEmail = email;
      nextGranteeUserId = grantee?.id ?? null;
      nextGranteeName = grantee?.name ?? null;
    }
  }

  let nextScopes = normalizeAccessScopes(access.scopes);
  if (input.scopes !== undefined) {
    const scopesCheck = validateAccessScopes(input.scopes);
    if (!scopesCheck.ok) return { ok: false, status: 400, message: scopesCheck.message };
    nextScopes = scopesCheck.data;
  }

  const updated = await prisma.sharedAccess.update({
    where: { id: accessId },
    data: {
      granteeEmail: nextEmail,
      granteeUserId: nextGranteeUserId,
      scopes: nextScopes,
    },
  });

  return {
    ok: true,
    data: {
      id: updated.id,
      granteeEmail: updated.granteeEmail,
      granteeUserId: updated.granteeUserId,
      granteeName: nextGranteeName,
      scopes: nextScopes,
      createdAt: updated.createdAt.toISOString(),
    },
  };
}

/** Remove um vínculo (permitido para o dono dos dados OU para o profissional vinculado). */
export async function deleteAccess(actorUserId: string, accessId: string): Promise<AccessServiceResult<null>> {
  const access = await prisma.sharedAccess.findUnique({ where: { id: accessId } });
  if (!access) return { ok: false, status: 404, message: "Vínculo não encontrado." };

  if (access.ownerId !== actorUserId) {
    const actor = await prisma.user.findUnique({ where: { id: actorUserId }, select: { email: true } });
    const actorEmail = actor?.email.toLowerCase();
    const isGrantee = access.granteeUserId === actorUserId || (actorEmail != null && access.granteeEmail === actorEmail);
    if (!isGrantee) return { ok: false, status: 404, message: "Vínculo não encontrado." };
  }

  await prisma.sharedAccess.delete({ where: { id: accessId } });
  return { ok: true, data: null };
}

/** Atualiza os escopos de atuação profissional do usuário (vazio = desativado). */
export async function updateProfessionalScopes(
  userId: string,
  rawScopes: unknown,
): Promise<AccessServiceResult<AccessScope[]>> {
  if (!Array.isArray(rawScopes)) {
    return { ok: false, status: 400, message: "professionalScopes deve ser um array." };
  }
  for (const s of rawScopes) {
    if (!isAccessScope(s)) {
      return {
        ok: false,
        status: 400,
        message: `Permissão inválida (use ${ACCESS_SCOPES.join(" ou ")}).`,
      };
    }
  }
  const scopes = normalizeAccessScopes(rawScopes);
  await prisma.user.update({ where: { id: userId }, data: { professionalScopes: scopes } });
  return { ok: true, data: scopes };
}

/** Retorna o link de indicação ativo do profissional (ou null se ainda não gerado). */
export async function getMyInvite(userId: string): Promise<AccessInviteDTO | null> {
  const row = await prisma.accessInvite.findFirst({
    where: { creatorId: userId, active: true },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    url: inviteUrl(row.code),
    createdAt: row.createdAt.toISOString(),
  };
}

/** Garante (ou regenera) o link de convite único do profissional. */
export async function ensureInvite(
  userId: string,
  opts?: { regenerate?: boolean },
): Promise<AccessServiceResult<AccessInviteDTO>> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { professionalScopes: true },
  });
  if (!user) return { ok: false, status: 404, message: "Usuário não encontrado." };
  if (normalizeAccessScopes(user.professionalScopes).length === 0) {
    return { ok: false, status: 400, message: "Ative pelo menos uma área profissional em Ajustes antes de gerar o link." };
  }

  const existing = await prisma.accessInvite.findMany({
    where: { creatorId: userId, active: true },
    orderBy: { createdAt: "desc" },
  });

  if (existing.length > 0 && !opts?.regenerate) {
    const first = existing[0];
    return {
      ok: true,
      data: {
        id: first.id,
        code: first.code,
        url: inviteUrl(first.code),
        createdAt: first.createdAt.toISOString(),
      },
    };
  }

  const code = crypto.randomBytes(12).toString("base64url");
  const created = await prisma.$transaction(async (tx) => {
    if (existing.length > 0) {
      await tx.accessInvite.updateMany({
        where: { id: { in: existing.map((m) => m.id) } },
        data: { active: false },
      });
    }
    return tx.accessInvite.create({
      data: { code, creatorId: userId, active: true },
    });
  });

  return {
    ok: true,
    data: {
      id: created.id,
      code: created.code,
      url: inviteUrl(created.code),
      createdAt: created.createdAt.toISOString(),
    },
  };
}

export async function deactivateInvite(userId: string, code: string): Promise<AccessServiceResult<null>> {
  const res = await prisma.accessInvite.updateMany({
    where: { code, creatorId: userId, active: true },
    data: { active: false },
  });
  if (res.count === 0) return { ok: false, status: 404, message: "Convite não encontrado." };
  return { ok: true, data: null };
}

export async function getPublicInvite(code: string): Promise<PublicInviteInfo | null> {
  const invite = await prisma.accessInvite.findUnique({
    where: { code },
    include: { creator: { select: { id: true, name: true, email: true, professionalScopes: true } } },
  });
  if (!invite || !invite.active) return null;
  const scopes = normalizeAccessScopes(invite.creator.professionalScopes);
  if (scopes.length === 0) return null;
  return {
    code: invite.code,
    creatorId: invite.creator.id,
    creatorName: invite.creator.name,
    creatorEmail: invite.creator.email,
    scopes,
  };
}

/** Confirma um link de indicação: cria o vínculo ou faz a união de escopos se já existir. */
export async function acceptInvite(
  userId: string,
  code: string,
  requestedScopes?: unknown,
): Promise<AccessServiceResult<OutgoingAccessDTO>> {
  const invite = await prisma.accessInvite.findUnique({
    where: { code },
    include: { creator: { select: { id: true, name: true, email: true, professionalScopes: true } } },
  });
  if (!invite || !invite.active) {
    return { ok: false, status: 404, message: "Link de convite inválido ou desativado." };
  }
  if (invite.creatorId === userId) {
    return { ok: false, status: 400, message: "Você não pode aceitar o seu próprio link de indicação." };
  }
  const availableScopes = normalizeAccessScopes(invite.creator.professionalScopes);
  if (availableScopes.length === 0) {
    return { ok: false, status: 404, message: "Link de convite inválido ou desativado." };
  }

  let chosenScopes = availableScopes;
  if (requestedScopes !== undefined) {
    const check = validateAccessScopes(requestedScopes);
    if (!check.ok) return { ok: false, status: 400, message: check.message };
    if (check.data.some((s) => !availableScopes.includes(s))) {
      return { ok: false, status: 400, message: "Escopo não oferecido por este profissional." };
    }
    chosenScopes = check.data;
  }

  const creatorEmail = invite.creator.email.toLowerCase();
  const existing = await prisma.sharedAccess.findUnique({
    where: { ownerId_granteeEmail: { ownerId: userId, granteeEmail: creatorEmail } },
  });
  const mergedScopes = mergeAccessScopes(existing?.scopes ?? [], chosenScopes);

  const saved = existing
    ? await prisma.sharedAccess.update({
        where: { id: existing.id },
        data: { granteeUserId: invite.creatorId, scopes: mergedScopes },
      })
    : await prisma.sharedAccess.create({
        data: {
          ownerId: userId,
          granteeEmail: creatorEmail,
          granteeUserId: invite.creatorId,
          scopes: mergedScopes,
        },
      });

  return {
    ok: true,
    data: {
      id: saved.id,
      granteeEmail: saved.granteeEmail,
      granteeUserId: saved.granteeUserId,
      granteeName: invite.creator.name ?? null,
      scopes: mergedScopes,
      createdAt: saved.createdAt.toISOString(),
    },
  };
}

/**
 * Lista todas as pessoas que compartilharam acesso com `actorUserId`.
 * Faz backfill preguiçoso de `granteeUserId` para vínculos criados pelo e-mail
 * antes do primeiro login do profissional.
 */
export async function listIncomingPeopleAccess(actorUserId: string): Promise<PersonAccess[]> {
  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { email: true },
  });
  if (!actor) return [];
  const actorEmail = actor.email.toLowerCase();

  const rows = await prisma.sharedAccess.findMany({
    where: { OR: [{ granteeUserId: actorUserId }, { granteeEmail: actorEmail }] },
    include: { owner: { select: { id: true, name: true, email: true, timezone: true } } },
  });

  const needsBackfill = rows.filter((r) => r.granteeUserId == null).map((r) => r.id);
  if (needsBackfill.length > 0) {
    await prisma.sharedAccess.updateMany({
      where: { id: { in: needsBackfill } },
      data: { granteeUserId: actorUserId },
    });
  }

  const list: PersonAccess[] = [];
  for (const r of rows) {
    if (r.ownerId === actorUserId) continue;
    const scopes = normalizeAccessScopes(r.scopes);
    if (scopes.length === 0) continue;
    list.push({
      accessId: r.id,
      personId: r.owner.id,
      owner: r.owner,
      scopes,
      allowedKinds: scopesToTaskKinds(scopes),
    });
  }
  return list.sort((a, b) =>
    (a.owner.name ?? a.owner.email).localeCompare(b.owner.name ?? b.owner.email, "pt-BR"),
  );
}

/** Resolve o acesso de `actorUserId` aos dados de `personId` (sempre fresco do banco). */
export async function resolvePersonAccess(
  actorUserId: string,
  personId: string,
): Promise<PersonAccess | null> {
  if (!personId || personId === actorUserId) return null;
  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    select: { email: true },
  });
  if (!actor) return null;
  const actorEmail = actor.email.toLowerCase();

  const row = await prisma.sharedAccess.findFirst({
    where: {
      ownerId: personId,
      OR: [{ granteeUserId: actorUserId }, { granteeEmail: actorEmail }],
    },
    include: { owner: { select: { id: true, name: true, email: true, timezone: true } } },
  });
  if (!row) return null;

  if (row.granteeUserId == null) {
    await prisma.sharedAccess.update({
      where: { id: row.id },
      data: { granteeUserId: actorUserId },
    });
  }

  const scopes = normalizeAccessScopes(row.scopes);
  if (scopes.length === 0) return null;

  return {
    accessId: row.id,
    personId: row.owner.id,
    owner: row.owner,
    scopes,
    allowedKinds: scopesToTaskKinds(scopes),
  };
}
