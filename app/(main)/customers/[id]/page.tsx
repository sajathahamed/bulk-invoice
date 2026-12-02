import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { notFound } from "next/navigation";
import { CustomerForm } from "@/components/customer-form";
import { DeleteCustomer } from "@/components/record-actions";
import { VerifyPanel } from "@/components/verify-panel";
import { PageHeader, StatusBadge, secondaryButton } from "@/components/ui";
import { findDuplicateHits, getCustomer, getIssuedInvoiceNumber, listPackages } from "@/lib/customers";
import { formatDateTime, formatDisplayDate, formatMoney } from "@/lib/format";
import { listInvoicesForCustomer } from "@/lib/invoices";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  if (browserMode()) return null;
  const { id } = await params;
  const customer = await getCustomer(id);
  if (!customer) notFound();
  const packages = await listPackages();
  const pkg = packages.find((item) => item.code === customer.subscriptionCode);
  const issued = await getIssuedInvoiceNumber(customer.id);
  const invoices = await listInvoicesForCustomer(customer.id);
  const duplicates = (
    await findDuplicateHits({ ...customer, amountCents: customer.amountCents }, customer.id)
  ).filter((hit) => hit.reason !== "Same customer ID");

  return (
    <div className="space-y-6">
      <PageHeader
        title={customer.fullName}
        description={`Customer ID ${customer.customerId}`}
        action={<StatusBadge status={customer.verificationStatus} />}
      />
      <section className="grid gap-3 rounded-lg border border-line bg-white p-5 sm:grid-cols-2">
        <p className="text-sm"><span className="text-muted">Mobile</span><br />{customer.mobile}</p>
        <p className="text-sm"><span className="text-muted">Email</span><br />{customer.email}</p>
        <p className="text-sm"><span className="text-muted">Subscription</span><br />{pkg?.name} · {pkg?.durationLabel}</p>
        <p className="text-sm"><span className="text-muted">Original payment date</span><br />{formatDisplayDate(customer.paymentDate)}</p>
        <p className="text-sm"><span className="text-muted">Actual amount</span><br />{formatMoney(customer.amountCents, customer.currency)}</p>
        <p className="text-sm"><span className="text-muted">List price (not used on the invoice)</span><br />{pkg ? formatMoney(pkg.listPriceCents, pkg.listCurrency) : "—"}</p>
        <p className="text-sm"><span className="text-muted">Payment method</span><br />{customer.paymentMethod}</p>
        <p className="text-sm"><span className="text-muted">Payment reference</span><br />{customer.paymentReference}</p>
        {customer.verifiedAt ? (
          <p className="text-sm sm:col-span-2">
            <span className="text-muted">Verified</span><br />
            {formatDateTime(customer.verifiedAt)} by {customer.verifiedByName}
          </p>
        ) : null}
      </section>
      {duplicates.length ? (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
          <h2 className="font-semibold">Possible duplicates</h2>
          <ul className="mt-2">
            {duplicates.map((hit) => (
              <li key={`${hit.id}-${hit.reason}`}>
                <Link className="underline" href={`/customers/${hit.id}`}>
                  {hit.customerId} · {hit.fullName}
                </Link>{" "}
                — {hit.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {invoices.length ? (
        <section className="rounded-lg border border-line bg-white p-5">
          <h2 className="font-semibold">Invoices</h2>
          <ul className="mt-2 text-sm">
            {invoices.map((invoice) => (
              <li key={invoice.id}>
                <Link className="underline" href={`/invoices/${invoice.id}`}>
                  {invoice.invoiceNumber}
                </Link>{" "}
                · {invoice.status} · {formatMoney(invoice.amountCents, invoice.currency)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <VerifyPanel customer={customer} locked={Boolean(issued)} />
      <div>
        <h2 className="mb-3 text-lg font-semibold">Edit record</h2>
        <CustomerForm mode="edit" packages={packages} customer={customer} lockedInvoiceNumber={issued} />
      </div>
      {invoices.length === 0 ? <DeleteCustomer id={customer.id} customerId={customer.customerId} /> : null}
      <Link className={secondaryButton} href="/customers">
        Back to customers
      </Link>
    </div>
  );
}
