import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader, StatusBadge } from "@/components/ui";
import { formatDisplayDate, formatMoney } from "@/lib/format";
import { getDashboard } from "@/lib/stats";
import type { Currency } from "@/lib/types";

function moneyLines(totals: { currency: Currency; cents: number }[], empty = "No amounts yet") {
  const currencies: Currency[] = ["LKR", "USD"];
  const present = currencies
    .map((currency) => totals.find((total) => total.currency === currency))
    .filter((total) => total && total.cents > 0);
  if (present.length === 0) return <p className="mt-2 text-lg font-semibold">{empty}</p>;
  return (
    <div className="mt-2 space-y-1">
      {present.map((total) => (
        <p key={total!.currency} className="text-lg font-semibold">
          {formatMoney(total!.cents, total!.currency)}
        </p>
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  if (browserMode()) return null;
  const stats = await getDashboard();
  const monthly = stats.packages.find((pkg) => pkg.code === "monthly")?.customers ?? 0;
  const yearly = stats.packages.find((pkg) => pkg.code === "yearly")?.customers ?? 0;
  const cards = [
    { label: "Customers imported", value: String(stats.customers), href: "/customers" },
    { label: "Invoices generated", value: String(stats.invoices), href: "/invoices" },
    { label: "Verified payments", value: String(stats.verified), href: "/customers?status=verified" },
    { label: "Pending verification", value: String(stats.pending), href: "/customers?status=pending" },
    { label: "Monthly subscriptions", value: String(monthly), href: "/customers?package=monthly" },
    { label: "Yearly subscriptions", value: String(yearly), href: "/customers?package=yearly" },
  ];

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Counts come from customer and invoice records stored on this computer. Invoice totals are split by currency and use the actual verified amounts."
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <Link key={card.label} href={card.href} className="rounded-lg border border-line bg-white p-4 hover:border-pine">
            <p className="text-sm text-muted">{card.label}</p>
            <p className="mt-2 text-3xl font-semibold">{card.value}</p>
          </Link>
        ))}
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Issued invoice value</p>
          {moneyLines(stats.invoiceTotals)}
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Verified payment value</p>
          {moneyLines(stats.verifiedTotals)}
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Longer subscriptions</p>
          <p className="mt-2 text-sm">
            2 Years: {stats.packages.find((pkg) => pkg.code === "2years")?.customers ?? 0}
          </p>
          <p className="text-sm">3 Years: {stats.packages.find((pkg) => pkg.code === "3years")?.customers ?? 0}</p>
          {stats.duplicateGroups > 0 ? (
            <Link href="/customers#duplicates" className="mt-3 block text-sm font-medium text-pine underline">
              {stats.duplicateGroups} possible duplicate groups
            </Link>
          ) : (
            <p className="mt-3 text-sm text-muted">No duplicate mobile numbers or emails.</p>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-white">
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-semibold">Pending verification</h2>
            <Link href="/customers?status=pending" className="text-sm font-medium text-pine underline">
              View all
            </Link>
          </div>
          <ul>
            {stats.pendingRows.length === 0 ? <li className="px-4 py-6 text-sm text-muted">Nothing is waiting.</li> : null}
            {stats.pendingRows.map((row) => (
              <li key={row.id} className="border-t border-line px-4 py-3 text-sm">
                <Link href={`/customers/${row.id}`} className="font-medium hover:underline">
                  {row.fullName}
                </Link>
                <span className="block text-muted">
                  {row.customerId} · {formatDisplayDate(row.paymentDate)} · {formatMoney(row.amountCents, row.currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg border border-line bg-white">
          <div className="flex items-center justify-between px-4 py-3">
            <h2 className="font-semibold">Recent invoices</h2>
            <Link href="/invoices" className="text-sm font-medium text-pine underline">
              View all
            </Link>
          </div>
          <ul>
            {stats.recentInvoices.length === 0 ? (
              <li className="px-4 py-6 text-sm text-muted">No invoices have been generated.</li>
            ) : null}
            {stats.recentInvoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
                <div>
                  <Link href={`/invoices/${invoice.id}`} className="font-medium hover:underline">
                    {invoice.invoiceNumber}
                  </Link>
                  <span className="block text-muted">
                    {invoice.customerName} · {formatDisplayDate(invoice.documentDate)}
                  </span>
                </div>
                <div className="text-right">
                  <p>{formatMoney(invoice.amountCents, invoice.currency)}</p>
                  <StatusBadge status={invoice.status} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
