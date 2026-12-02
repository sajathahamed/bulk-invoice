"use client";

import { useMemo, useState } from "react";
import { InvoiceSheet } from "@/components/invoice-sheet";
import { Alert, primaryButton, secondaryButton } from "@/components/ui";
import { MAX_BULK } from "@/lib/company";
import { formatDisplayDate, formatMoney } from "@/lib/format";
import type { BlockedRecord, CustomerRecord, GeneratedInvoice, InvoicePreview, PackageRecord } from "@/lib/types";

function downloadBlob(bytes: Blob, filename: string) {
  const url = URL.createObjectURL(bytes);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function filenameFrom(response: Response, fallback: string) {
  const header = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] || fallback;
}

export function BulkGenerator({ customers, packages }: { customers: CustomerRecord[]; packages: PackageRecord[] }) {
  const packageName = useMemo(() => new Map(packages.map((pkg) => [pkg.code, pkg])), [packages]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [preview, setPreview] = useState<{ ready: InvoicePreview[]; blocked: BlockedRecord[] } | null>(null);
  const [result, setResult] = useState<{ invoices: GeneratedInvoice[]; blocked: BlockedRecord[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filtered = customers.filter((customer) => {
    const haystack = `${customer.customerId} ${customer.fullName} ${customer.mobile}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  function toggle(id: string) {
    setPreview(null);
    setResult(null);
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= MAX_BULK) {
        setNotice(`You can generate ${MAX_BULK} invoices in one batch.`);
        return current;
      }
      return [...current, id];
    });
  }

  function selectVisible() {
    setPreview(null);
    setResult(null);
    setSelected((current) => {
      const next = new Set(current);
      for (const customer of filtered) {
        if (next.size >= MAX_BULK) break;
        next.add(customer.id);
      }
      if (filtered.length > MAX_BULK) setNotice(`Selected the first ${MAX_BULK} visible records.`);
      return [...next];
    });
  }

  async function runPreview() {
    setBusy(true);
    setError(null);
    setResult(null);
    const response = await fetch("/api/invoices/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selected }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      ready?: InvoicePreview[];
      blocked?: BlockedRecord[];
    };
    setBusy(false);
    if (!response.ok && !data.ready) {
      setError(data.error ?? "The preview could not be prepared.");
      return;
    }
    setPreview({ ready: data.ready ?? [], blocked: data.blocked ?? [] });
  }

  async function generate() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    const response = await fetch("/api/invoices/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: preview.ready.map((item) => item.customerRowId) }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      invoices?: GeneratedInvoice[];
      blocked?: BlockedRecord[];
    };
    setBusy(false);
    if (!data.invoices?.length) {
      setError(data.error ?? "No invoices were generated.");
      setPreview({ ready: [], blocked: data.blocked ?? preview.blocked });
      return;
    }
    setResult({ invoices: data.invoices, blocked: data.blocked ?? [] });
    setPreview(null);
    setSelected([]);
  }

  async function downloadZip() {
    if (!result) return;
    const response = await fetch("/api/invoices/zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: result.invoices.map((invoice) => invoice.id) }),
    });
    if (!response.ok) {
      setError("The ZIP file could not be created.");
      return;
    }
    downloadBlob(await response.blob(), filenameFrom(response, "WE4U-invoices.zip"));
  }

  async function downloadRegister(ids?: string[]) {
    const response = await fetch("/api/invoices/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) {
      setError("The invoice register could not be created.");
      return;
    }
    downloadBlob(await response.blob(), filenameFrom(response, "WE4U-invoice-register.xlsx"));
  }

  function downloadErrors(blocked: BlockedRecord[]) {
    const lines = [["Customer ID", "Customer name", "Reasons"]];
    for (const item of blocked) lines.push([item.customerId, item.customerName, item.reasons.join("; ")]);
    const csv = lines.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n");
    downloadBlob(new Blob([csv], { type: "text/csv" }), "invoice-error-report.csv");
  }

  if (customers.length === 0) {
    return (
      <Alert tone="info">
        There are no verified customers waiting for an invoice. Import or add the customer, then verify the actual payment
        before generating an invoice.
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}
      <div className="rounded-lg border border-line bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            className="w-full rounded-md border border-line px-3 py-2 text-sm"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, mobile number or customer ID"
          />
          <button className={secondaryButton} onClick={selectVisible}>
            Select visible
          </button>
          <button className={secondaryButton} onClick={() => { setSelected([]); setPreview(null); setResult(null); }}>
            Clear
          </button>
        </div>
        <p className="mt-3 text-sm text-muted">
          {selected.length} selected. Maximum {MAX_BULK} invoices per batch. {customers.length} verified records are waiting.
        </p>
        <div className="mt-3 max-h-[28rem] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="sticky top-0 bg-pine-soft text-xs uppercase text-pine">
              <tr>
                <th className="px-3 py-2"></th>
                <th className="px-3 py-2">Customer</th>
                <th className="px-3 py-2">Package</th>
                <th className="px-3 py-2">Payment date</th>
                <th className="px-3 py-2">Actual amount</th>
                <th className="px-3 py-2">Reference</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((customer) => (
                <tr key={customer.id} className="border-b border-line">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(customer.id)}
                      onChange={() => toggle(customer.id)}
                      aria-label={`Select ${customer.fullName}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <span className="font-medium">{customer.fullName}</span>
                    <span className="block text-xs text-muted">{customer.customerId}</span>
                  </td>
                  <td className="px-3 py-2">{packageName.get(customer.subscriptionCode)?.name}</td>
                  <td className="px-3 py-2">{formatDisplayDate(customer.paymentDate)}</td>
                  <td className="px-3 py-2">{formatMoney(customer.amountCents, customer.currency)}</td>
                  <td className="px-3 py-2">{customer.paymentReference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className={`${primaryButton} mt-4`} disabled={busy || selected.length === 0} onClick={runPreview}>
          {busy ? "Checking…" : "Preview invoices"}
        </button>
      </div>

      {preview ? (
        <div className="space-y-4">
          <Alert tone="info">
            {preview.ready.length} invoices can be generated. {preview.blocked.length} records will be left out. The
            preparation date is set to today in Sri Lanka when you generate them.
          </Alert>
          {preview.blocked.length ? (
            <div className="rounded-lg border border-line bg-white p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">Records that cannot be invoiced</h2>
                <button className={secondaryButton} onClick={() => downloadErrors(preview.blocked)}>
                  Download error report
                </button>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {preview.blocked.map((item) => (
                  <li key={item.customerRowId}>
                    <span className="font-medium">
                      {item.customerId} · {item.customerName}
                    </span>
                    <span className="block text-muted">{item.reasons.join(" ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="grid gap-4">
            {preview.ready.slice(0, 3).map((item) => (
              <InvoiceSheet
                key={item.customerRowId}
                {...item}
                verificationStatus="Verified"
                status="preview"
              />
            ))}
            {preview.ready.length > 3 ? (
              <p className="text-sm text-muted">
                Showing 3 of {preview.ready.length} previews. Every invoice in the batch uses the same layout and that
                customer&apos;s verified payment.
              </p>
            ) : null}
          </div>
          <button className={primaryButton} disabled={busy || preview.ready.length === 0} onClick={generate}>
            {busy ? "Generating…" : `Generate ${preview.ready.length} invoices`}
          </button>
        </div>
      ) : null}

      {result ? (
        <div className="space-y-4">
          <Alert tone="success">{result.invoices.length} reconstructed invoices were created.</Alert>
          <div className="flex flex-wrap gap-3">
            <button className={primaryButton} onClick={downloadZip}>
              Download all as ZIP
            </button>
            <button className={secondaryButton} onClick={() => downloadRegister(result.invoices.map((invoice) => invoice.id))}>
              Download this batch register
            </button>
            <button className={secondaryButton} onClick={() => downloadRegister()}>
              Download full register
            </button>
            {result.blocked.length ? (
              <button className={secondaryButton} onClick={() => downloadErrors(result.blocked)}>
                Download error report
              </button>
            ) : null}
          </div>
          <div className="overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-pine-soft text-xs uppercase text-pine">
                <tr>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Payment date</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">PDF</th>
                </tr>
              </thead>
              <tbody>
                {result.invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-b border-line">
                    <td className="px-3 py-2 font-medium">{invoice.invoiceNumber}</td>
                    <td className="px-3 py-2">
                      {invoice.customerName}
                      <span className="block text-xs text-muted">{invoice.customerId}</span>
                    </td>
                    <td className="px-3 py-2">{formatDisplayDate(invoice.paymentDate)}</td>
                    <td className="px-3 py-2">{formatMoney(invoice.amountCents, invoice.currency)}</td>
                    <td className="px-3 py-2">
                      <a className="font-medium text-pine underline" href={`/api/invoices/${invoice.id}/pdf`}>
                        Download PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
