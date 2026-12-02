"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, dangerButton, fieldClass, labelClass, primaryButton, secondaryButton } from "@/components/ui";
import type { CustomerRecord } from "@/lib/types";

export function VerifyPanel({ customer, locked }: { customer: CustomerRecord; locked: boolean }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(action: "verify" | "reject" | "revoke") {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/customers/${customer.id}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, confirm: action === "verify" ? confirm : undefined, note }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!response.ok) {
      setError(data.error ?? "The verification status could not be changed.");
      return;
    }
    setConfirm(false);
    setNote("");
    router.refresh();
  }

  return (
    <section className="rounded-lg border border-line bg-white p-5">
      <h2 className="text-lg font-semibold">Payment verification</h2>
      <p className="mt-1 text-sm text-muted">
        Verification is a manual check against the payment record. Saving a customer, importing a file, or matching a list
        price never marks a payment as verified.
      </p>
      {error ? (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      ) : null}
      {customer.verificationNote ? <p className="mt-3 text-sm">Note: {customer.verificationNote}</p> : null}
      {customer.verificationStatus !== "verified" ? (
        <div className="mt-4 space-y-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={confirm} onChange={(event) => setConfirm(event.target.checked)} />
            <span>
              I confirm this payment was received and that the date, amount, currency, method and reference match our
              records.
            </span>
          </label>
          <label className={labelClass}>
            Note (optional for verification, required to reject)
            <textarea className={fieldClass} value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
          </label>
          <div className="flex flex-wrap gap-3">
            <button className={primaryButton} disabled={!confirm || busy} onClick={() => submit("verify")}>
              Mark payment verified
            </button>
            <button className={dangerButton} disabled={busy || locked} onClick={() => submit("reject")}>
              Reject record
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <Alert tone="success">This payment is verified and can be included in invoice generation.</Alert>
          <label className={labelClass}>
            Reason for returning to pending
            <textarea className={fieldClass} value={note} onChange={(event) => setNote(event.target.value)} rows={3} />
          </label>
          <button className={secondaryButton} disabled={busy || locked} onClick={() => submit("revoke")}>
            Return to pending
          </button>
        </div>
      )}
    </section>
  );
}
