import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";
import { MARKETS, WORK_MARKETS, calendarOf, marketsOf, type Market } from "@/lib/constants";
import { can, mayManageRole } from "@/lib/permissions";
import { param } from "@/lib/query";
import { listTeams, listUsers, teamOptions, userOptions, workforceSummary } from "@/services/user.service";
import { roleDirectory } from "@/services/role.service";
import { Card, PageHeader, StatCard } from "@/components/ui/Card";
import { Person } from "@/components/ui/Avatar";
import { Badge, OptionBadge } from "@/components/ui/Badge";
import { DataTable, Pagination } from "@/components/ui/DataTable";
import { ActionButton } from "@/components/forms/ActionButton";
import { FilterBar, Tabs } from "@/components/forms/FilterBar";
import { employeeFields, optionsOf, teamFields } from "@/components/forms/definitions";
import { EmployeeDocuments } from "@/components/crm/EmployeeDocuments";

export const metadata = { title: "Employee Management" };

export default async function EmployeesPage({ searchParams }: PageProps<"/employees">) {
  const user = await requireUser("employees.view");
  const params = await searchParams;
  const tab = param(params, "tab") ?? "employees";
  const manage = can(user, "employees.manage");
  const [workforce, roles, users, teams, teamOpts, managers, everyone] = await Promise.all([
    workforceSummary(user),
    roleDirectory(),
    listUsers(user, params),
    listTeams(user),
    teamOptions(user),
    userOptions(user, "teams.lead"),
    manage ? userOptions(user, "leads.receive", "followups.receive", "clients.own", "appointments.attend", "leads.assign") : Promise.resolve([]),
  ]);
  // Nobody can give or manage a role with admin powers they lack (e.g. HR can't touch Admin accounts).
  const roleOpts = roles.list.filter((r) => mayManageRole(user, r)).map((r) => ({ value: r.key, label: r.name }));
  const teamRoles = roles.list.filter((r) => r.requiresTeam).map((r) => r.key);
  const lockedRoles = Object.fromEntries(roles.list.filter((r) => r.market).map((r) => [r.key, r.market as Market]));
  // Edit only people whose role you may manage and who work on no market outside yours.
  const canEdit = (role: string, workMarket?: string | null) => manage && mayManageRole(user, roles.get(role)) && marketsOf(workMarket).every((m) => user.markets.includes(m));
  // Documents: same people they could manage, within their team (unless scope "all") and markets — the API checks again.
  const docsView = can(user, "documents.view");
  const canSeeDocs = (u: (typeof users.data)[number]) => docsView && mayManageRole(user, roles.get(u.role)) && user.markets.includes(calendarOf(u));
  const canManageDocs = (u: (typeof users.data)[number]) =>
    can(user, "documents.manage") && canSeeDocs(u) && marketsOf(u.workMarket).every((m) => user.markets.includes(m)) && (u._id !== user.id || can(user, "people.editSelf"));

  return (
    <>
      <PageHeader
        title="Employee Management"
        icon="employees"
        actions={
          manage &&
          (tab === "teams" ? (
            <ActionButton label="+ Add team" fields={teamFields(managers)} action={{ url: "/api/teams" }} />
          ) : (
            <ActionButton label="+ Add employee" columns={2} fields={employeeFields(teamOpts, undefined, roleOpts, teamRoles, lockedRoles, user.markets)} action={{ url: "/api/users" }} />
          ))
        }
      />
      {/* Who works where: click a card to list those people */}
      <section aria-label="Who works where" className="mb-5 space-y-2">
        <h2 className="text-sm font-semibold text-slate-700">
          Who works where <span className="font-normal text-slate-500">· {workforce.total} active</span>
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatCard label="Domestic only" value={workforce.worksOn.domestic} icon="employees" tone="teal" href="/employees?market=domestic" hint="Sees domestic leads & clients" />
          <StatCard
            label="International only"
            value={workforce.worksOn.international}
            icon="employees"
            tone="indigo"
            href="/employees?market=international"
            hint="Sees international leads & clients"
          />
          <StatCard label="Both markets" value={workforce.worksOn.both} icon="employees" tone="purple" href="/employees?market=both" hint="Sees everything" />
          <StatCard label="Domestic calendar" value={workforce.calendar.domestic} icon="attendance" tone="teal" href="/employees?calendar=domestic" hint="Attendance, leave & pay" />
          <StatCard label="International calendar" value={workforce.calendar.international} icon="attendance" tone="indigo" href="/employees?calendar=international" hint="Attendance, leave & pay" />
        </div>
      </section>
      <Card padded={false}>
        <Tabs
          name="tab"
          tabs={[
            { value: "employees", label: "Employees" },
            { value: "teams", label: "Teams" },
          ]}
        />
        {tab === "teams" ? (
          <DataTable
            rows={teams}
            empty="No teams yet."
            columns={[
              { header: "Team", cell: (t) => <span className="font-medium">{t.name}</span> },
              { header: "Manager", cell: (t) => <Person name={t.manager?.name} empty="—" /> },
              { header: "Active members", cell: (t) => t.members },
              { header: "Description", cell: (t) => t.description },
              ...(manage
                ? [
                    {
                      header: "",
                      cell: (t: (typeof teams)[number]) => (
                        <ActionButton
                          size="sm"
                          variant="secondary"
                          label="Edit"
                          title="Edit team"
                          fields={teamFields(managers, { ...t, managerId: t.manager?._id })}
                          action={{ url: `/api/teams/${t._id}`, method: "PATCH" }}
                        />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        ) : (
          <>
            <FilterBar
              filters={[
                { name: "q", label: "Search name, email, code…", type: "search" },
                { name: "role", label: "Role", type: "select", options: roles.options },
                ...(user.scope === "all" ? [{ name: "team", label: "Team", type: "select" as const, options: teamOpts }] : []),
                { name: "market", label: "Works on", type: "select", options: optionsOf(WORK_MARKETS) },
                { name: "calendar", label: "Calendar", type: "select", options: optionsOf(MARKETS) },
                {
                  name: "status",
                  label: "Status",
                  type: "select",
                  options: [
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                  ],
                },
              ]}
            />
            <DataTable
              rows={users.data}
              empty="No employees match."
              columns={[
                {
                  header: "Employee",
                  cell: (u) => (
                    <span className="font-medium">
                      <Person name={u.name} sub={`${u.employeeCode} · ${u.email}`} />
                    </span>
                  ),
                },
                { header: "Role", cell: (u) => <OptionBadge of={roles} value={u.role} /> },
                { header: "Team", cell: (u) => u.team?.name ?? "—" },
                { header: "Works on", cell: (u) => <OptionBadge of={WORK_MARKETS} value={u.workMarket ?? "both"} /> },
                { header: "Calendar", cell: (u) => <OptionBadge of={MARKETS} value={calendarOf(u)} /> },
                { header: "Last login", cell: (u) => formatDateTime(u.lastLoginAt) },
                { header: "Status", cell: (u) => (u.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>) },
                ...(manage || docsView
                  ? [
                      {
                        header: "",
                        cell: (u: (typeof users.data)[number]) => (
                          <div className="flex flex-wrap gap-1.5">
                            {canEdit(u.role, u.workMarket) && (
                              <>
                                <ActionButton
                                  size="sm"
                                  variant="secondary"
                                  label="Edit"
                                  title={`Edit ${u.name}`}
                                  columns={2}
                                  fields={employeeFields(teamOpts, { ...u, teamId: u.team?._id }, roleOpts, teamRoles, lockedRoles, user.markets)}
                                  action={{ url: `/api/users/${u._id}`, method: "PATCH" }}
                                />
                                <ActionButton
                                  size="sm"
                                  variant="ghost"
                                  label="Reset password"
                                  confirmText={`Generate a temporary password for ${u.name}? They must change it at next login.`}
                                  action={{ url: `/api/users/${u._id}/password`, showResult: true, submitLabel: "Generate" }}
                                />
                                {u.isActive ? (
                                  u._id !== user.id && (
                                    <ActionButton
                                      size="sm"
                                      variant="ghost"
                                      label="Deactivate"
                                      title={`Deactivate ${u.name}`}
                                      fields={[
                                        {
                                          name: "handoverTo",
                                          label: "Hand over their leads, follow-ups, appointments and clients to",
                                          type: "select",
                                          options: everyone.filter((p) => p.value !== u._id),
                                          help: "Required if they still own open work",
                                        },
                                      ]}
                                      action={{ url: `/api/users/${u._id}/status`, method: "PATCH", extra: { isActive: false }, submitLabel: "Deactivate" }}
                                    />
                                  )
                                ) : (
                                  <ActionButton
                                    size="sm"
                                    variant="ghost"
                                    label="Activate"
                                    confirmText={`Re-activate ${u.name}?`}
                                    action={{ url: `/api/users/${u._id}/status`, method: "PATCH", extra: { isActive: true } }}
                                  />
                                )}
                              </>
                            )}
                            {canSeeDocs(u) && <EmployeeDocuments userId={u._id} name={u.name} canManage={canManageDocs(u)} />}
                          </div>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
            <Pagination total={users.total} page={users.page} limit={users.limit} params={params} basePath="/employees" />
          </>
        )}
      </Card>
    </>
  );
}
