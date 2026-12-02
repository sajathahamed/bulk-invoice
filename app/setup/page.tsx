import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth-forms";
import { hasUsers } from "@/lib/auth";

export default async function SetupPage() {
  if (await hasUsers()) redirect("/login");
  return <SetupForm />;
}
