-- Gamificação & Mascote (Tamagotchi): perfil do mascote, ledger idempotente,
-- inventário de itens/cosméticos e conquistas desbloqueadas.

CREATE TABLE "MascotProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "species" TEXT NOT NULL DEFAULT 'cat',
    "name" TEXT NOT NULL DEFAULT 'Mochi',
    "onboarded" BOOLEAN NOT NULL DEFAULT false,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "coins" INTEGER NOT NULL DEFAULT 0,
    "hp" INTEGER NOT NULL DEFAULT 100,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "bestStreak" INTEGER NOT NULL DEFAULT 0,
    "consistencyPoints" INTEGER NOT NULL DEFAULT 0,
    "stagePenalty" INTEGER NOT NULL DEFAULT 0,
    "recoveryDays" INTEGER NOT NULL DEFAULT 0,
    "isSick" BOOLEAN NOT NULL DEFAULT false,
    "lastSettledDate" TEXT,
    "equippedHat" TEXT,
    "equippedAccessory" TEXT,
    "equippedBackdrop" TEXT NOT NULL DEFAULT 'backdrop_morning',
    "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MascotProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GamificationLedger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "xpDelta" INTEGER NOT NULL DEFAULT 0,
    "coinsDelta" INTEGER NOT NULL DEFAULT 0,
    "hpDelta" INTEGER NOT NULL DEFAULT 0,
    "consistencyDelta" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamificationLedger_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserAchievement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAchievement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MascotProfile_userId_key" ON "MascotProfile"("userId");

CREATE UNIQUE INDEX "GamificationLedger_userId_sourceKey_key" ON "GamificationLedger"("userId", "sourceKey");
CREATE INDEX "GamificationLedger_userId_createdAt_idx" ON "GamificationLedger"("userId", "createdAt");
CREATE INDEX "GamificationLedger_userId_localDate_idx" ON "GamificationLedger"("userId", "localDate");

CREATE UNIQUE INDEX "UserItem_userId_itemId_key" ON "UserItem"("userId", "itemId");
CREATE INDEX "UserItem_userId_idx" ON "UserItem"("userId");

CREATE UNIQUE INDEX "UserAchievement_userId_achievementId_key" ON "UserAchievement"("userId", "achievementId");
CREATE INDEX "UserAchievement_userId_idx" ON "UserAchievement"("userId");

ALTER TABLE "MascotProfile" ADD CONSTRAINT "MascotProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GamificationLedger" ADD CONSTRAINT "GamificationLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserItem" ADD CONSTRAINT "UserItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
