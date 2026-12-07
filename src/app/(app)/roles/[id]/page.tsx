import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { ADMIN_ROLE } from "@/lib/constants";
import { mayManageRole } from "@/lib/permissions";
import { listRoles } from "@/services/role.service";
import { PageHeader } from "@/components/ui/Card";
import { RoleEditor } from "../RoleEditor";

export const metadata = { title: "Edit role" };

export default async function EditRolePage({ params }: PageProps<"/roles/[id]">) {
  const user = await requireUser("roles.manage");
  const { id } = await params;
  const role = (await listRoles()).find((r) => r._id === id);
  if (!role) notFound();
  // Admin is locked, nobody edits their own role, and nobody edits a role more powerful than theirs.
  if (role.key === ADMIN_ROLE || role.key === user.role || !mayManageRole(user, role)) redirect("/roles");

  return (
    <>
      <PageHeader
        title={`Edit ${role.name}`}
        icon="shield"
        subtitle={`${role.activeUsers} active employee${role.activeUsers === 1 ? " has" : "s have"} this role. Changes apply to them straight away.`}
      />
      <RoleEditor
        id={role._id}
        initial={{ name: role.name, description: role.description ?? "", tone: role.tone, scope: role.scope, requiresTeam: role.requiresTeam, market: role.market ?? "", permissions: role.permissions }}
        actor={{ permissions: [...user.permissions], scope: user.scope, markets: [...user.markets] }}
      />
    </>
  );
}
