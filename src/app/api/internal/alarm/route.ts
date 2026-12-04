/**
 * Disparador de alarmes — chamado pelo Cloud Tasks (produção, OIDC da SA
 * alarm-runner) ou pela fila local de dev (x-dev-token).
 *
 * Sempre responde 200 para descartes (inativa/não devida/concluída/stale):
 * a fila não deve retentar. Atrasos: dispara mesmo assim se ainda válida.
 * Idempotência via AlarmDelivered — nunca envia push 2x no mesmo dia.
 */
import { formatInTimeZone } from "date-fns-tz";
import { DEFAULT_TZ, dateInTZ, due, nominal } from "@/lib/domain/schedule";
import { isAuthorizedInternalRequest } from "@/lib/internal-auth";
import { sendPushToUser } from "@/lib/push";
import { prisma } from "@/lib/prisma";
import { syncAlarms } from "@/lib/sync";

export async function POST(req: Request) {
  if (!(await isAuthorizedInternalRequest(req))) {
    return Response.json({ error: "Não autorizado" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as
    | { taskId?: unknown; localDate?: unknown }
    | null;
  const taskId = typeof body?.taskId === "string" ? body.taskId : null;
  const localDate = typeof body?.localDate === "string" ? body.localDate : null;
  const discard = (reason: string) => Response.json({ ok: true, discarded: reason });

  if (!taskId || !localDate) return discard("payload");

  const task = await prisma.task.findUnique({ where: { id: taskId } });
  if (!task || !task.active) return discard("task");

  const user = await prisma.user.findUnique({ where: { id: task.userId } });
  const tz = user?.timezone ?? DEFAULT_TZ;
  if (localDate !== dateInTZ(new Date(), tz)) return discard("stale"); // disparou após virar o dia
  if (!due(task, localDate)) return discard("not-due");

  const completion = await prisma.completion.findUnique({
    where: { taskId_localDate: { taskId: task.id, localDate } },
  });

  if (completion) {
    // Marcada antes do disparo — inclusive adiantada em dia futuro, quando
    // nenhum sync rodou depois da marcação: agenda a próxima ocorrência aqui,
    // senão ela só voltaria à fila no reconcile diário.
    await syncAlarms(task.id).catch((err) => console.error("[sync] pós-descarte", err));
    return discard("completed");
  }
  const nom = nominal(task, localDate, tz);
  if (!nom) return discard("no-effective");

  try {
    await prisma.alarmDelivered.create({ data: { taskId, localDate, kind: "NOMINAL" } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") return discard("already-delivered");
    throw err;
  }

  const bodyText = formatInTimeZone(new Date(), tz, "HH:mm");
  const push = await sendPushToUser(task.userId, {
    taskId: task.id,
    title: task.name,
    body: bodyText,
    tag: `alarm-${task.id}-${localDate}`,
  });

  // Agenda a próxima ocorrência.
  await syncAlarms(task.id).catch((err) => console.error("[sync] pós-disparo", err));

  return Response.json({ ok: true, delivered: true, pushSent: push.sent });
}
