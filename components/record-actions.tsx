"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, dangerButton, fieldClass, labelClass } from "@/components/ui";

export function VoidPanel({ invoiceId }: { invoiceId: string }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/invoices/${invoiceId}/void`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "The invoice could not be voided.");
      return;
    }
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-line bg-white p-5">
      <h2 className="font-semibold">Void this invoice</h2>
      <p className="mt-1 text-sm text-muted">
        Voiding keeps the invoice in the register and allows the payment to be corrected and invoiced again under a new number.
      </p>
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <label className={`${labelClass} mt-3`}>
        Reason
        <textarea className={fieldClass} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} />
      </label>
      <button className={`${dangerButton} mt-3`} disabled={busy} onClick={submit}>
        Void invoice
      </button>
    </section>
  );
}

export function DeleteCustomer({ id, customerId }: { id: string; customerId: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const response = await fetch(`/api/customers/${id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmCustomerId: confirm }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      setError(data.error ?? "The customer could not be removed.");
      return;
    }
    router.push("/customers");
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-line bg-white p-5">
      <h2 className="font-semibold">Remove record</h2>
      <p className="mt-1 text-sm text-muted">Available only when no invoice has been issued for this customer.</p>
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <label className={`${labelClass} mt-3`}>
        Type {customerId} to confirm
        <input className={fieldClass} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      </label>
      <button className={`${dangerButton} mt-3`} onClick={submit}>
        Remove customer
      </button>
    </section>
  );
}

export function PasswordForm() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    setMessage(null);
    const response = await fetch("/api/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentPassword: form.get("currentPassword"),
        newPassword: form.get("newPassword"),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "The password could not be changed.");
      return;
    }
    event.currentTarget.reset();
    setMessage("Password updated.");
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl rounded-lg border border-line bg-white p-5">
      <h2 className="font-semibold">Password</h2>
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {message ? (
        <div className="mt-3">
          <Alert tone="success">{message}</Alert>
        </div>
      ) : null}
      <label className={`${labelClass} mt-3`}>
        Current password
        <input className={fieldClass} name="currentPassword" type="password" autoComplete="current-password" required />
      </label>
      <label className={`${labelClass} mt-3`}>
        New password
        <input className={fieldClass} name="newPassword" type="password" autoComplete="new-password" required minLength={10} />
      </label>
      <button className="mt-4 inline-flex rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" disabled={busy}>
        {busy ? "Saving…" : "Change password"}
      </button>
    </form>
  );
}

export function LogoForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch("/api/branding/logo", { method: "POST", body: new FormData(event.currentTarget) });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "The logo could not be saved.");
      return;
    }
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl rounded-lg border border-line bg-white p-5">
      <h2 className="font-semibold">Company logo</h2>
      <p className="mt-1 text-sm text-muted">PNG or JPG, up to 1 MB. It appears on invoice PDFs. The company name is always printed as well.</p>
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      <input className="mt-3 block w-full text-sm" type="file" name="logo" accept="image/png,image/jpeg" required />
      <button className="mt-4 inline-flex rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" disabled={busy}>
        {busy ? "Uploading…" : "Upload logo"}
      </button>
    </form>
  );
}
