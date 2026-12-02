import { ImportPanel } from "@/components/import-panel";
import { PageHeader } from "@/components/ui";
import { browserMode } from "@/lib/browser-mode";

export default function ImportPage() {
  if (browserMode()) return null;
  return (
    <div>
      <PageHeader
        title="Import customers"
        description="Use the template. Subscription type is Monthly, Yearly, 2 Years or 3 Years. Dates can be YYYY-MM-DD or DD/MM/YYYY. Currency and the actual amount paid are both required. Imported payments are not verified."
      />
      <ImportPanel />
    </div>
  );
}
