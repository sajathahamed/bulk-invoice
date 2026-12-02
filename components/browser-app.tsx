"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { LoginForm, SetupForm } from "@/components/auth-forms";
import { BulkGenerator } from "@/components/bulk-generator";
import { CustomerForm } from "@/components/customer-form";
import { ImportPanel } from "@/components/import-panel";
import { InvoiceSheet } from "@/components/invoice-sheet";
import { PackageEditor } from "@/components/package-editor";
import { DeleteCustomer, LogoForm, PasswordForm, VoidPanel } from "@/components/record-actions";
import { Shell } from "@/components/shell";
import { PageHeader, StatusBadge, secondaryButton } from "@/components/ui";
import { VerifyPanel } from "@/components/verify-panel";
import { browserMode } from "@/lib/browser-mode";
import {
  browserAudit,
  browserCustomer,
  browserCustomers,
  browserDashboard,
  browserGate,
  browserHnb,
  browserInvoice,
  browserInvoiceable,
  browserInvoices,
  browserPackages,
  handleBrowserApi,
} from "@/lib/browser-store";
import { RECONSTRUCTED_LABEL, RECONSTRUCTION_NOTE } from "@/lib/company";
import { centsToAmount, formatDateTime, formatDisplayDate, formatMoney } from "@/lib/format";
import type { Currency } from "@/lib/types";

export function BrowserBridge() {
  useEffect(() => {
    if (!browserMode()) return;
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const path = raw.startsWith("/") ? raw : new URL(raw).pathname + new URL(raw).search;
      if (path.startsWith("/api/")) return handleBrowserApi(path, init);
      return original(input, init);
    };
    async function onClick(event: MouseEvent) {
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      const href = anchor?.getAttribute("href");
      if (!href?.startsWith("/api/")) return;
      event.preventDefault();
      const response = await handleBrowserApi(href, { method: "GET" });
      if (!response.ok) return;
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "");
      link.href = objectUrl;
      link.download = match?.[1] ?? "download";
      link.click();
      URL.revokeObjectURL(objectUrl);
    }
    document.addEventListener("click", onClick);
    return () => {
      window.fetch = original;
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}

export function BrowserEntry() {
  const router = useRouter();
  useEffect(() => {
    browserGate().then(({ user, hasUsers }) => {
      if (user) router.replace("/dashboard");
      else router.replace(hasUsers ? "/login" : "/setup");
    });
  }, [router]);
  return <p className="p-8 text-sm text-muted">Loading…</p>;
}

export function BrowserLogin() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    browserGate().then(({ user, hasUsers }) => {
      if (user) router.replace("/dashboard");
      else if (!hasUsers) router.replace("/setup");
      else setReady(true);
    });
  }, [router]);
  if (!ready) return <p className="p-8 text-sm text-muted">Loading…</p>;
  return <LoginForm />;
}

export function BrowserSetup() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    browserGate().then(({ user, hasUsers }) => {
      if (user) router.replace("/dashboard");
      else if (hasUsers) router.replace("/login");
      else setReady(true);
    });
  }, [router]);
  if (!ready) return <p className="p-8 text-sm text-muted">Loading…</p>;
  return <SetupForm />;
}

export function BrowserApp() {
  const pathname = usePathname();
  const router = useRouter();
  const [tick, setTick] = useState(0);
  const [gate, setGate] = useState<Awaited<ReturnType<typeof browserGate>> | null>(null);
  useEffect(() => {
    const refresh = () => setTick((value) => value + 1);
    window.addEventListener("we4u-data", refresh);
    return () => window.removeEventListener("we4u-data", refresh);
  }, []);
  useEffect(() => {
    browserGate().then(setGate);
  }, [tick, pathname]);
  useEffect(() => {
    if (!gate || gate.user) return;
    router.replace(gate.hasUsers ? "/login" : "/setup");
  }, [gate, router]);
  if (!gate?.user) return <p className="p-8 text-sm text-muted">Loading…</p>;
  return (
    <Shell user={gate.user} hasLogo={Boolean(gate.logoUrl)} logoSrc={gate.logoUrl ?? undefined}>
      <p className="mb-4 rounded-lg border border-line bg-white px-4 py-3 text-sm text-muted">
        Customers, invoices and the administrator password are saved in this browser. Another computer does not see
        them. Clearing this site’s data removes them.
      </p>
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <BrowserScreen key={`${pathname}-${tick}`} />
      </Suspense>
    </Shell>
  );
}

