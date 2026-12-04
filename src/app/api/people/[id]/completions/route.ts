import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { HHMM, setCompletion } from "@/lib/completions";
import { getDayPayload } from "@/lib/day";
import { isTaskState, type TaskState } from "@/lib/domain/states";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const body = (await req.json().catch(() => null)) as
    | { taskId?: unknown; status?: unknown; time?: unknown; date?: unknown; done?: unknown }
    | null;
  const taskId = typeof body?.taskId === "string" ? body.taskId : null;
  if (!taskId) return Response.json({ error: "taskId obrigatório." }, { status: 400 });

  let status: TaskState | null = null;
  if (isTaskState(body?.status)) status = body.status;
  else if (body?.done === true) status = "DONE";
  else if (body?.done === false) status = "NONE";

  const time = typeof body?.time === "string" && HHMM.test(body.time) ? body.time : null;

  const result = await setCompletion({
    userId: access.personId,
    taskId,
    status,
    time,
    date: typeof body?.date === "string" ? body.date : null,
    allowedKinds: access.allowedKinds,
  });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });

  const day = await getDayPayload(access.personId, result.localDate, {
    allowedKinds: access.allowedKinds,
  });
  return Response.json({ ok: true, day });
}
