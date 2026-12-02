import { COMPANY, RECONSTRUCTED_LABEL, RECONSTRUCTION_NOTE } from "@/lib/company";
import { formatDisplayDate, formatMoney } from "@/lib/format";
import type { Currency } from "@/lib/types";

export function InvoiceSheet({
  invoiceNumber,
  documentDate,
  customerName,
  customerId,
  mobile,
  email,
  description,
  subscriptionName,
  durationLabel,
  paymentDate,
  amountCents,
  currency,
  paymentMethod,
  paymentReference,
  verificationStatus,
  status = "preview",
}: {
  invoiceNumber?: string;
  documentDate?: string;
  customerName: string;
  customerId: string;
  mobile: string;
  email: string;
  description: string;
  subscriptionName: string;
  durationLabel: string;
  paymentDate: string;
  amountCents: number;
  currency: Currency;
  paymentMethod: string;
  paymentReference: string;
  verificationStatus: string;
  status?: "issued" | "void" | "preview";
}) {
  return (
    <article className="relative overflow-hidden rounded-lg border border-line bg-white shadow-sm">
      <div className="bg-pine px-5 py-4 text-white">
        <p className="text-lg font-semibold">{COMPANY.legalName}</p>
        <p className="text-xs text-white/80">{COMPANY.business}</p>
        <p className="text-xs text-white/80">
          {COMPANY.websiteLabel} · {COMPANY.country}
        </p>
      </div>
      <div className="border-b border-danger/30 bg-red-50 px-5 py-3">
        <p className="text-sm font-bold tracking-wide text-danger">{RECONSTRUCTED_LABEL}</p>
      </div>
      {status === "void" ? (
        <p className="bg-slate-100 px-5 py-2 text-sm font-semibold tracking-widest text-slate-700">VOID</p>
      ) : null}
      <div className="grid gap-4 px-5 py-4 sm:grid-cols-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Invoice number</p>
          <p className="font-semibold">{invoiceNumber ?? "Assigned on generation"}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Document preparation date</p>
          <p className="font-semibold">{documentDate ? formatDisplayDate(documentDate) : "Assigned on generation"}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">Original payment date</p>
          <p className="font-semibold">{formatDisplayDate(paymentDate)}</p>
        </div>
      </div>
      <div className="mx-5 rounded-md bg-pine-soft px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-pine">Customer</p>
        <p className="mt-1 text-base font-semibold">{customerName}</p>
        <p className="text-sm">Customer ID {customerId}</p>
        <p className="text-sm text-muted">
          {mobile} · {email}
        </p>
      </div>
      <div className="px-5 py-4">
        <table className="w-full text-left text-sm">
          <thead className="bg-pine text-white">
            <tr>
              <th className="px-3 py-2 font-semibold">Description</th>
              <th className="px-3 py-2 font-semibold">Duration</th>
              <th className="px-3 py-2 font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="px-3 py-3">
                {description}
                <span className="block text-muted">{subscriptionName}</span>
              </td>
              <td className="px-3 py-3">{durationLabel}</td>
              <td className="px-3 py-3 font-semibold">{formatMoney(amountCents, currency)}</td>
            </tr>
          </tbody>
        </table>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Payment method</dt>
            <dd className="font-medium">{paymentMethod}</dd>
          </div>
          <div>
            <dt className="text-muted">Payment reference</dt>
            <dd className="font-medium">{paymentReference}</dd>
          </div>
          <div>
            <dt className="text-muted">Payment verification</dt>
            <dd className="font-medium">{verificationStatus}</dd>
          </div>
          <div>
            <dt className="text-muted">Currency</dt>
            <dd className="font-medium">{currency}</dd>
          </div>
        </dl>
      </div>
      <p className="border-t border-line px-5 py-4 text-sm text-ink">{RECONSTRUCTION_NOTE}</p>
    </article>
  );
}
