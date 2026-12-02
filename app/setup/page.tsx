import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth-forms";
import { BrowserSetup } from "@/components/browser-app";
import { hasUsers } from "@/lib/auth";
import { browserMode } from "@/lib/browser-mode";

export default async function SetupPage() {
  if (browserMode()) return <BrowserSetup />;
  if (await hasUsers()) redirect("/login");
  return <SetupForm />;
}
