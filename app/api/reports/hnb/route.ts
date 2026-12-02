import { writeAudit } from "@/lib/audit";

export const maxDuration = 60;
import { requireUser } from "@/lib/auth";
import { todayInColombo } from "@/lib/format";
import { fileResponse, toErrorResponse } from "@/lib/http";
import { listHnb } from "@/lib/invoices";
import { buildHnbWorkbook } from "@/lib/spreadsheet";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const filters = {
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      currency: url.searchParams.get("currency") ?? undefined,
    };
    const invoices = await listHnb(filters);
    const bytes = await buildHnbWorkbook(invoices, filters);
    await writeAudit(user, "report.hnb", "report", null, `Exported the HNB submission report with ${invoices.length} invoices.`);
    return fileResponse(
      bytes,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      `WE4U-HNB-submission-${todayInColombo()}.xlsx`,
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
