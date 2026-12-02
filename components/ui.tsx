import type { VerificationStatus } from "@/lib/types";

export const fieldClass =
  "mt-1 w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink shadow-sm outline-none focus:border-pine";

export const labelClass = "block text-sm font-medium text-ink";

export const primaryButton =
  "inline-flex items-center justify-center rounded-md bg-pine px-4 py-2 text-sm font-semibold text-white hover:bg-pine-mid disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButton =
  "inline-flex items-center justify-center rounded-md border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-pine-soft disabled:opacity-50";

export const dangerButton =
  "inline-flex items-center justify-center rounded-md border border-danger/30 bg-white px-4 py-2 text-sm font-semibold text-danger hover:bg-red-50 disabled:opacity-50";

export function Alert({
  tone = "error",
  children,
}: {
  tone?: "error" | "success" | "info";
  children: React.ReactNode;
}) {
  const tones = {
    error: "border-danger/30 bg-red-50 text-danger",
    success: "border-pine/20 bg-pine-soft text-pine-dark",
    info: "border-line bg-white text-ink",
  };
  return <div className={`rounded-md border px-3 py-2 text-sm ${tones[tone]}`}>{children}</div>;
}

export function StatusBadge({ status }: { status: VerificationStatus | "issued" | "void" | string }) {
  const styles: Record<string, string> = {
    pending: "bg-amber-50 text-amber-900 ring-amber-200",
    verified: "bg-pine-soft text-pine ring-pine/20",
    rejected: "bg-red-50 text-danger ring-red-200",
    issued: "bg-pine-soft text-pine ring-pine/20",
    void: "bg-slate-100 text-slate-700 ring-slate-200",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold capitalize ring-1 ${styles[status] ?? styles.pending}`}>
      {status}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
