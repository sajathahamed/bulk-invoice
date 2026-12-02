import { BulkGenerator } from "@/components/bulk-generator";
import { PageHeader } from "@/components/ui";
import { RECONSTRUCTED_LABEL, RECONSTRUCTION_NOTE } from "@/lib/company";
import { listInvoiceableCustomers, listPackages } from "@/lib/customers";

export default function GeneratePage() {
  return (
    <div>
      <PageHeader
        title="Generate invoices"
        description="Select up to 100 verified customers. Each invoice is a separate PDF. Nothing is created until you confirm the preview."
      />
      <div className="mb-4 rounded-lg border border-danger/20 bg-red-50 px-4 py-3 text-sm text-danger">
        <p className="font-semibold">{RECONSTRUCTED_LABEL}</p>
        <p className="mt-1">{RECONSTRUCTION_NOTE}</p>
      </div>
      <BulkGenerator customers={listInvoiceableCustomers()} packages={listPackages()} />
    </div>
  );
}
