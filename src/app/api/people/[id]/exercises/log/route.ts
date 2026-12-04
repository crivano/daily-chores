import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { getDayPayload } from "@/lib/day";
import { setExerciseLog } from "@/lib/exercises";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const { id } = await ctx.params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) return Response.json({ error: "Pessoa não encontrada." }, { status: 404 });

  const body = (await req.json().catch(() => null)) as
    | { exerciseId?: unknown; date?: unknown; done?: unknown; values?: unknown }
    | null;
  const exerciseId = typeof body?.exerciseId === "string" ? body.exerciseId : null;
  if (!exerciseId) return Response.json({ error: "exerciseId obrigatório." }, { status: 400 });
  if (body?.done !== undefined && typeof body.done !== "boolean") {
    return Response.json({ error: "done deve ser booleano." }, { status: 400 });
  }
  if (body?.values != null && (typeof body.values !== "object" || Array.isArray(body.values))) {
    return Response.json({ error: "values deve ser um objeto." }, { status: 400 });
  }

  const result = await setExerciseLog({
    userId: access.personId,
    exerciseId,
    date: typeof body?.date === "string" ? body.date : null,
    done: body?.done as boolean | undefined,
    values: (body?.values as Record<string, unknown> | null | undefined) ?? null,
    allowedKinds: access.allowedKinds,
    actorUserId: userId,
    source: "UI",
  });
  if (!result.ok) return Response.json({ error: result.message }, { status: result.status });

  const day = await getDayPayload(access.personId, result.localDate, {
    allowedKinds: access.allowedKinds,
  });
  return Response.json({ ok: true, day });
}
