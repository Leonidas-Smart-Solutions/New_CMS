import { route } from "@/lib/api";
import { isMonthKey, monthKey } from "@/lib/dates";
import { fileResponse, toCsv, toXlsx } from "@/lib/excel";
import { audit } from "@/services/audit.service";
import { attendanceTable } from "@/services/attendance.service";

/** ?month=YYYY-MM&format=xlsx|csv — monthly attendance summary download. */
export const GET = route({ permission: "attendance.view" }, async ({ req, user }) => {
  const m = req.nextUrl.searchParams.get("month");
  const month = isMonthKey(m) ? m : monthKey();
  const csv = req.nextUrl.searchParams.get("format") === "csv";
  const table = await attendanceTable(user, month, req.nextUrl.searchParams.get("market"));
  await audit({ user: user._id, action: "export", entity: "attendance", entityCode: month, changes: { rows: table.rows.length } });
  const fileName = `attendance_${month}.${csv ? "csv" : "xlsx"}`;
  return csv ? fileResponse(toCsv(table), fileName) : fileResponse(await toXlsx(table, [`Exported by ${user.name}`]), fileName);
});
