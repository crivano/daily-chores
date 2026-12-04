import { BottomNav } from "@/components/BottomNav";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { TimezoneSender } from "@/components/TimezoneSender";
import { canAccessPeople } from "@/lib/access";
import { auth } from "@/lib/auth";

export default async function AppLayout({ children }: React.PropsWithChildren) {
  const session = await auth();
  const userId = session?.user?.id;
  const showPeople = userId ? await canAccessPeople(userId) : false;

  return (
    <div className="mx-auto w-full max-w-lg px-4 pb-28 pt-8">
      {children}
      <BottomNav showPeople={showPeople} />
      <TimezoneSender />
      <ServiceWorkerRegister />
    </div>
  );
}
