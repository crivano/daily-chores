import { ensureInvite, getMyInvite } from "@/lib/access";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const invite = await getMyInvite(userId);
  return Response.json({ invite }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { regenerate?: unknown };
  const result = await ensureInvite(userId, { regenerate: body.regenerate === true });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ invite: result.data });
}
