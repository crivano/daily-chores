import { auth } from "@/lib/auth";
import { getMascotHubPayload, updateMascotProfile } from "@/lib/gamification";

export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const hub = await getMascotHubPayload(userId);
  return Response.json(hub, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as
    | { name?: unknown; species?: unknown; onboarded?: unknown; soundEnabled?: unknown }
    | null;
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const res = await updateMascotProfile(userId, body);
  if (!res.ok) return Response.json({ error: res.message }, { status: res.status });

  const hub = await getMascotHubPayload(userId);
  return Response.json({ ok: true, ...hub });
}
