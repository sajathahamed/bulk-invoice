import { redirect } from "next/navigation";
import { COMPANY } from "@/lib/company";
import { browserMode } from "@/lib/browser-mode";
import { databaseConfigured, databaseUrl, hasSessionSecret, isVercel } from "@/lib/runtime-env";

export const metadata = { title: "Connect the database" };

export default function SetupDatabasePage() {
  if (browserMode() || databaseConfigured() || !isVercel()) redirect("/");
  const needsDatabase = !databaseUrl();
  const needsSecret = !hasSessionSecret();
  return (
    <main className="min-h-screen bg-canvas px-6 py-16 text-ink">
      <div className="mx-auto max-w-xl rounded-2xl border border-line bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-pine">{COMPANY.shortName}</p>
        <h1 className="mt-2 text-2xl font-semibold text-pine-dark">Connect Postgres before using this deployment</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          This Vercel deployment has no saved database yet. Add the missing settings below, then redeploy. The first
          visit after that creates the administrator account. No sample customers are loaded.
        </p>
        <ul className="mt-6 space-y-4 text-sm leading-6">
          {needsDatabase ? (
            <li>
              <span className="font-semibold text-pine-dark">Add Postgres.</span> In the Vercel project, open Storage,
              add Postgres, and connect it to this project. That sets{" "}
              <code className="rounded bg-canvas px-1">POSTGRES_URL</code> or{" "}
              <code className="rounded bg-canvas px-1">DATABASE_URL</code>.
            </li>
          ) : null}
          {needsSecret ? (
            <li>
              <span className="font-semibold text-pine-dark">Set the session secret.</span> In Settings → Environment
              Variables, add <code className="rounded bg-canvas px-1">SESSION_SECRET</code> with a random string of at
              least 32 characters. Apply it to Production, and to Preview if this is a preview deployment.
            </li>
          ) : null}
          <li>
            <span className="font-semibold text-pine-dark">Redeploy.</span> Open Deployments and redeploy the latest
            build so the new variables are available. Refreshing this page is not enough. Then create the administrator
            account.
          </li>
        </ul>
      </div>
    </main>
  );
}
