"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, fieldClass, labelClass, primaryButton } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { PackageRecord } from "@/lib/types";

export function PackageEditor({ packages }: { packages: PackageRecord[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>, pkg: PackageRecord) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(pkg.code);
    setError(null);
    setSaved(null);
    const response = await fetch(`/api/packages/${pkg.code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listPrice: form.get("listPrice"),
        listCurrency: form.get("listCurrency"),
        description: form.get("description"),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setBusy(null);
    if (!response.ok) {
      setError(data.error ?? "The package could not be updated.");
      return;
    }
    setSaved(pkg.name);
    router.refresh();
  }

  return (
    <div className="grid gap-4">
      {error ? <Alert>{error}</Alert> : null}
      {saved ? (
        <Alert tone="success">
          Saved the list price for {saved}. Recorded payments and issued invoices were not changed.
        </Alert>
      ) : null}
      {packages.map((pkg) => (
        <form key={pkg.code} onSubmit={(event) => onSubmit(event, pkg)} className="rounded-lg border border-line bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{pkg.name}</h2>
            <p className="text-sm text-muted">Duration stays {pkg.durationLabel}</p>
          </div>
          <p className="mt-1 text-sm text-muted">Current list price {formatMoney(pkg.listPriceCents, pkg.listCurrency)}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className={labelClass}>
              List price
              <input className={fieldClass} name="listPrice" required defaultValue={(pkg.listPriceCents / 100).toFixed(2)} />
            </label>
            <label className={labelClass}>
              List currency
              <select className={fieldClass} name="listCurrency" defaultValue={pkg.listCurrency}>
                <option value="LKR">LKR</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <label className={`${labelClass} sm:col-span-3`}>
              Invoice service description
              <textarea className={fieldClass} name="description" required rows={2} defaultValue={pkg.description} />
            </label>
          </div>
          <button className={`${primaryButton} mt-4`} disabled={busy === pkg.code}>
            {busy === pkg.code ? "Saving…" : "Save list price"}
          </button>
        </form>
      ))}
    </div>
  );
}
