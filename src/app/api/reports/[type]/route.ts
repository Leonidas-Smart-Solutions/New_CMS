import { readQuery, route } from "@/lib/api";
import { EXPORT_MAX_ROWS } from "@/lib/constants";
import { badRequest } from "@/lib/errors";
import { fileResponse, toCsv, toXlsx } from "@/lib/excel";
import { audit } from "@/services/audit.service";
import { runReport } from "@/services/report.service";

/** JSON by default; ?format=xlsx|csv downloads the same report (Application Flows §I4–I5). */
export const GET = route<{ type: string }>({ permission: "reports.view" }, async ({ req, user, params }) => {
  const query = readQuery(req);
  const report = await runReport(user, params.type, query);
  const format = req.nextUrl.searchParams.get("format");
  if (!format) return report;

  if (report.rows.length > EXPORT_MAX_ROWS) throw badRequest("Too many rows. Narrow the date range.");
  await audit({ user: user._id, action: "export", entity: "report", entityCode: params.type, changes: { filters: query, rows: report.rows.length } });
  const fileName = `${params.type}_${report.from}_to_${report.to}.${format === "csv" ? "csv" : "xlsx"}`;
  if (format === "csv") return fileResponse(toCsv(report), fileName);
  return fileResponse(await toXlsx(report, [`Period: ${report.from} to ${report.to}`, `Exported by ${user.name}`]), fileName);
});
