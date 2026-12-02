import Link from "next/link";
import { browserMode } from "@/lib/browser-mode";
import { PageHeader, secondaryButton } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { formatDateTime } from "@/lib/format";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (browserMode()) return null;
  const params = await searchParams;
  const raw = Array.isArray(params.page) ? params.page[0] : params.page;
  const page = Math.max(1, Number(raw ?? "1") || 1);
  const pageSize = 30;
  const { rows, total } = await listAudit(page, pageSize);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Invoice creation, voids, customer changes, verification and sign-in are recorded here."
      />
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-pine-soft text-xs uppercase text-pine">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Detail</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-8 text-muted" colSpan={4}>
                  No activity yet.
                </td>
              </tr>
            ) : null}
            {rows.map((entry) => (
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
        {page > 1 ? (
          <Link className={secondaryButton} href={`/audit?page=${page - 1}`}>
            Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link className={secondaryButton} href={`/audit?page=${page + 1}`}>
            Next
          </Link>
        ) : null}
      </div>
    </div>
  );
}
