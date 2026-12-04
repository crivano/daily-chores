import { auth } from "@/lib/auth";
import { getPeopleSummaryPayload } from "@/lib/people";

export async function GET(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: "Não autorizado" }, { status: 401 });

  const sp = new URL(req.url).searchParams;
  const payload = await getPeopleSummaryPayload(userId, sp.get("from"), sp.get("to"));
  return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
}
