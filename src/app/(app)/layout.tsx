import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { NAV_ITEMS } from "@/components/layout/nav";
import { Shell } from "@/components/layout/Shell";
import { getCompanyProfile } from "@/services/settings.service";

/** Signed-in area: every page inside (app)/ gets the sidebar, top bar and notifications. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const company = await getCompanyProfile();
  const nav = NAV_ITEMS.filter((item) => !item.permission || can(user, item.permission)).map(({ permission: _p, ...item }) => item);
  return (
    <Shell nav={nav} user={{ name: user.name, role: user.roleName }} company={company}>
      {children}
    </Shell>
  );
}
