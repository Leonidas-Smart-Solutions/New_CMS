import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui/Card";
import { Form } from "@/components/forms/Form";

export const metadata = { title: "Change password" };

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <div className="max-w-md">
      <PageHeader icon="shield" title="Change password" subtitle={`${user.name} · ${user.email}`} />
      {user.mustChangePassword && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Please set a new password before continuing.</p>
      )}
      <Card>
        <Form
          fields={[
            { name: "currentPassword", label: "Current password", type: "password", required: true },
            { name: "newPassword", label: "New password", type: "password", required: true, strongPassword: true, help: "At least 8 characters, with a letter and a number" },
            { name: "confirmPassword", label: "Confirm new password", type: "password", required: true, sameAs: { field: "newPassword", message: "Passwords don't match" } },
          ]}
          action={{ url: "/api/auth/password", submitLabel: "Update password", redirect: "/" }}
        />
      </Card>
    </div>
  );
}
