import { auth } from "@/lib/auth";
import { consumeItem, getMascotHubPayload } from "@/lib/gamification";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { itemId?: unknown } | null;
  const itemId = typeof body?.itemId === "string" ? body.itemId : null;
  if (!itemId) return Response.json({ error: "itemId obrigatório." }, { status: 400 });

  const res = await consumeItem(userId, itemId);
  if (!res.ok) return Response.json({ error: res.message }, { status: res.status });

  const hub = await getMascotHubPayload(userId);
  return Response.json({
    ok: true,
    message: res.message,
    unlockedAchievements: res.unlockedAchievements,
    ...hub,
  });
}
