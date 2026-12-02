import { redirect } from "next/navigation";
import { BrowserApp } from "@/components/browser-app";
import { Shell } from "@/components/shell";
import { getCurrentUser, hasUsers } from "@/lib/auth";
import { hasCustomLogo } from "@/lib/branding";
import { browserMode } from "@/lib/browser-mode";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  if (browserMode()) return <BrowserApp />;
  if (!(await hasUsers())) redirect("/setup");
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <Shell user={{ displayName: user.displayName, username: user.username }} hasLogo={await hasCustomLogo()}>
      {children}
    </Shell>
  );
}
