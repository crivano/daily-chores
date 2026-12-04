import { redirect } from "next/navigation";

import { PeopleBoard } from "@/components/PeopleBoard";
import { auth } from "@/lib/auth";

export const metadata = { title: "Pessoas" };
export const dynamic = "force-dynamic";

export default async function PeoplePage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  return (
    <main>
      <PeopleBoard />
    </main>
  );
}
