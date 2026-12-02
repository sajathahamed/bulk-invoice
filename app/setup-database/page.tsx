import { redirect } from "next/navigation";
import { COMPANY } from "@/lib/company";

export const metadata = { title: "Connect the database" };

function configured(): boolean {
  const url = process.env.POSTGRES_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING;
  return Boolean(url) && (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32;
}

export default function SetupDatabasePage() {
  if (configured()) redirect("/");
  return (
    <main className="min-h-screen bg-canvas px-6 py-16 text-ink">
      <div className="mx-auto max-w-xl rounded-2xl border border-line bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-pine">{COMPANY.shortName}</p>
        <h1 className="mt-2 text-2xl font-semibold text-pine-dark">Connect Postgres before using this deployment</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Vercel does not keep a database file between requests. Add a Postgres database and a session secret, then
          redeploy. The first visit after that creates the administrator account. No sample customers are loaded.
        </p>
        <ol className="mt-6 space-y-4 text-sm leading-6">
          <li>
            <span className="font-semibold text-pine-dark">1. Add Postgres.</span> In the Vercel project, open Storage,
            add Postgres, and connect it to this project. Vercel sets <code className="rounded bg-canvas px-1">POSTGRES_URL</code>{" "}
            for you.
          </li>
          <li>
            <span className="font-semibold text-pine-dark">2. Set the session secret.</span> In Settings → Environment
            Variables, add <code className="rounded bg-canvas px-1">SESSION_SECRET</code> with a random string of at
            least 32 characters. Apply it to Production (and Preview if you use preview deployments).
          </li>
          <li>
            <span className="font-semibold text-pine-dark">3. Redeploy.</span> Open Deployments and redeploy the latest
            build so the new variables are available. Then open the site and create the administrator account.
          </li>
        </ol>
        <p className="mt-6 text-sm leading-6 text-muted">
          On this computer, <code className="rounded bg-canvas px-1">npm run dev</code> still uses the local file{" "}
          <code className="rounded bg-canvas px-1">data/we4u.db</code> and does not need these variables.
        </p>
      </div>
    </main>
  );
}
