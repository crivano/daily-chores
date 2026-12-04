import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { buildScopedTaskDTOs, compareTaskDTOs } from "@/lib/dto";
import { prisma } from "@/lib/prisma";
import { createTask } from "@/lib/taskService";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const tasks = await prisma.task.findMany({
    where: { userId: access.personId, kind: { in: access.allowedKinds } },
    orderBy: { createdAt: "asc" },
    include: { exercises: { where: { archivedAt: null }, orderBy: { position: "asc" } } },
  });
  return Response.json(
    { tasks: buildScopedTaskDTOs(tasks, access.allowedKinds).sort(compareTaskDTOs) },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) ?? {};
  const result = await createTask(access.personId, body, { allowedKinds: access.allowedKinds });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ task: result.data }, { status: 201 });
}
