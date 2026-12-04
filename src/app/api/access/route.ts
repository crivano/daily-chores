import { createOutgoingAccess, listOutgoingAccess } from "@/lib/access";
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const links = await listOutgoingAccess(userId);
  return Response.json({ access: links }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { email?: unknown; scopes?: unknown } | null;
  const result = await createOutgoingAccess(userId, body ?? {});
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json({ access: result.data }, { status: 201 });
}
