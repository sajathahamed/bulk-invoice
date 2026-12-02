import { CustomerForm } from "@/components/customer-form";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader } from "@/components/ui";
import { listPackages } from "@/lib/customers";

export default async function NewCustomerPage() {
  if (browserMode()) return null;
  return (
    <div>
      <PageHeader
        title="Add customer"
        description="Enter the details from the existing customer and payment record. The payment is saved as pending until you verify it."
      />
      <CustomerForm mode="create" packages={await listPackages()} />
    </div>
  );
}
