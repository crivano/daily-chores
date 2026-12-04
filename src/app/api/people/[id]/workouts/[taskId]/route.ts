import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { getWorkoutHistory } from "@/lib/workoutHistory";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id, taskId } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });
  if (!access.allowedKinds.includes("WORKOUT")) {
    return Response.json({ error: "Sem permissão para ver treinos desta pessoa." }, { status: 403 });
  }

  const sp = new URL(req.url).searchParams;
  const result = await getWorkoutHistory(access.personId, taskId, sp.get("from"), sp.get("to"));
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });
  return Response.json(result.data, { headers: { "Cache-Control": "no-store" } });
}
