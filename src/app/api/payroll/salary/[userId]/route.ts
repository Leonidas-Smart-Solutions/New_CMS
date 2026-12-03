import { readJson, route } from "@/lib/api";
import { saveSalary } from "@/services/payroll.service";

/** Sets an employee's monthly salary structure. */
export const PUT = route<{ userId: string }>({ permission: "payroll.manage" }, async ({ req, user, params }) =>
  saveSalary(user, params.userId, await readJson(req)),
);
