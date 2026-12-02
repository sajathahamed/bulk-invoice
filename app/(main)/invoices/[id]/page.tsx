import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { notFound } from "next/navigation";
import { InvoiceSheet } from "@/components/invoice-sheet";
import { VoidPanel } from "@/components/record-actions";
import { PageHeader, secondaryButton } from "@/components/ui";
import { getInvoice } from "@/lib/invoices";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  if (browserMode()) return null;
  const { id } = await params;
  const invoice = await getInvoice(id);
  if (!invoice) notFound();
  return (
    <div className="space-y-6">
      <PageHeader
        title={invoice.invoiceNumber}
        description={`Prepared ${invoice.documentDate}. Original payment date ${invoice.paymentDate}.`}
        action={
          <a className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href={`/api/invoices/${invoice.id}/pdf`}>
            Download PDF
          </a>
        }
      />
      <InvoiceSheet
        invoiceNumber={invoice.invoiceNumber}
        documentDate={invoice.documentDate}
        customerName={invoice.customerName}
        customerId={invoice.customerId}
        mobile={invoice.mobile}
        email={invoice.email}
        description={invoice.description}
        subscriptionName={invoice.subscriptionName}
        durationLabel={invoice.durationLabel}
        paymentDate={invoice.paymentDate}
        amountCents={invoice.amountCents}
        currency={invoice.currency}
        paymentMethod={invoice.paymentMethod}
        paymentReference={invoice.paymentReference}
        verificationStatus={invoice.verificationStatus}
        status={invoice.status}
      />
      {invoice.status === "void" ? (
        <p className="rounded-lg border border-line bg-white px-4 py-3 text-sm">Void reason: {invoice.voidReason}</p>
      ) : (
        <VoidPanel invoiceId={invoice.id} />
      )}
      <Link className={secondaryButton} href={`/customers/${invoice.customerRowId}`}>
        View customer
      </Link>
    </div>
  );
}
