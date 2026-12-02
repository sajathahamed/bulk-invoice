"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { Alert, fieldClass, labelClass, primaryButton } from "@/components/ui";
import { COMPANY } from "@/lib/company";

function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="flex flex-col justify-between bg-pine-dark px-8 py-10 text-white">
        <div className="flex items-center gap-3">
          <Logo />
          <div>
            <p className="text-lg font-semibold">{COMPANY.shortName}</p>
            <p className="text-sm text-white/70">Invoice Management System</p>
          </div>
        </div>
        <div className="max-w-md py-10">
          <h1 className="text-3xl font-semibold leading-tight">{title}</h1>
          <p className="mt-4 text-sm leading-6 text-white/80">
            {COMPANY.legalName} prepares individual invoices from customer and payment records that have already been
            checked. Payments are never marked verified on their own, and invoices use the amount that was actually
            received.
          </p>
        </div>
        <p className="text-sm text-white/70">
          {COMPANY.country} · {COMPANY.websiteLabel}
        </p>
      </section>
      <section className="flex items-center bg-white px-6 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </section>
    </div>
  );
}

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "Sign-in failed.");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <AuthFrame title="Sign in to manage invoices">
      <form onSubmit={onSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold">Administrator sign in</h2>
        {error ? <Alert>{error}</Alert> : null}
        <label className={labelClass}>
          Username
          <input className={fieldClass} name="username" autoComplete="username" required />
        </label>
        <label className={labelClass}>
          Password
          <input className={fieldClass} name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className={primaryButton} disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthFrame>
  );
}

export function SetupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    const response = await fetch("/api/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName: form.get("displayName"),
        username: form.get("username"),
        password: form.get("password"),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "The administrator account could not be created.");
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <AuthFrame title="Create the administrator account">
      <form onSubmit={onSubmit} className="space-y-4">
        <h2 className="text-xl font-semibold">First-time setup</h2>
        <p className="text-sm text-muted">
          This account is the only way into customer records. Choose a private password. No sample customers are included.
        </p>
        {error ? <Alert>{error}</Alert> : null}
        <label className={labelClass}>
          Your name
          <input className={fieldClass} name="displayName" autoComplete="name" required />
        </label>
        <label className={labelClass}>
          Username
          <input className={fieldClass} name="username" autoComplete="username" required />
        </label>
        <label className={labelClass}>
          Password
          <input className={fieldClass} name="password" type="password" autoComplete="new-password" required minLength={10} />
        </label>
        <p className="text-xs text-muted">At least 10 characters, with one letter and one number.</p>
        <button className={primaryButton} disabled={busy}>
          {busy ? "Creating…" : "Create administrator"}
        </button>
      </form>
    </AuthFrame>
  );
}
