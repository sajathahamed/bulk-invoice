import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { getCurrentUser, hasUsers } from "@/lib/auth";
import { hasCustomLogo } from "@/lib/branding";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  if (!(await hasUsers())) redirect("/setup");
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <Shell user={{ displayName: user.displayName, username: user.username }} hasLogo={await hasCustomLogo()}>
      {children}
    </Shell>
  );
}
