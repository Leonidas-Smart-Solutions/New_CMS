import { route } from "@/lib/api";
import { resetPassword } from "@/services/user.service";

export const POST = route<{ id: string }>({ permission: "employees.manage" }, async ({ user, params }) => resetPassword(user, params.id));
