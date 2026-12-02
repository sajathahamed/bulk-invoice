import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { getCurrentUser, hasUsers } from "@/lib/auth";

export default async function LoginPage() {
  if (!(await hasUsers())) redirect("/setup");
  if (await getCurrentUser()) redirect("/dashboard");
  return <LoginForm />;
}
