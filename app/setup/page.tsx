import { redirect } from "next/navigation";
import { SetupForm } from "@/components/auth-forms";
import { hasUsers } from "@/lib/auth";

export default function SetupPage() {
  if (hasUsers()) redirect("/login");
  return <SetupForm />;
}
