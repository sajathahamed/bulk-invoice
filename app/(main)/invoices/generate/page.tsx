import { BulkGenerator } from "@/components/bulk-generator";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader } from "@/components/ui";
import { RECONSTRUCTED_LABEL, RECONSTRUCTION_NOTE } from "@/lib/company";
import { listInvoiceableCustomers, listPackages } from "@/lib/customers";

export default async function GeneratePage() {
  if (browserMode()) return null;
  const customers = await listInvoiceableCustomers();
  const packages = await listPackages();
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
      <BulkGenerator customers={customers} packages={packages} />
    </div>
  );
}
