import { requireUser } from "@/lib/auth";
import { ADMIN_ROLE, DATA_SCOPES, MARKETS } from "@/lib/constants";
import { PERMISSION_GROUPS, mayManageRole } from "@/lib/permissions";
import { listRoles } from "@/services/role.service";
import { Card, PageHeader } from "@/components/ui/Card";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { ActionButton } from "@/components/forms/ActionButton";

export const metadata = { title: "Roles & Permissions" };

export default async function RolesPage() {
  const user = await requireUser("roles.manage");
  const roles = await listRoles();
  const total = PERMISSION_GROUPS.reduce((n, g) => n + g.items.length, 0);

  return (
    <>
      <PageHeader
        title="Roles & Permissions"
        icon="shield"
        subtitle="A role decides what someone can open and do, and whose records they see. Give employees a role on the Employee Management page."
        actions={<ButtonLink href="/roles/new">+ New role</ButtonLink>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {roles.map((r) => {
          const locked = r.key === ADMIN_ROLE;
          const own = r.key === user.role;
          const editable = !locked && !own && mayManageRole(user, r);
          return (
            <Card key={r._id} className="flex flex-col">
              <div className="flex flex-1 flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={r.tone} dot>{r.name}</Badge>
                  {r.system && <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Built-in</span>}
                  {r.market && <OptionBadge of={MARKETS} value={r.market} />}
                </div>
                <p className="text-sm text-slate-600">{r.description || <span className="text-slate-400">No description</span>}</p>
                <dl className="mt-auto grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-400">Sees</dt>
                    <dd className="font-medium text-slate-700">{DATA_SCOPES.label(r.scope)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Permissions</dt>
                    <dd className="font-medium text-slate-700">{r.permissions.length} / {total}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Employees</dt>
                    <dd className="font-medium text-slate-700">{r.activeUsers}{r.users > r.activeUsers ? <span className="font-normal text-slate-400"> +{r.users - r.activeUsers} inactive</span> : null}</dd>
                  </div>
                </dl>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 px-5 py-3">
                {editable ? (
                  <ButtonLink size="sm" variant="secondary" href={`/roles/${r._id}`}>Edit</ButtonLink>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <Icon name="shield" className="h-3.5 w-3.5" />
                    {locked ? "Full access, locked" : own ? "Your role — another admin must change it" : "Has powers you don't have"}
                  </span>
                )}
                <ButtonLink size="sm" variant="ghost" href={`/roles/new?from=${r._id}`}>Duplicate</ButtonLink>
                {!r.system && editable && (
                  <span className="ml-auto">
                    <ActionButton
                      size="sm"
                      variant="ghost"
                      label="Delete"
                      title={`Delete ${r.name}`}
                      confirmText={r.users ? `${r.users} employee${r.users === 1 ? " has" : "s have"} this role. Give them another role before deleting it.` : `Delete the ${r.name} role? This can't be undone.`}
                      action={{ url: `/api/roles/${r._id}`, method: "DELETE", submitLabel: "Delete" }}
                    />
                  </span>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      <Card title="Who can do what" icon="shield" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs text-slate-500">
                <th className="sticky left-0 z-10 bg-white px-5 py-3 font-medium">Permission</th>
                {roles.map((r) => (
                  <th key={r._id} className="px-3 py-3 text-center font-medium whitespace-nowrap">{r.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-100 bg-slate-50/60">
                <td className="sticky left-0 z-10 bg-slate-50 px-5 py-2 text-xs font-semibold text-slate-600">Sees records of</td>
                {roles.map((r) => (
                  <td key={r._id} className="px-3 py-2 text-center text-xs text-slate-600 whitespace-nowrap">{DATA_SCOPES.label(r.scope)}</td>
                ))}
              </tr>
              {PERMISSION_GROUPS.map((g) => (
                <GroupRows key={g.key} label={g.label} items={g.items} roles={roles} />
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function GroupRows({ label, items, roles }: { label: string; items: readonly { key: string; label: string }[]; roles: { _id: string; permissions: readonly string[] }[] }) {
  return (
    <>
      <tr className="border-b border-slate-100">
        <td colSpan={roles.length + 1} className="bg-slate-50/60 px-5 pt-4 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</td>
      </tr>
      {items.map((p) => (
        <tr key={p.key} className="border-b border-slate-50 last:border-0">
          <td className="sticky left-0 z-10 bg-white px-5 py-2 text-slate-700">{p.label}</td>
          {roles.map((r) => (
            <td key={r._id} className="px-3 py-2 text-center">
              {r.permissions.includes(p.key) ? (
                <span className="text-emerald-600" aria-label="Yes">✓</span>
              ) : (
                <span className="text-slate-300" aria-label="No">–</span>
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
