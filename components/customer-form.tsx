"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Alert, fieldClass, labelClass, primaryButton, secondaryButton } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { CustomerRecord, DuplicateHit, PackageRecord } from "@/lib/types";

const methods = ["Bank transfer", "Card payment", "Cash", "Online payment", "HNB", "Other"];

export function CustomerForm({
  mode,
  packages,
  customer,
  lockedInvoiceNumber,
}: {
  mode: "create" | "edit";
  packages: PackageRecord[];
  customer?: CustomerRecord;
  lockedInvoiceNumber?: string | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicateHit[]>([]);
  const [acknowledge, setAcknowledge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [subscriptionCode, setSubscriptionCode] = useState(customer?.subscriptionCode ?? "");
  const [method, setMethod] = useState(
    customer && methods.includes(customer.paymentMethod) ? customer.paymentMethod : customer ? "Other" : "",
  );
  const selected = useMemo(
    () => packages.find((pkg) => pkg.code === subscriptionCode),
    [packages, subscriptionCode],
  );
  const locked = Boolean(lockedInvoiceNumber);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    const chosenMethod = String(form.get("paymentMethod") ?? "");
    const payload =
      locked && customer
        ? {
            customerId: customer.customerId,
            fullName: form.get("fullName"),
            mobile: form.get("mobile"),
            email: form.get("email"),
            subscriptionCode: customer.subscriptionCode,
            paymentDate: customer.paymentDate,
            amount: (customer.amountCents / 100).toFixed(2),
            currency: customer.currency,
            paymentMethod: customer.paymentMethod,
            paymentReference: customer.paymentReference,
            acknowledgeDuplicates: acknowledge,
          }
        : {
            customerId: form.get("customerId"),
            fullName: form.get("fullName"),
            mobile: form.get("mobile"),
            email: form.get("email"),
            subscriptionCode: form.get("subscriptionCode"),
            paymentDate: form.get("paymentDate"),
            amount: form.get("amount"),
            currency: form.get("currency"),
            paymentMethod: chosenMethod === "Other" ? form.get("otherMethod") : chosenMethod,
            paymentReference: form.get("paymentReference"),
            acknowledgeDuplicates: acknowledge,
          };
    const response = await fetch(mode === "create" ? "/api/customers" : `/api/customers/${customer?.id}`, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      id?: string;
      duplicates?: DuplicateHit[];
    };
    setBusy(false);
    if (response.status === 409 && data.duplicates) {
      setDuplicates(data.duplicates);
      setError(data.error ?? "Possible duplicate records.");
      return;
    }
    if (!response.ok) {
      setError(data.error ?? "The customer could not be saved.");
      return;
    }
    router.push(`/customers/${data.id ?? customer?.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="grid max-w-3xl gap-4 rounded-lg border border-line bg-white p-5">
      {error ? <Alert>{error}</Alert> : null}
      {locked ? (
        <Alert tone="info">
          Payment details are locked because invoice {lockedInvoiceNumber} is issued. Void that invoice before correcting
          the payment. Contact details can still be updated. The issued invoice keeps the details from when it was generated.
        </Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}>
          Customer ID
          <input className={fieldClass} name="customerId" required defaultValue={customer?.customerId} disabled={locked} />
        </label>
        <label className={labelClass}>
          Customer full name
          <input className={fieldClass} name="fullName" required defaultValue={customer?.fullName} />
        </label>
        <label className={labelClass}>
          Mobile number
          <input className={fieldClass} name="mobile" required defaultValue={customer?.mobile} />
        </label>
        <label className={labelClass}>
          Email address
          <input className={fieldClass} name="email" type="email" required defaultValue={customer?.email} />
        </label>
        <label className={labelClass}>
          Subscription type
          <select
            className={fieldClass}
            name="subscriptionCode"
            required
            value={subscriptionCode}
            onChange={(event) => setSubscriptionCode(event.target.value)}
            disabled={locked}
          >
            <option value="">Select a package</option>
            {packages.map((pkg) => (
              <option key={pkg.code} value={pkg.code}>
                {pkg.name} · {pkg.durationLabel}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Actual payment date
          <input className={fieldClass} name="paymentDate" type="date" required defaultValue={customer?.paymentDate} disabled={locked} />
        </label>
        <label className={labelClass}>
          Actual amount paid
          <input
            className={fieldClass}
            name="amount"
            inputMode="decimal"
            required
            placeholder="Amount actually received"
            defaultValue={customer ? (customer.amountCents / 100).toFixed(2) : ""}
            disabled={locked}
          />
        </label>
        <label className={labelClass}>
          Currency
          <select className={fieldClass} name="currency" required defaultValue={customer?.currency ?? ""} disabled={locked}>
            <option value="">Select the currency received</option>
            <option value="LKR">LKR</option>
            <option value="USD">USD</option>
          </select>
        </label>
        <label className={labelClass}>
          Payment method
          <select
            className={fieldClass}
            name="paymentMethod"
            required
            value={method}
            onChange={(event) => setMethod(event.target.value)}
            disabled={locked}
          >
            <option value="">Select method</option>
            {methods.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Payment reference
          <input
            className={fieldClass}
            name="paymentReference"
            required
            defaultValue={customer?.paymentReference}
            placeholder="Receipt or transaction reference"
            disabled={locked}
          />
        </label>
      </div>
      {method === "Other" ? (
        <label className={labelClass}>
          Other payment method
          <input className={fieldClass} name="otherMethod" required defaultValue={customer && !methods.includes(customer.paymentMethod) ? customer.paymentMethod : ""} disabled={locked} />
        </label>
      ) : null}
      {selected ? (
        <Alert tone="info">
          Current list price for {selected.name} is {formatMoney(selected.listPriceCents, selected.listCurrency)}. The
          invoice uses the actual amount and currency entered above, not this list price.
        </Alert>
      ) : null}
      {duplicates.length ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
          <p className="font-medium">Possible duplicates</p>
          <ul className="mt-2 space-y-1">
            {duplicates.map((hit) => (
              <li key={`${hit.id}-${hit.reason}`}>
                <a className="font-medium underline" href={`/customers/${hit.id}`}>
                  {hit.customerId} · {hit.fullName}
                </a>{" "}
                — {hit.reason}
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2">
            <input type="checkbox" checked={acknowledge} onChange={(event) => setAcknowledge(event.target.checked)} />
            <span>I reviewed these records and still want to save this as a separate customer.</span>
          </label>
        </div>
      ) : null}
      <div className="flex gap-3">
        <button className={primaryButton} disabled={busy || (duplicates.length > 0 && !acknowledge)}>
          {busy ? "Saving…" : mode === "create" ? "Save customer" : "Save changes"}
        </button>
        <a className={secondaryButton} href={customer ? `/customers/${customer.id}` : "/customers"}>
          Cancel
        </a>
      </div>
    </form>
  );
}
