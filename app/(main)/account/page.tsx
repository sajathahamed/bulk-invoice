import { LogoForm, PasswordForm } from "@/components/record-actions";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader } from "@/components/ui";
import { hasCustomLogo } from "@/lib/branding";

export default async function AccountPage() {
  if (browserMode()) return null;
  return (
    <div>
      <PageHeader
        title="Account"
        description="Customer records, invoices and the logo stay in the data folder on this computer. Back that folder up, and do not publish it."
      />
      <div className="grid gap-4">
        {(await hasCustomLogo()) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/api/branding/logo" alt="Current company logo" className="h-16 w-16 rounded-lg border border-line bg-white object-contain" />
        ) : null}
        <LogoForm />
        <PasswordForm />
      </div>
    </div>
  );
}
