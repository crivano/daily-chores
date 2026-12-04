/**
 * Sincronização de alarmes — idempotente, dirigida por eventos.
 * Chamada após qualquer mutação de tarefa/completion, após cada disparo e na
 * reconciliação diária. Nunca é executada por polling.
 *
 * Conjunto desejado por tarefa (ativa e com horário fixo):
 *  (i)  alarme de HOJE — se devido, não concluído, ainda não entregue e no futuro;
 *  (ii) alarme da nextOccurrence — no horário nominal daquela data.
 *
 * O diff com AlarmQueued cancela no Cloud Tasks o que sobra e cria o que falta.
 */
import { deleteAlarm, enqueueAlarm } from "./alarms";
import {
  DEFAULT_TZ,
  alarmName,
  dateInTZ,
  due,
  nextOccurrence,
  nominal,
  type AlarmKind,
  type TaskLike,
} from "./domain/schedule";
import { prisma } from "./prisma";
import type { Task } from "@/generated/prisma/client";

interface DesiredAlarm {
  name: string;
  localDate: string;
  kind: AlarmKind;
  scheduleTime: Date;
}

function put(
  map: Map<string, DesiredAlarm>,
  task: TaskLike,
  localDate: string,
  kind: AlarmKind,
  scheduleTime: Date,
): void {
  const name = alarmName(task.id, localDate, scheduleTime);
  map.set(name, { name, localDate, kind, scheduleTime });
}

async function computeDesired(
  task: Task,
  tz: string,
  now: Date,
  todayD: string,
): Promise<Map<string, DesiredAlarm>> {
  const desired = new Map<string, DesiredAlarm>();
  if (!task.active || !task.time) return desired;

  if (due(task, todayD)) {
    const [completion, delivered] = await Promise.all([
      prisma.completion.findUnique({ where: { taskId_localDate: { taskId: task.id, localDate: todayD } } }),
      prisma.alarmDelivered.findUnique({
        where: { taskId_localDate_kind: { taskId: task.id, localDate: todayD, kind: "NOMINAL" } },
      }),
    ]);
    if (!completion && !delivered) {
      const nom = nominal(task, todayD, tz);
      if (nom && nom > now) put(desired, task, todayD, "NOMINAL", nom);
    }
  }

  const nextD = nextOccurrence(task, todayD);
  if (nextD) {
    const nomNext = nominal(task, nextD, tz);
    if (nomNext) put(desired, task, nextD, "NOMINAL", nomNext);
  }

  return desired;
}

/** Sincroniza os alarmes da tarefa no Cloud Tasks / fila local. */
export async function syncAlarms(taskId: string): Promise<void> {
  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task) {
    await removeAllQueuedForTask(taskId);
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: task.userId } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  const now = new Date();
  const todayD = dateInTZ(now, tz);

  const desired = await computeDesired(task, tz, now, todayD);

  // Diff com o espelho (AlarmQueued) — deleta os sobrando, cria os faltantes.
  const queued = await prisma.alarmQueued.findMany({ where: { taskId: task.id } });
  for (const q of queued) {
    if (!desired.has(q.name)) {
      await deleteAlarm(q.name);
      await prisma.alarmQueued.delete({ where: { name: q.name } }).catch(() => {});
    }
  }
  const existingNames = new Set(queued.map((q) => q.name));
  for (const alarm of desired.values()) {
    if (existingNames.has(alarm.name)) continue;
    await enqueueAlarm({
      name: alarm.name,
      taskId: task.id,
      localDate: alarm.localDate,
      kind: alarm.kind,
      scheduleTime: alarm.scheduleTime,
    });
    await prisma.alarmQueued
      .create({
        data: { name: alarm.name, taskId: task.id, localDate: alarm.localDate, kind: alarm.kind },
      })
      .catch((err) => {
        if ((err as { code?: string }).code !== "P2002") throw err; // já espelhado
      });
  }
}

/** Remove (Cloud Tasks + espelho) todos os alarmes enfileirados de uma tarefa. */
export async function removeAllQueuedForTask(taskId: string): Promise<void> {
  const rows = await prisma.alarmQueued.findMany({ where: { taskId } });
  for (const row of rows) {
    await deleteAlarm(row.name);
    await prisma.alarmQueued.delete({ where: { name: row.name } }).catch(() => {});
  }
}

/** Reconciliação diária: sincroniza todas as tarefas ativas de todos os usuários. */
export async function syncAllTasks(): Promise<{ synced: number; failed: number }> {
  const tasks = await prisma.task.findMany({ where: { active: true }, select: { id: true } });
  let synced = 0;
  let failed = 0;
  for (const t of tasks) {
    try {
      await syncAlarms(t.id);
      synced += 1;
    } catch (err) {
      failed += 1;
      console.error("[sync] falha ao sincronizar tarefa", t.id, err);
    }
  }
  return { synced, failed };
}
