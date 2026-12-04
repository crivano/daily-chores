import { deactivateInvite } from "@/lib/access";
import { auth } from "@/lib/auth";

type Ctx = { params: Promise<{ code: string }> };

export async function DELETE(_req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { code } = await ctx.params;
  const result = await deactivateInvite(userId, code);
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return new Response(null, { status: 204 });
}
