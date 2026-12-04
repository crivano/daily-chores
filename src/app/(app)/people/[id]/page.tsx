import { redirect } from "next/navigation";

import { PersonDetailBoard } from "@/components/PersonDetailBoard";
import { resolvePersonAccess } from "@/lib/access";
import { auth } from "@/lib/auth";

export const metadata = { title: "Acompanhamento" };
export const dynamic = "force-dynamic";

export default async function PersonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const { id } = await params;
  const access = await resolvePersonAccess(userId, id);
  if (!access) redirect("/people");

  return (
    <main>
      <PersonDetailBoard
        person={{
          id: access.personId,
          name: access.owner.name,
          email: access.owner.email,
          scopes: access.scopes,
        }}
      />
    </main>
  );
}
