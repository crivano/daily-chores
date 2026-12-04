-- Remove tarefas relativas (âncora/offset): cada tarefa tem horário fixo próprio ou sem hora fixa.
ALTER TABLE "Task" DROP CONSTRAINT IF EXISTS "Task_anchorId_fkey";
ALTER TABLE "Task" DROP COLUMN IF EXISTS "anchorId";
ALTER TABLE "Task" DROP COLUMN IF EXISTS "offsetMinutes";
