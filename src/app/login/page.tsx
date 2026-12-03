import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Form } from "@/components/forms/Form";
import { getCompanyProfile } from "@/services/settings.service";
import { needsSetup } from "@/services/setup.service";
import { Icon, type IconName } from "@/components/ui/Icon";

export const metadata = { title: "Sign in" };


const HIGHLIGHTS: { icon: IconName; title: string; text: string }[] = [
  { icon: "leads", title: "Every lead in one place", text: "Capture, import and assign leads without duplicates." },
  { icon: "appointments", title: "Never miss a meeting", text: "Calendar, reminders and outcomes for every appointment." },
  { icon: "attendance", title: "Your team, in one place", text: "Attendance, leave and payroll without spreadsheets." },
  { icon: "reports", title: "Know what's working", text: "Live dashboards and reports for the whole team." },
];

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  // Brand-new database with no accounts yet → first-run setup.
  if (await needsSetup().catch(() => false)) redirect("/setup");
  const { name: appName, tagline } = await getCompanyProfile();
  const logo = appName.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  const params = await searchParams;
  const next = typeof params.next === "string" && params.next.startsWith("/") && !params.next.startsWith("//") ? params.next : "/";

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-snow lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-accent/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-violet-600/30 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 shadow-lg">
            <span className="text-sm font-bold">{logo}</span>
          </span>
          <span>
            <span className="block text-lg font-semibold tracking-tight">{appName}</span>
            {tagline && <span className="block text-xs text-snow/60">{tagline}</span>}
          </span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Turn every lead into a lasting client.</h2>
          <ul className="mt-10 space-y-6">
            {HIGHLIGHTS.map((h) => (
              <li key={h.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-snow/10 ring-1 ring-snow/15">
                  <Icon name={h.icon} className="h-5 w-5 text-brand-300" />
                </span>
                <div>
                  <p className="font-medium">{h.title}</p>
                  <p className="text-sm text-snow/60">{h.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-snow/45">© {new Date().getFullYear()} {appName}</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-snow">
              <span className="text-sm font-bold">{logo}</span>
            </span>
            <span className="text-lg font-semibold tracking-tight">{appName}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mb-8 mt-1.5 text-sm text-slate-500">Sign in with your work email to continue.</p>
          {params.expired && (
            <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">Your session has expired, please sign in again.</p>
          )}
          <Form
            fields={[
              { name: "email", label: "Email", type: "email", required: true, placeholder: "you@company.com" },
              { name: "password", label: "Password", type: "password", required: true, placeholder: "••••••••" },
            ]}
            action={{ url: "/api/auth/login", submitLabel: "Sign in", redirect: next, block: true }}
          />
          <p className="mt-8 text-center text-xs text-slate-400">Forgot your password? Ask your admin to reset it.</p>
        </div>
      </main>
    </div>
  );
}
