import { PageHeader, secondaryButton } from "@/components/ui";
import { browserMode } from "@/lib/browser-mode";
import { centsToAmount, formatMoney } from "@/lib/format";
import { listHnb } from "@/lib/invoices";
import type { Currency } from "@/lib/types";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function HnbPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (browserMode()) return null;
  const params = await searchParams;
  const from = one(params.from) ?? "";
  const to = one(params.to) ?? "";
  const currency = one(params.currency) ?? "";
  const invoices = await listHnb({ from, to, currency });
  const totals = new Map<Currency, { count: number; cents: number }>();
  for (const invoice of invoices) {
    const current = totals.get(invoice.currency) ?? { count: 0, cents: 0 };
    current.count += 1;
    current.cents += invoice.amountCents;
    totals.set(invoice.currency, current);
  }
  const download = new URLSearchParams();
  if (from) download.set("from", from);
  if (to) download.set("to", to);
  if (currency) download.set("currency", currency);

  return (
    <div>
      <PageHeader
        title="HNB submission report"
        description="Issued invoices only. Totals are grouped by currency and are not added together."
        action={
          <a className={secondaryButton} href={`/api/reports/hnb?${download.toString()}`}>
            Download Excel
          </a>
        }
      />
      <form className="mb-4 grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-4" action="/reports/hnb">
        <label className="text-sm">
          Payment date from
          <input className="mt-1 w-full rounded-md border border-line px-3 py-2" type="date" name="from" defaultValue={from} />
        </label>
        <label className="text-sm">
          Payment date to
          <input className="mt-1 w-full rounded-md border border-line px-3 py-2" type="date" name="to" defaultValue={to} />
        </label>
        <label className="text-sm">
          Currency
          <select className="mt-1 w-full rounded-md border border-line px-3 py-2" name="currency" defaultValue={currency}>
            <option value="">Both</option>
            <option value="LKR">LKR</option>
            <option value="USD">USD</option>
          </select>
        </label>
        <button className="self-end rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white">Apply</button>
      </form>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Total invoices</p>
          <p className="mt-1 text-2xl font-semibold">{invoices.length}</p>
        </div>
        {(["LKR", "USD"] as Currency[]).map((code) => {
          const total = totals.get(code) ?? { count: 0, cents: 0 };
          return (
            <div key={code} className="rounded-lg border border-line bg-white p-4">
              <p className="text-sm text-muted">Total {code}</p>
              <p className="mt-1 text-2xl font-semibold">{formatMoney(total.cents, code)}</p>
              <p className="text-xs text-muted">
                {total.count} invoices · {centsToAmount(total.cents).toFixed(2)}
              </p>
            </div>
          );
        })}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">Invoice number</th>
              <th className="px-3 py-2">Customer ID</th>
              <th className="px-3 py-2">Customer name</th>
              <th className="px-3 py-2">Payment date</th>
              <th className="px-3 py-2">Subscription package</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Currency</th>
              <th className="px-3 py-2">Payment method</th>
              <th className="px-3 py-2">Payment reference</th>
              <th className="px-3 py-2">Verification</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 ? (
              <tr>
                <td className="px-3 py-8 text-muted" colSpan={10}>
                  No issued invoices match this report.
                </td>
              </tr>
            ) : null}
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-line">
                <td className="px-3 py-2">{invoice.invoiceNumber}</td>
                <td className="px-3 py-2">{invoice.customerId}</td>
                <td className="px-3 py-2">{invoice.customerName}</td>
                <td className="px-3 py-2">{invoice.paymentDate}</td>
                <td className="px-3 py-2">{invoice.subscriptionName}</td>
                <td className="px-3 py-2">{centsToAmount(invoice.amountCents).toFixed(2)}</td>
                <td className="px-3 py-2">{invoice.currency}</td>
                <td className="px-3 py-2">{invoice.paymentMethod}</td>
                <td className="px-3 py-2">{invoice.paymentReference}</td>
                <td className="px-3 py-2">{invoice.verificationStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
