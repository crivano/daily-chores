import { redirect } from "next/navigation";
import { AccessSettings } from "@/components/AccessSettings";
import { AiConnections } from "@/components/AiConnections";
import { SettingsClient } from "@/components/SettingsClient";
import { getMyInvite, listOutgoingAccess } from "@/lib/access";
import { auth } from "@/lib/auth";
import { normalizeAccessScopes } from "@/lib/domain/access";
import { DEFAULT_TZ } from "@/lib/domain/schedule";
import { listConnectedClients, mcpResourceUrl } from "@/lib/oauth";
import { prisma } from "@/lib/prisma";
import { vapidPublicKey } from "@/lib/push";

export const metadata = { title: "Ajustes" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  const [user, connections, outgoing, invite] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    listConnectedClients(userId),
    listOutgoingAccess(userId),
    getMyInvite(userId),
  ]);
  return (
    <SettingsClient
      email={user?.email ?? session?.user?.email ?? ""}
      timezone={user?.timezone ?? DEFAULT_TZ}
      timezoneDefaulted={!user?.timezone}
      vapidPublicKey={vapidPublicKey()}
      accessSection={
        <AccessSettings
          initialOutgoing={outgoing}
          initialProfessionalScopes={normalizeAccessScopes(user?.professionalScopes ?? [])}
          initialInvite={invite}
        />
      }
      aiSection={
        <AiConnections
          mcpUrl={mcpResourceUrl().toString()}
          connections={connections.map((c) => ({
            clientId: c.clientId,
            name: c.name,
            connectedAt: c.connectedAt.toISOString(),
            lastUsedAt: c.lastUsedAt?.toISOString() ?? null,
          }))}
        />
      }
    />
  );
}
