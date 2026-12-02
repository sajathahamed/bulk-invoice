import { requireUser } from "@/lib/auth";
import { fileResponse, toErrorResponse } from "@/lib/http";
import { buildTemplateWorkbook, csvTemplate } from "@/lib/spreadsheet";

export async function GET(request: Request) {
  try {
    await requireUser();
    const format = new URL(request.url).searchParams.get("format");
    if (format === "csv") {
      return fileResponse(new TextEncoder().encode(csvTemplate()), "text/csv; charset=utf-8", "WE4U-customer-template.csv");
    }
    const bytes = await buildTemplateWorkbook();
    return fileResponse(bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "WE4U-customer-template.xlsx");
  } catch (error) {
    return toErrorResponse(error);
  }
}
