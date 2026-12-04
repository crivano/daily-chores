import { deleteAccess, updateOutgoingAccess } from "@/lib/access";
import { auth } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { email?: unknown; scopes?: unknown } | null;
  const result = await updateOutgoingAccess(userId, id, body ?? {});
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ access: result.data });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const result = await deleteAccess(userId, id);
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return new Response(null, { status: 204 });
}
