import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { BrowserLogin } from "@/components/browser-app";
import { getCurrentUser, hasUsers } from "@/lib/auth";
import { browserMode } from "@/lib/browser-mode";

export default async function LoginPage() {
  if (browserMode()) return <BrowserLogin />;
  if (!(await hasUsers())) redirect("/setup");
  if (await getCurrentUser()) redirect("/dashboard");
  return <LoginForm />;
}
