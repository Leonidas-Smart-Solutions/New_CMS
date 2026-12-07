import { requireUser } from "@/lib/auth";
import { ASSIGNABLE_PERMISSIONS } from "@/lib/permissions";
import { param } from "@/lib/query";
import { loadRoles } from "@/services/role.service";
import { PageHeader } from "@/components/ui/Card";
import { RoleEditor, type RoleDraft } from "../RoleEditor";

export const metadata = { title: "New role" };

/** New role — blank, or a copy of another role with ?from=<id>. */
export default async function NewRolePage({ searchParams }: PageProps<"/roles/new">) {
  const user = await requireUser("roles.manage");
  const from = param(await searchParams, "from");
  const source = from ? (await loadRoles()).find((r) => r._id === from) : undefined;
  // A copy keeps only what this editor may hand out.
  const permissions = (source?.permissions ?? ["dashboard.view", "attendance.self", "leave.self", "payroll.self"]).filter((p) => user.permissions.includes(p) || ASSIGNABLE_PERMISSIONS.has(p));
  const initial: RoleDraft = {
    name: source ? `${source.name} (copy)`.slice(0, 50) : "",
    description: source?.description ?? "",
    tone: source?.tone ?? "gray",
    scope: source?.scope ?? "own",
    requiresTeam: source?.requiresTeam ?? false,
    market: source?.market ?? (user.markets.length === 1 ? user.markets[0] : ""),
    permissions,
  };
  return (
    <>
      <PageHeader title={source ? `New role from ${source.name}` : "New role"} icon="shield" subtitle="Pick what this role can see and do. You can change it any time — it applies to everyone with the role straight away." />
      <RoleEditor initial={initial} actor={{ permissions: [...user.permissions], scope: user.scope, markets: [...user.markets] }} />
    </>
  );
}
