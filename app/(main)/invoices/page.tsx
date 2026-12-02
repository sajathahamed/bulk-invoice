import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader, StatusBadge, secondaryButton } from "@/components/ui";
import { formatDisplayDate, formatMoney } from "@/lib/format";
import { listInvoices } from "@/lib/invoices";

export default async function InvoicesPage() {
  if (browserMode()) return null;
  const invoices = await listInvoices();
  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Each document is a reconstructed copy. The preparation date and the original payment date are stored separately."
        action={
          <div className="flex gap-2">
            <a className={secondaryButton} href="/api/invoices/register">
              Download full register
            </a>
            <Link className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href="/invoices/generate">
              Generate invoices
            </Link>
          </div>
        }
      />
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Customer</th>
              <th className="px-3 py-2">Prepared</th>
              <th className="px-3 py-2">Payment date</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 ? (
              <tr>
                <td className="px-3 py-8 text-muted" colSpan={6}>
                  No invoices yet.
                </td>
              </tr>
            ) : null}
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-line">
                <td className="px-3 py-3">
                  <Link className="font-medium hover:underline" href={`/invoices/${invoice.id}`}>
                    {invoice.invoiceNumber}
                  </Link>
                </td>
                <td className="px-3 py-3">
                  {invoice.customerName}
                  <span className="block text-xs text-muted">{invoice.customerId}</span>
                </td>
                <td className="px-3 py-3">{formatDisplayDate(invoice.documentDate)}</td>
                <td className="px-3 py-3">{formatDisplayDate(invoice.paymentDate)}</td>
                <td className="px-3 py-3">{formatMoney(invoice.amountCents, invoice.currency)}</td>
                <td className="px-3 py-3">
                  <StatusBadge status={invoice.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
