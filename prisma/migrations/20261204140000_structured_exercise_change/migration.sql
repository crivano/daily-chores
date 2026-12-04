-- Substitui ExerciseChange.summary (texto) por campos estruturados, autor e origem (UI/MCP).
TRUNCATE TABLE "ExerciseChange";

ALTER TABLE "ExerciseChange" DROP COLUMN "summary";
ALTER TABLE "ExerciseChange"
    ADD COLUMN "changeType" TEXT NOT NULL,
    ADD COLUMN "sets" INTEGER,
    ADD COLUMN "reps" INTEGER,
    ADD COLUMN "durationSec" INTEGER,
    ADD COLUMN "load" DOUBLE PRECISION,
    ADD COLUMN "loadUnit" TEXT,
    ADD COLUMN "localDate" TEXT,
    ADD COLUMN "actorUserId" TEXT,
    ADD COLUMN "source" TEXT NOT NULL DEFAULT 'UI';

CREATE INDEX "ExerciseChange_actorUserId_idx" ON "ExerciseChange"("actorUserId");
ALTER TABLE "ExerciseChange" ADD CONSTRAINT "ExerciseChange_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
