import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { getDayPayload } from "@/lib/day";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const d = new URL(req.url).searchParams.get("d");
  const day = await getDayPayload(access.personId, d, { allowedKinds: access.allowedKinds });
  return Response.json(day, { headers: { "Cache-Control": "no-store" } });
}
