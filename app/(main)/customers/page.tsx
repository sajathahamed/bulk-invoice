import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader, StatusBadge, secondaryButton } from "@/components/ui";
import { duplicateCustomerIds, findDuplicateGroups, listCustomers, listPackages } from "@/lib/customers";
import { formatDisplayDate, formatMoney } from "@/lib/format";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (browserMode()) return null;
  const params = await searchParams;
  const q = one(params.q) ?? "";
  const status = one(params.status) ?? "";
  const packageCode = one(params.package) ?? "";
  const page = Math.max(1, Number(one(params.page) ?? "1") || 1);
  const pageSize = 20;
  const { rows, total } = await listCustomers({ q, status, packageCode, page, pageSize });
  const duplicates = await findDuplicateGroups();
  const duplicateIds = await duplicateCustomerIds();
  const packages = await listPackages();
  const pages = Math.max(1, Math.ceil(total / pageSize));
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
            <Link className={secondaryButton} href="/customers/import">
              Import
            </Link>
            <Link className="inline-flex items-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white" href="/customers/new">
              Add customer
            </Link>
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
          {packages.map((pkg) => (
            <option key={pkg.code} value={pkg.code}>
              {pkg.name}
            </option>
          ))}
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
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-8 text-muted" colSpan={6}>
                  No customers match this search.
                </td>
              </tr>
            ) : null}
            {rows.map((customer) => (
              <tr key={customer.id} className="border-t border-line">
                <td className="px-3 py-3">
                  <Link href={`/customers/${customer.id}`} className="font-medium hover:underline">
                    {customer.fullName}
                  </Link>
                  <span className="block text-xs text-muted">{customer.customerId}</span>
                  {duplicateIds.has(customer.id) ? <span className="text-xs text-amber-800">Possible duplicate</span> : null}
                </td>
                <td className="px-3 py-3">{customer.mobile}</td>
                <td className="px-3 py-3">{packages.find((pkg) => pkg.code === customer.subscriptionCode)?.name}</td>
                <td className="px-3 py-3">{formatDisplayDate(customer.paymentDate)}</td>
                <td className="px-3 py-3">{formatMoney(customer.amountCents, customer.currency)}</td>
                <td className="px-3 py-3">
                  <StatusBadge status={customer.verificationStatus} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-between text-sm">
        <p className="text-muted">
          {total} {total === 1 ? "customer" : "customers"} · page {page} of {pages}
        </p>
        <div className="flex gap-2">
          {page > 1 ? (
            <Link className={secondaryButton} href={`/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(page - 1) })}`}>
              Previous
            </Link>
          ) : null}
          {page < pages ? (
            <Link className={secondaryButton} href={`/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(page + 1) })}`}>
              Next
            </Link>
          ) : null}
        </div>
      </div>

      <section id="duplicates" className="mt-8">
        <h2 className="text-lg font-semibold">Possible duplicates</h2>
        <p className="mt-1 text-sm text-muted">Matched on mobile number or email address. Customer IDs cannot be repeated.</p>
        {duplicates.length === 0 ? <p className="mt-3 text-sm text-muted">No duplicate groups.</p> : null}
        <div className="mt-3 grid gap-3">
          {duplicates.map((group) => (
            <div key={`${group.kind}-${group.label}`} className="rounded-lg border border-line bg-white p-4">
              <p className="text-sm font-semibold">{group.label}</p>
              <ul className="mt-2 text-sm">
                {group.customers.map((customer) => (
                  <li key={customer.id}>
                    <Link className="underline" href={`/customers/${customer.id}`}>
                      {customer.customerId} · {customer.fullName}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
