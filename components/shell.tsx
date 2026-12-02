"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { COMPANY } from "@/lib/company";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/customers", label: "Customers" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/invoices", label: "Invoices" },
  { href: "/invoices/generate", label: "Generate invoices" },
  { href: "/reports/hnb", label: "HNB report" },
  { href: "/audit", label: "Audit log" },
];

function active(pathname: string, href: string) {
  if (href === "/invoices") {
    return pathname === "/invoices" || /^\/invoices\/(?!generate$).+/.test(pathname);
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Shell({
  user,
  hasLogo,
  logoSrc,
  children,
}: {
  user: { displayName: string; username: string };
  hasLogo: boolean;
  logoSrc?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
      {links.map((link) => {
        const current = active(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={() => setOpen(false)}
            className={`rounded-md px-3 py-2 text-sm font-medium ${current ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"}`}
            aria-current={current ? "page" : undefined}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-pine-dark text-white lg:flex">
        <div className="flex items-center gap-3 px-4 py-5">
          {hasLogo ? (
            // User-supplied company logo is served only to signed-in administrators.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoSrc ?? "/api/branding/logo"} alt="" className="h-10 w-10 rounded-lg bg-white object-contain" />
          ) : (
            <Logo />
          )}
          <div>
            <p className="text-sm font-semibold leading-tight">{COMPANY.shortName}</p>
            <p className="text-xs text-white/70">Invoice Management</p>
          </div>
        </div>
        {nav}
        <div className="border-t border-white/10 px-4 py-4 text-xs text-white/70">
          <p>{COMPANY.legalName}</p>
          <a className="underline" href={COMPANY.website} target="_blank" rel="noreferrer">
            {COMPANY.websiteLabel}
          </a>
        </div>
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-pine-dark/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-pine-dark text-white">
            <div className="flex items-center gap-3 px-4 py-5">
              <Logo />
              <p className="text-sm font-semibold">{COMPANY.shortName}</p>
            </div>
            {nav}
          </div>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-white/95 px-4 py-3 backdrop-blur sm:px-8">
          <button className="rounded-md border border-line px-3 py-1.5 text-sm font-medium lg:hidden" onClick={() => setOpen(true)}>
            Menu
          </button>
          <p className="hidden text-sm text-muted lg:block">{COMPANY.legalName}</p>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/account" className="text-right">
              <span className="block font-medium text-ink">{user.displayName}</span>
              <span className="block text-xs text-muted">{user.username}</span>
            </Link>
            <button className="rounded-md border border-line px-3 py-1.5 font-medium" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>
        <main className="px-4 py-6 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
