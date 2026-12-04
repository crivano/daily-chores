import { acceptInvite } from "@/lib/access";
import { auth } from "@/lib/auth";

type Ctx = { params: Promise<{ code: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { code } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { scopes?: unknown } | null;
  const result = await acceptInvite(userId, code, body?.scopes);
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ ok: true, access: result.data });
}
