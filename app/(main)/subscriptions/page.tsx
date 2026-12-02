import { PackageEditor } from "@/components/package-editor";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader } from "@/components/ui";
import { listPackages } from "@/lib/customers";

export default async function SubscriptionsPage() {
  if (browserMode()) return null;
  return (
    <div>
      <PageHeader
        title="Subscriptions"
        description="These are list prices only. An invoice always prints the actual amount and currency recorded for that customer."
      />
      <PackageEditor packages={await listPackages()} />
    </div>
  );
}
