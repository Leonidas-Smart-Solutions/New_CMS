import { route } from "@/lib/api";
import { isMonthKey, monthKey } from "@/lib/dates";
import { fileResponse, toCsv, toXlsx } from "@/lib/excel";
import { audit } from "@/services/audit.service";
import { payrollTable } from "@/services/payroll.service";

/** ?month=YYYY-MM&format=xlsx|csv — payroll register download. */
export const GET = route({ permission: "payroll.view" }, async ({ req, user }) => {
  const m = req.nextUrl.searchParams.get("month");
  const month = isMonthKey(m) ? m : monthKey();
  const csv = req.nextUrl.searchParams.get("format") === "csv";
  const table = await payrollTable(user, month, req.nextUrl.searchParams.get("market"));
  await audit({ user: user._id, action: "export", entity: "payroll", entityCode: month, changes: { rows: table.rows.length } });
  const fileName = `payroll_${month}.${csv ? "csv" : "xlsx"}`;
  return csv ? fileResponse(toCsv(table), fileName) : fileResponse(await toXlsx(table, [`Exported by ${user.name}`]), fileName);
});
