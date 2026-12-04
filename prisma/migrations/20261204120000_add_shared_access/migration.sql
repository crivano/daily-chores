-- Acesso compartilhado entre usuários (nutricionista/personal) e links de indicação.
ALTER TABLE "User" ADD COLUMN "professionalScopes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "SharedAccess" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "granteeEmail" TEXT NOT NULL,
    "granteeUserId" TEXT,
    "scopes" TEXT[] NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedAccess_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AccessInvite" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SharedAccess_ownerId_granteeEmail_key" ON "SharedAccess"("ownerId", "granteeEmail");
CREATE INDEX "SharedAccess_granteeEmail_idx" ON "SharedAccess"("granteeEmail");
CREATE INDEX "SharedAccess_granteeUserId_idx" ON "SharedAccess"("granteeUserId");

CREATE UNIQUE INDEX "AccessInvite_code_key" ON "AccessInvite"("code");
CREATE INDEX "AccessInvite_creatorId_idx" ON "AccessInvite"("creatorId");

ALTER TABLE "SharedAccess" ADD CONSTRAINT "SharedAccess_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SharedAccess" ADD CONSTRAINT "SharedAccess_granteeUserId_fkey" FOREIGN KEY ("granteeUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AccessInvite" ADD CONSTRAINT "AccessInvite_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
