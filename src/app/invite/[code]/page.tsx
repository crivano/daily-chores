import Link from "next/link";
import { InviteAcceptCard } from "@/components/InviteAcceptCard";
import { getPublicInvite } from "@/lib/access";
import { auth, signIn } from "@/lib/auth";
import { ACCESS_SCOPE_META, formatScopesLabel, normalizeAccessScopes } from "@/lib/domain/access";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Convite" };
export const dynamic = "force-dynamic";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const [invite, session] = await Promise.all([getPublicInvite(code), auth()]);

  const shell = (children: React.ReactNode) => (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-800">
        {children}
      </div>
    </div>
  );

  if (!invite) {
    return shell(
      <div className="flex flex-col gap-3">
        <h1 className="text-lg font-semibold">Link de convite inválido</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Este link foi desativado ou não existe. Peça um novo link para o profissional.
        </p>
        <Link
          href="/"
          className="mt-2 flex h-11 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-semibold text-white"
        >
          Voltar ao início
        </Link>
      </div>,
    );
  }

  const inviterName = invite.creatorName ?? invite.creatorEmail;

  if (!session?.user?.id) {
    return shell(
      <div className="flex flex-col gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-6 w-6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M22 11h-6" />
          </svg>
        </div>
        <div>
          <h1 className="text-lg font-semibold leading-snug">
            Convite de <span className="text-indigo-600 dark:text-indigo-400">{inviterName}</span>
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            Entre com sua conta Google para criar ou usar sua conta no Daily Chores e compartilhar{" "}
            <strong>{formatScopesLabel(invite.scopes)}</strong>.
          </p>
        </div>
        <ul className="space-y-2 text-sm">
          {invite.scopes.map((s) => (
            <li key={s} className="rounded-xl bg-zinc-50 px-3 py-2 dark:bg-zinc-900/60">
              <p className="font-medium">
                {ACCESS_SCOPE_META[s].label} ({ACCESS_SCOPE_META[s].roleLabel})
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {ACCESS_SCOPE_META[s].description}
              </p>
            </li>
          ))}
        </ul>
        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: `/invite/${code}` });
          }}
        >
          <button
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-zinc-200 bg-white px-5 text-sm font-medium shadow-sm transition active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-900"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
              <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.6-.2-2.3H12v4.5h6.5c-.1 1.1-.8 2.7-2.4 3.8l3.7 2.9c2.2-2.1 3.7-5.1 3.7-8.9z" />
              <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.8-2.9c-1 .7-2.4 1.2-4.2 1.2-3.2 0-6-2.1-7-5.1l-4 3.1C3 21.3 7.2 24 12 24z" />
              <path fill="#FBBC05" d="M5 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3l-4-3.1C.4 8.2 0 10 0 12s.4 3.8 1 5.4l4-3.1z" />
              <path fill="#EA4335" d="M12 4.7c1.8 0 3 .8 3.7 1.4l3.3-3.2C17 1.1 15.2 0 12 0 7.2 0 3 2.7 1 6.6l4 3.1c1-3 3.8-5 7-5z" />
            </svg>
            Entrar com Google
          </button>
        </form>
      </div>,
    );
  }

  if (session.user.id === invite.creatorId) {
    return shell(
      <div className="flex flex-col gap-3">
        <h1 className="text-lg font-semibold">Este é o seu link de indicação</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Compartilhe este endereço com seus pacientes ou alunos para que eles vinculem a conta com
          você ({formatScopesLabel(invite.scopes)}).
        </p>
        <Link
          href="/people"
          className="mt-2 flex h-11 items-center justify-center rounded-2xl bg-indigo-600 text-sm font-semibold text-white"
        >
          Ir para Pessoas
        </Link>
      </div>,
    );
  }

  const existing = await prisma.sharedAccess.findUnique({
    where: {
      ownerId_granteeEmail: {
        ownerId: session.user.id,
        granteeEmail: invite.creatorEmail.toLowerCase(),
      },
    },
  });

  return shell(
    <InviteAcceptCard
      code={code}
      inviterName={inviterName}
      inviterEmail={invite.creatorEmail}
      userEmail={session.user.email ?? ""}
      inviteScopes={invite.scopes}
      existingScopes={normalizeAccessScopes(existing?.scopes ?? [])}
    />,
  );
}
