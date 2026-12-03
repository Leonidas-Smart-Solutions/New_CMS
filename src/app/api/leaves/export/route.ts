import { route } from "@/lib/api";
import { isMonthKey, monthKey } from "@/lib/dates";
import { fileResponse, toCsv, toXlsx } from "@/lib/excel";
import { audit } from "@/services/audit.service";
import { balanceReport, leaveReport } from "@/services/leave.service";

/** ?report=leaves&month=YYYY-MM | ?report=balances&year=YYYY, &format=xlsx|csv */
export const GET = route({ permission: "leave.approve" }, async ({ req, user }) => {
  const q = req.nextUrl.searchParams;
  const csv = q.get("format") === "csv";
  const m = q.get("month");
  const month = isMonthKey(m) ? m : monthKey();
  const year = Number(q.get("year")) || new Date().getFullYear();
  const balances = q.get("report") === "balances";
  const market = q.get("market");
  const table = balances ? await balanceReport(user, year, market) : await leaveReport(user, month, market);
  const name = balances ? `leave-balances_${year}` : `leave_${month}`;
  await audit({ user: user._id, action: "export", entity: "leave", entityCode: name, changes: { rows: table.rows.length } });
  return csv ? fileResponse(toCsv(table), `${name}.csv`) : fileResponse(await toXlsx(table, [`Exported by ${user.name}`]), `${name}.xlsx`);
});
