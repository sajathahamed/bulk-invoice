import { CustomerForm } from "@/components/customer-form";
import { PageHeader } from "@/components/ui";
import { listPackages } from "@/lib/customers";

export default async function NewCustomerPage() {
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
