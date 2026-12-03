import { redirect } from "next/navigation";
import { Form } from "@/components/forms/Form";
import { Icon } from "@/components/ui/Icon";
import { needsSetup, setupKeyConfigured } from "@/services/setup.service";

export const metadata = { title: "Set up" };
export const dynamic = "force-dynamic";

/**
 * First-run setup: shown only while the database has no accounts. Creates the first Admin
 * (protected by the setup key) and signs them in. Afterwards this page just redirects to sign-in.
 */
export default async function SetupPage() {
  if (!(await needsSetup())) redirect("/login");
  const keyReady = setupKeyConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5">
        <div className="mb-6 flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-violet-500 text-snow">
            <Icon name="shield" className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">Welcome — let&apos;s set up your CRM</h1>
            <p className="mt-1 text-sm text-slate-500">This database is empty. Create the first Admin account; you can add everyone else from Employee Management. This page closes for good once it&apos;s done.</p>
          </div>
        </div>

        {keyReady ? (
          <Form
            fields={[
              {
                name: "setupKey",
                label: "Setup key",
                type: "password",
                required: true,
                help: "The CRON_SECRET value from your hosting settings (Vercel → Settings → Environment Variables). It proves you own this server.",
              },
              { name: "companyName", label: "Company name", maxLength: 40, placeholder: "e.g. Leonidas Smart Solutions", help: "Shown in the sidebar and on the sign-in page. You can change it later." },
              { name: "name", label: "Your full name", required: true, personName: true, maxLength: 100 },
              { name: "email", label: "Your email (you sign in with this)", type: "email", required: true },
              { name: "password", label: "Password", type: "password", required: true, strongPassword: true, help: "At least 8 characters with a letter and a number." },
              { name: "confirmPassword", label: "Confirm password", type: "password", required: true, sameAs: { field: "password", message: "Passwords don't match" } },
            ]}
            action={{ url: "/api/setup", submitLabel: "Create admin and sign in", block: true }}
          />
        ) : (
          <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-medium">One step first</p>
            <p className="mt-1">Add a <code>CRON_SECRET</code> (or <code>SETUP_KEY</code>) environment variable of at least 8 characters on your server, redeploy, then reload this page. You&apos;ll type that value here to prove you own the server.</p>
          </div>
        )}
      </div>
    </main>
  );
}
