import { readJson, route } from "@/lib/api";
import { getPayslip, updatePayslip } from "@/services/payroll.service";

type P = { id: string };

export const GET = route<P>({ permission: "payroll.self" }, async ({ user, params }) => getPayslip(user, params.id));

/** Body: { action: "adjust", bonus?, extraDeduction?, remarks? } | { action: "pay" } | { action: "reopen" } */
export const PATCH = route<P>({ permission: "payroll.manage" }, async ({ req, user, params }) =>
  updatePayslip(user, params.id, await readJson(req)),
);
