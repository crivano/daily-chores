import { auth } from "@/lib/auth";
import type { ShopCategory } from "@/lib/domain/gamification";
import { equipShopItem, getMascotHubPayload } from "@/lib/gamification";

export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { slot?: unknown; itemId?: unknown } | null;
  const slot = typeof body?.slot === "string" ? (body.slot as ShopCategory) : null;
  const itemId = body?.itemId === null ? null : typeof body?.itemId === "string" ? body.itemId : undefined;
  if (!slot || itemId === undefined) {
    return Response.json({ error: "slot e itemId obrigatórios." }, { status: 400 });
  }

  const res = await equipShopItem(userId, slot, itemId);
  if (!res.ok) return Response.json({ error: res.message }, { status: res.status });

  const hub = await getMascotHubPayload(userId);
  return Response.json({ ok: true, ...hub });
}
