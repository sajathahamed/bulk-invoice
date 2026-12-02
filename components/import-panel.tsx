"use client";

import { useState } from "react";
import { Alert, primaryButton, secondaryButton } from "@/components/ui";

type Issue = { row: number; customerId: string; messages: string[]; imported: boolean };

export function ImportPanel() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ imported: number; warnings: string[]; issues: Issue[] } | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError(null);
    setResult(null);
    const response = await fetch("/api/customers/import", { method: "POST", body: data });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      imported?: number;
      warnings?: string[];
      issues?: Issue[];
    };
    setBusy(false);
    if (!response.ok && body.imported == null) {
      setError(body.error ?? "The file could not be imported.");
      return;
    }
    setResult({ imported: body.imported ?? 0, warnings: body.warnings ?? [], issues: body.issues ?? [] });
    form.reset();
  }

  function downloadIssues() {
    if (!result) return;
    const lines = [["Row", "Customer ID", "Imported", "Messages"]];
    for (const issue of result.issues) {
      lines.push([String(issue.row), issue.customerId, issue.imported ? "Yes" : "No", issue.messages.join("; ")]);
    }
    const csv = lines
      .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "import-error-report.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <a className={secondaryButton} href="/api/customers/template?format=xlsx" download>
          Download Excel template
        </a>
        <a className={secondaryButton} href="/api/customers/template?format=csv" download>
          Download CSV template
        </a>
      </div>
      <form onSubmit={onSubmit} className="rounded-lg border border-line bg-white p-5">
        <label className="block text-sm font-medium">
          Excel or CSV file
          <input className="mt-2 block w-full text-sm" type="file" name="file" accept=".xlsx,.csv" required />
        </label>
        <button className={`${primaryButton} mt-4`} disabled={busy}>
          {busy ? "Importing…" : "Import customers"}
        </button>
      </form>
      {error ? <Alert>{error}</Alert> : null}
      {result ? (
        <div className="space-y-3">
          <Alert tone="success">{result.imported} customers imported. Each payment is pending verification.</Alert>
          {result.warnings.map((warning) => (
            <Alert key={warning} tone="info">
              {warning}
            </Alert>
          ))}
          {result.issues.length ? (
            <div className="overflow-x-auto rounded-lg border border-line bg-white">
              <div className="flex items-center justify-between px-4 py-3">
                <h2 className="font-semibold">Import report</h2>
                <button className={secondaryButton} onClick={downloadIssues}>
                  Download error report
                </button>
              </div>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-y border-line bg-pine-soft text-xs uppercase text-pine">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Customer ID</th>
                    <th className="px-3 py-2">Imported</th>
                    <th className="px-3 py-2">Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {result.issues.map((issue) => (
                    <tr key={`${issue.row}-${issue.customerId}`} className="border-b border-line">
                      <td className="px-3 py-2">{issue.row}</td>
                      <td className="px-3 py-2">{issue.customerId}</td>
                      <td className="px-3 py-2">{issue.imported ? "Yes" : "No"}</td>
                      <td className="px-3 py-2">{issue.messages.join(" ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
