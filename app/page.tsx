import { redirect } from "next/navigation";
import { BrowserEntry } from "@/components/browser-app";
import { getCurrentUser, hasUsers } from "@/lib/auth";
import { browserMode } from "@/lib/browser-mode";

export default async function Home() {
  if (browserMode()) return <BrowserEntry />;
  if (!(await hasUsers())) redirect("/setup");
  const user = await getCurrentUser();
  redirect(user ? "/dashboard" : "/login");
}
