import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { deleteTask, updateTask } from "@/lib/taskService";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id, taskId } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) ?? {};
  const result = await updateTask(access.personId, taskId, body, {
    allowedKinds: access.allowedKinds,
    actorUserId: userId,
    source: "UI",
  });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ task: result.data });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id, taskId } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const result = await deleteTask(access.personId, taskId, { allowedKinds: access.allowedKinds });
  if (!result.ok) {
    return Response.json({ error: result.message }, { status: result.status });
  }
  return new Response(null, { status: 204 });
}