function BrowserScreen() {
  const pathname = usePathname();
  if (pathname === "/dashboard") return <DashboardScreen />;
  if (pathname === "/customers") return <CustomersScreen />;
  if (pathname === "/customers/new") return <NewCustomerScreen />;
  if (pathname === "/customers/import") return <ImportScreen />;
  if (pathname.startsWith("/customers/")) return <CustomerScreen />;
  if (pathname === "/subscriptions") return <SubscriptionsScreen />;
  if (pathname === "/invoices") return <InvoicesScreen />;
  if (pathname === "/invoices/generate") return <GenerateScreen />;
  if (pathname.startsWith("/invoices/")) return <InvoiceScreen />;
  if (pathname === "/reports/hnb") return <HnbScreen />;
  if (pathname === "/audit") return <AuditScreen />;
  if (pathname === "/account") return <AccountScreen />;
  return <DashboardScreen />;
}

function DashboardScreen() {
  const [stats, setStats] = useState<Awaited<ReturnType<typeof browserDashboard>> | null>(null);
  useEffect(() => {
    browserDashboard().then(setStats);
  }, []);
  if (!stats) return <p className="text-sm text-muted">Loading…</p>;
  const monthly = stats.packages.find((pkg) => pkg.code === "monthly")?.customers ?? 0;
  const yearly = stats.packages.find((pkg) => pkg.code === "yearly")?.customers ?? 0;
  const cards = [
    { label: "Customers imported", value: String(stats.customers), href: "/customers" },
    { label: "Invoices generated", value: String(stats.invoices), href: "/invoices" },
    { label: "Verified payments", value: String(stats.verified), href: "/customers?status=verified" },
    { label: "Pending verification", value: String(stats.pending), href: "/customers?status=pending" },
    { label: "Monthly subscriptions", value: String(monthly), href: "/customers?package=monthly" },
    { label: "Yearly subscriptions", value: String(yearly), href: "/customers?package=yearly" },
  ];
  return (
    <div>
      <PageHeader title="Dashboard" description="Counts come from the records saved in this browser. Invoice totals stay split by currency." />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <Link key={card.label} href={card.href} className="rounded-lg border border-line bg-white p-4 hover:border-pine">
            <p className="text-sm text-muted">{card.label}</p>
            <p className="mt-2 text-3xl font-semibold">{card.value}</p>
          </Link>
        ))}
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Issued invoice value</p>
          <MoneyLines totals={stats.invoiceTotals} />
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Verified payment value</p>
          <MoneyLines totals={stats.verifiedTotals} />
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="text-sm text-muted">Longer subscriptions</p>
          <p className="mt-2 text-sm">2 Years: {stats.packages.find((pkg) => pkg.code === "2years")?.customers ?? 0}</p>
          <p className="text-sm">3 Years: {stats.packages.find((pkg) => pkg.code === "3years")?.customers ?? 0}</p>
        </div>
      </div>
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-line bg-white">
          <div className="px-4 py-3 font-semibold">Pending verification</div>
          <ul>
            {stats.pendingRows.length === 0 ? <li className="px-4 py-6 text-sm text-muted">Nothing is waiting.</li> : null}
            {stats.pendingRows.map((row) => (
              <li key={row.id} className="border-t border-line px-4 py-3 text-sm">
                <Link href={`/customers/${row.id}`} className="font-medium hover:underline">{row.fullName}</Link>
                <span className="block text-muted">{row.customerId} · {formatDisplayDate(row.paymentDate)} · {formatMoney(row.amountCents, row.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-lg border border-line bg-white">
          <div className="px-4 py-3 font-semibold">Recent invoices</div>
          <ul>
            {stats.recentInvoices.length === 0 ? <li className="px-4 py-6 text-sm text-muted">No invoices have been generated.</li> : null}
            {stats.recentInvoices.map((invoice) => (
              <li key={invoice.id} className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
                <div>
                  <Link href={`/invoices/${invoice.id}`} className="font-medium hover:underline">{invoice.invoiceNumber}</Link>
                  <span className="block text-muted">{invoice.customerName}</span>
                </div>
                <div className="text-right">
                  <p>{formatMoney(invoice.amountCents, invoice.currency)}</p>
                  <StatusBadge status={invoice.status} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function MoneyLines({ totals }: { totals: { currency: Currency; cents: number }[] }) {
  const present = (["LKR", "USD"] as Currency[])
    .map((currency) => totals.find((total) => total.currency === currency))
    .filter((total) => total && total.cents > 0);
  if (present.length === 0) return <p className="mt-2 text-lg font-semibold">No amounts yet</p>;
  return (
    <div className="mt-2 space-y-1">
      {present.map((total) => (
        <p key={total!.currency} className="text-lg font-semibold">{formatMoney(total!.cents, total!.currency)}</p>
      ))}
    </div>
  );
}

function CustomersScreen() {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const status = params.get("status") ?? "";
  const packageCode = params.get("package") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [data, setData] = useState<Awaited<ReturnType<typeof browserCustomers>> | null>(null);
  useEffect(() => {
    browserCustomers({ q, status, packageCode, page, pageSize: 20 }).then(setData);
  }, [q, status, packageCode, page]);
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const pages = Math.max(1, Math.ceil(data.total / 20));
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (status) query.set("status", status);
  if (packageCode) query.set("package", packageCode);
  return (
    <div>
      <PageHeader
        title="Customers"
        description="Search by name, mobile number or customer ID. Payments stay pending until an administrator verifies them."
        action={
          <div className="flex gap-2">
            <Link className={secondaryButton} href="/customers/import">Import</Link>
            <Link className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href="/customers/new">Add customer</Link>
          </div>
        }
      />
      <form className="mb-4 grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-4" action="/customers">
        <input className="rounded-md border border-line px-3 py-2 text-sm sm:col-span-2" name="q" defaultValue={q} placeholder="Name, mobile or customer ID" />
        <select className="rounded-md border border-line px-3 py-2 text-sm" name="status" defaultValue={status}>
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
        <select className="rounded-md border border-line px-3 py-2 text-sm" name="package" defaultValue={packageCode}>
          <option value="">All packages</option>
          {data.packages.map((pkg) => <option key={pkg.code} value={pkg.code}>{pkg.name}</option>)}
        </select>
        <button className="rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white sm:col-span-4 sm:w-fit">Search</button>
      </form>
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">Customer</th>
              <th className="px-3 py-2">Mobile</th>
              <th className="px-3 py-2">Package</th>
              <th className="px-3 py-2">Payment date</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.length === 0 ? <tr><td className="px-3 py-8 text-muted" colSpan={6}>No customers match this search.</td></tr> : null}
            {data.rows.map((customer) => (
              <tr key={customer.id} className="border-t border-line">
                <td className="px-3 py-3">
                  <Link href={`/customers/${customer.id}`} className="font-medium hover:underline">{customer.fullName}</Link>
                  <span className="block text-xs text-muted">{customer.customerId}</span>
                  {data.duplicateIds.has(customer.id) ? <span className="text-xs text-amber-800">Possible duplicate</span> : null}
                </td>
                <td className="px-3 py-3">{customer.mobile}</td>
                <td className="px-3 py-3">{data.packages.find((pkg) => pkg.code === customer.subscriptionCode)?.name}</td>
                <td className="px-3 py-3">{formatDisplayDate(customer.paymentDate)}</td>
                <td className="px-3 py-3">{formatMoney(customer.amountCents, customer.currency)}</td>
                <td className="px-3 py-3"><StatusBadge status={customer.verificationStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm">
        <p className="text-muted">{data.total} customers · page {page} of {pages}</p>
        <div className="flex gap-2">
          {page > 1 ? <Link className={secondaryButton} href={`/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(page - 1) })}`}>Previous</Link> : null}
          {page < pages ? <Link className={secondaryButton} href={`/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(page + 1) })}`}>Next</Link> : null}
        </div>
      </div>
      <section id="duplicates" className="mt-8">
        <h2 className="text-lg font-semibold">Possible duplicates</h2>
        {data.duplicates.length === 0 ? <p className="mt-3 text-sm text-muted">No duplicate groups.</p> : null}
        <div className="mt-3 grid gap-3">
          {data.duplicates.map((group) => (
            <div key={`${group.kind}-${group.label}`} className="rounded-lg border border-line bg-white p-4">
              <p className="text-sm font-semibold">{group.label}</p>
              <ul className="mt-2 text-sm">
                {group.customers.map((customer) => (
                  <li key={customer.id}><Link className="underline" href={`/customers/${customer.id}`}>{customer.customerId} · {customer.fullName}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function NewCustomerScreen() {
  const [packages, setPackages] = useState<Awaited<ReturnType<typeof browserPackages>> | null>(null);
  useEffect(() => {
    browserPackages().then(setPackages);
  }, []);
  if (!packages) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div>
      <PageHeader title="Add customer" description="Enter the details from the existing customer and payment record. The payment is saved as pending until you verify it." />
      <CustomerForm mode="create" packages={packages} />
    </div>
  );
}

function ImportScreen() {
  return (
    <div>
      <PageHeader title="Import customers" description="Use the template. Imported payments are not verified." />
      <ImportPanel />
    </div>
  );
}

function CustomerScreen() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Awaited<ReturnType<typeof browserCustomer>> | undefined>(undefined);
  useEffect(() => {
    browserCustomer(params.id).then(setData);
  }, [params.id]);
  if (data === undefined) return <p className="text-sm text-muted">Loading…</p>;
  if (!data) return <p className="text-sm">Customer not found.</p>;
  const { customer, packages, issued, invoices, duplicates } = data;
  const pkg = packages.find((item) => item.code === customer.subscriptionCode);
  return (
    <div className="space-y-6">
      <PageHeader title={customer.fullName} description={`Customer ID ${customer.customerId}`} action={<StatusBadge status={customer.verificationStatus} />} />
      <section className="grid gap-3 rounded-lg border border-line bg-white p-5 sm:grid-cols-2">
        <p className="text-sm"><span className="text-muted">Mobile</span><br />{customer.mobile}</p>
        <p className="text-sm"><span className="text-muted">Email</span><br />{customer.email}</p>
        <p className="text-sm"><span className="text-muted">Subscription</span><br />{pkg?.name} · {pkg?.durationLabel}</p>
        <p className="text-sm"><span className="text-muted">Original payment date</span><br />{formatDisplayDate(customer.paymentDate)}</p>
        <p className="text-sm"><span className="text-muted">Actual amount</span><br />{formatMoney(customer.amountCents, customer.currency)}</p>
        <p className="text-sm"><span className="text-muted">List price (not used on the invoice)</span><br />{pkg ? formatMoney(pkg.listPriceCents, pkg.listCurrency) : "—"}</p>
        <p className="text-sm"><span className="text-muted">Payment method</span><br />{customer.paymentMethod}</p>
        <p className="text-sm"><span className="text-muted">Payment reference</span><br />{customer.paymentReference}</p>
      </section>
      {duplicates.length ? (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
          <h2 className="font-semibold">Possible duplicates</h2>
          <ul className="mt-2">
            {duplicates.map((hit) => (
              <li key={`${hit.id}-${hit.reason}`}><Link className="underline" href={`/customers/${hit.id}`}>{hit.customerId} · {hit.fullName}</Link> — {hit.reason}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {invoices.length ? (
        <section className="rounded-lg border border-line bg-white p-5">
          <h2 className="font-semibold">Invoices</h2>
          <ul className="mt-2 text-sm">
            {invoices.map((invoice) => (
              <li key={invoice.id}><Link className="underline" href={`/invoices/${invoice.id}`}>{invoice.invoiceNumber}</Link> · {invoice.status}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <VerifyPanel customer={customer} locked={Boolean(issued)} />
      <CustomerForm mode="edit" packages={packages} customer={customer} lockedInvoiceNumber={issued} />
      {invoices.length === 0 ? <DeleteCustomer id={customer.id} customerId={customer.customerId} /> : null}
    </div>
  );
}

function SubscriptionsScreen() {
  const [packages, setPackages] = useState<Awaited<ReturnType<typeof browserPackages>> | null>(null);
  useEffect(() => {
    browserPackages().then(setPackages);
  }, []);
  if (!packages) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div>
      <PageHeader title="Subscriptions" description="These are list prices only. An invoice always prints the actual amount and currency recorded for that customer." />
      <PackageEditor packages={packages} />
    </div>
  );
}

function InvoicesScreen() {
  const [invoices, setInvoices] = useState<Awaited<ReturnType<typeof browserInvoices>> | null>(null);
  useEffect(() => {
    browserInvoices().then(setInvoices);
  }, []);
  if (!invoices) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div>
      <PageHeader
        title="Invoices"
        description="Each document is a reconstructed copy. The preparation date and the original payment date are stored separately."
        action={
          <div className="flex gap-2">
            <a className={secondaryButton} href="/api/invoices/register">Download full register</a>
            <Link className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href="/invoices/generate">Generate invoices</Link>
          </div>
        }
      />
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">Invoice</th>
              <th className="px-3 py-2">Customer</th>
              <th className="px-3 py-2">Prepared</th>
              <th className="px-3 py-2">Payment date</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 ? <tr><td className="px-3 py-8 text-muted" colSpan={6}>No invoices yet.</td></tr> : null}
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-line">
                <td className="px-3 py-3"><Link className="font-medium hover:underline" href={`/invoices/${invoice.id}`}>{invoice.invoiceNumber}</Link></td>
                <td className="px-3 py-3">{invoice.customerName}<span className="block text-xs text-muted">{invoice.customerId}</span></td>
                <td className="px-3 py-3">{formatDisplayDate(invoice.documentDate)}</td>
                <td className="px-3 py-3">{formatDisplayDate(invoice.paymentDate)}</td>
                <td className="px-3 py-3">{formatMoney(invoice.amountCents, invoice.currency)}</td>
                <td className="px-3 py-3"><StatusBadge status={invoice.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function GenerateScreen() {
  const [data, setData] = useState<Awaited<ReturnType<typeof browserInvoiceable>> | null>(null);
  useEffect(() => {
    browserInvoiceable().then(setData);
  }, []);
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div>
      <PageHeader title="Generate invoices" description="Select up to 100 verified customers. Each invoice is a separate PDF. Nothing is created until you confirm the preview." />
      <div className="mb-4 rounded-lg border border-danger/20 bg-red-50 px-4 py-3 text-sm text-danger">
        <p className="font-semibold">{RECONSTRUCTED_LABEL}</p>
        <p className="mt-1">{RECONSTRUCTION_NOTE}</p>
      </div>
      <BulkGenerator customers={data.customers} packages={data.packages} />
    </div>
  );
}

function InvoiceScreen() {
  const params = useParams<{ id: string }>();
  const [invoice, setInvoice] = useState<Awaited<ReturnType<typeof browserInvoice>> | undefined>(undefined);
  useEffect(() => {
    browserInvoice(params.id).then(setInvoice);
  }, [params.id]);
  if (invoice === undefined) return <p className="text-sm text-muted">Loading…</p>;
  if (!invoice) return <p className="text-sm">Invoice not found.</p>;
  return (
    <div className="space-y-6">
      <PageHeader
        title={invoice.invoiceNumber}
        description={`Prepared ${invoice.documentDate}. Original payment date ${invoice.paymentDate}.`}
        action={<a className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href={`/api/invoices/${invoice.id}/pdf`}>Download PDF</a>}
      />
      <InvoiceSheet
        invoiceNumber={invoice.invoiceNumber}
        documentDate={invoice.documentDate}
        customerName={invoice.customerName}
        customerId={invoice.customerId}
        mobile={invoice.mobile}
        email={invoice.email}
        description={invoice.description}
        subscriptionName={invoice.subscriptionName}
        durationLabel={invoice.durationLabel}
        paymentDate={invoice.paymentDate}
        amountCents={invoice.amountCents}
        currency={invoice.currency}
        paymentMethod={invoice.paymentMethod}
        paymentReference={invoice.paymentReference}
        verificationStatus={invoice.verificationStatus}
        status={invoice.status}
      />
      {invoice.status === "void" ? <p className="rounded-lg border border-line bg-white px-4 py-3 text-sm">Void reason: {invoice.voidReason}</p> : <VoidPanel invoiceId={invoice.id} />}
      <Link className={secondaryButton} href={`/customers/${invoice.customerRowId}`}>View customer</Link>
    </div>
  );
}

function HnbScreen() {
  const params = useSearchParams();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const currency = params.get("currency") ?? "";
  const [invoices, setInvoices] = useState<Awaited<ReturnType<typeof browserHnb>> | null>(null);
  useEffect(() => {
    browserHnb({ from, to, currency }).then(setInvoices);
  }, [from, to, currency]);
  if (!invoices) return <p className="text-sm text-muted">Loading…</p>;
  const totals = new Map<Currency, { count: number; cents: number }>();
  for (const invoice of invoices) {
    const current = totals.get(invoice.currency) ?? { count: 0, cents: 0 };
    current.count += 1;
    current.cents += invoice.amountCents;
    totals.set(invoice.currency, current);
  }
  const download = new URLSearchParams();
  if (from) download.set("from", from);
  if (to) download.set("to", to);
  if (currency) download.set("currency", currency);
  return (
    <div>
      <PageHeader title="HNB submission report" description="Issued invoices only. Totals are grouped by currency and are not added together." action={<a className={secondaryButton} href={`/api/reports/hnb?${download.toString()}`}>Download Excel</a>} />
      <form className="mb-4 grid gap-3 rounded-lg border border-line bg-white p-4 sm:grid-cols-4" action="/reports/hnb">
        <label className="text-sm">Payment date from<input className="mt-1 w-full rounded-md border border-line px-3 py-2" type="date" name="from" defaultValue={from} /></label>
        <label className="text-sm">Payment date to<input className="mt-1 w-full rounded-md border border-line px-3 py-2" type="date" name="to" defaultValue={to} /></label>
        <label className="text-sm">Currency
          <select className="mt-1 w-full rounded-md border border-line px-3 py-2" name="currency" defaultValue={currency}>
            <option value="">Both</option>
            <option value="LKR">LKR</option>
            <option value="USD">USD</option>
          </select>
        </label>
        <button className="self-end rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white">Apply</button>
      </form>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-white p-4"><p className="text-sm text-muted">Total invoices</p><p className="mt-1 text-2xl font-semibold">{invoices.length}</p></div>
        {(["LKR", "USD"] as Currency[]).map((code) => {
          const total = totals.get(code) ?? { count: 0, cents: 0 };
          return (
            <div key={code} className="rounded-lg border border-line bg-white p-4">
              <p className="text-sm text-muted">Total {code}</p>
              <p className="mt-1 text-2xl font-semibold">{formatMoney(total.cents, code)}</p>
              <p className="text-xs text-muted">{total.count} invoices · {centsToAmount(total.cents).toFixed(2)}</p>
            </div>
          );
        })}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">Invoice number</th>
              <th className="px-3 py-2">Customer ID</th>
              <th className="px-3 py-2">Customer name</th>
              <th className="px-3 py-2">Payment date</th>
              <th className="px-3 py-2">Package</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Currency</th>
              <th className="px-3 py-2">Method</th>
              <th className="px-3 py-2">Reference</th>
              <th className="px-3 py-2">Verification</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 ? <tr><td className="px-3 py-8 text-muted" colSpan={10}>No issued invoices match this report.</td></tr> : null}
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-line">
                <td className="px-3 py-2">{invoice.invoiceNumber}</td>
                <td className="px-3 py-2">{invoice.customerId}</td>
                <td className="px-3 py-2">{invoice.customerName}</td>
                <td className="px-3 py-2">{invoice.paymentDate}</td>
                <td className="px-3 py-2">{invoice.subscriptionName}</td>
                <td className="px-3 py-2">{centsToAmount(invoice.amountCents).toFixed(2)}</td>
                <td className="px-3 py-2">{invoice.currency}</td>
                <td className="px-3 py-2">{invoice.paymentMethod}</td>
                <td className="px-3 py-2">{invoice.paymentReference}</td>
                <td className="px-3 py-2">{invoice.verificationStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AuditScreen() {
  const params = useSearchParams();
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const [data, setData] = useState<Awaited<ReturnType<typeof browserAudit>> | null>(null);
  useEffect(() => {
    browserAudit(page, 30).then(setData);
  }, [page]);
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const pages = Math.max(1, Math.ceil(data.total / 30));
  return (
    <div>
      <PageHeader title="Audit log" description="Invoice creation, voids, customer changes, verification and sign-in are recorded here." />
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine"><tr><th className="px-3 py-2">When</th><th className="px-3 py-2">User</th><th className="px-3 py-2">Action</th><th className="px-3 py-2">Detail</th></tr></thead>
          <tbody>
            {data.rows.length === 0 ? <tr><td className="px-3 py-8 text-muted" colSpan={4}>No activity yet.</td></tr> : null}
            {data.rows.map((entry) => (
              <tr key={entry.id} className="border-t border-line">
                <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(entry.createdAt)}</td>
                <td className="px-3 py-2">{entry.username ?? "—"}</td>
                <td className="px-3 py-2">{entry.action}</td>
                <td className="px-3 py-2">{entry.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        {page > 1 ? <Link className={secondaryButton} href={`/audit?page=${page - 1}`}>Previous</Link> : null}
        {page < pages ? <Link className={secondaryButton} href={`/audit?page=${page + 1}`}>Next</Link> : null}
      </div>
    </div>
  );
}

function AccountScreen() {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    browserGate().then((gate) => setLogoUrl(gate.logoUrl));
  }, []);
  return (
    <div>
      <PageHeader title="Account" description="The password, customers, invoices and logo stay in this browser." />
      <div className="grid gap-4">
        {logoUrl ? (
          // Logo bytes are stored in this browser.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="Current company logo" className="h-16 w-16 rounded-lg border border-line bg-white object-contain" />
        ) : null}
        <LogoForm />
        <PasswordForm />
      </div>
    </div>
  );
}
