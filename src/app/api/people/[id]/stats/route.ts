import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { isTaskKind } from "@/lib/domain/taskKind";
import { getStatsPayload } from "@/lib/stats";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const sp = new URL(req.url).searchParams;
  const kindParam = sp.get("kind");
  let allowedKinds = access.allowedKinds;
  if (kindParam) {
    if (!isTaskKind(kindParam) || !access.allowedKinds.includes(kindParam)) {
      return Response.json({ error: "Sem permissão para este tipo de tarefa." }, { status: 403 });
    }
    allowedKinds = [kindParam];
  }

  const stats = await getStatsPayload(access.personId, sp.get("from"), sp.get("to"), {
    allowedKinds,
  });
  return Response.json(stats, { headers: { "Cache-Control": "no-store" } });
}
