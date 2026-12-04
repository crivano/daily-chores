import { redirect } from "next/navigation";

import { MascotHub } from "@/components/MascotHub";
import { auth } from "@/lib/auth";

export const metadata = { title: "Mascote & Loja" };

export default async function MascotPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <main>
      <MascotHub />
    </main>
  );
}
