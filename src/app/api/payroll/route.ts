import { readJson, route } from "@/lib/api";
import { isMonthKey } from "@/lib/dates";
import { badRequest } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { generatePayroll, listPayslips, payAll } from "@/services/payroll.service";

/** ?month=YYYY-MM → payslips of people in scope; ?mine=1 (or no view permission) → own paid payslips. */
export const GET = route({ permission: "payroll.self" }, async ({ req, user }) => {
  const month = req.nextUrl.searchParams.get("month");
  const mine = req.nextUrl.searchParams.get("mine") === "1" || !can(user, "payroll.view");
  return listPayslips(user, { mine, month: isMonthKey(month) ? month : undefined });
});

/** Body: { action: "generate" | "pay_all", month: "YYYY-MM" } */
export const POST = route({ permission: "payroll.manage" }, async ({ req, user }) => {
  const body = (await readJson(req)) as { action?: string };
  if (body.action === "generate") return generatePayroll(user, body);
  if (body.action === "pay_all") return payAll(user, body);
  throw badRequest("Unknown action");
});
