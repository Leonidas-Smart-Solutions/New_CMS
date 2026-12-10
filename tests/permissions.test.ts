import { describe, expect, it } from "vitest";
import { ADMIN_PERMISSIONS, ALL_PERMISSIONS, DEFAULT_ROLES, REQUIRES, mayManageRole, withPrerequisites, withoutDependents } from "@/lib/permissions";

const role = (key: string) => DEFAULT_ROLES.find((r) => r.key === key)!;

describe("document and email file permissions", () => {
  it("exist as permissions", () => {
    for (const p of ["documents.view", "documents.manage", "companyDocs.manage", "emailFiles.manage"]) expect(ALL_PERMISSIONS).toContain(p);
  });

  it("are all given to the admin role", () => {
    for (const p of ["documents.view", "documents.manage", "companyDocs.manage", "emailFiles.manage"]) expect(ADMIN_PERMISSIONS).toContain(p);
  });

  it("HR gets employee and company document permissions by default", () => {
    expect(role("hr").permissions).toEqual(expect.arrayContaining(["documents.view", "documents.manage", "companyDocs.manage"]));
  });

  it("managers can manage shared email files; BDRs and telecallers can't", () => {
    expect(role("manager").permissions).toContain("emailFiles.manage");
    expect(role("bdr").permissions).not.toContain("emailFiles.manage");
    expect(role("telecaller").permissions).not.toContain("emailFiles.manage");
  });

  it("ticking 'manage documents' also ticks viewing documents and employees", () => {
    expect(withPrerequisites(["documents.manage"])).toEqual(expect.arrayContaining(["documents.manage", "documents.view", "employees.view"]));
  });

  it("ticking 'manage email files' also ticks sending email", () => {
    expect(withPrerequisites(["emailFiles.manage"])).toEqual(expect.arrayContaining(["leads.sendEmail", "leads.edit", "leads.view"]));
  });

  it("unticking 'view employees' removes the document permissions that depend on it", () => {
    const left = withoutDependents(["employees.view", "documents.view", "documents.manage", "companyDocs.manage"], "employees.view");
    expect(left).toEqual(["companyDocs.manage"]);
  });

  it("every default role already includes its prerequisites", () => {
    for (const r of DEFAULT_ROLES) {
      for (const p of r.permissions) {
        const need = REQUIRES[p as keyof typeof REQUIRES];
        if (need) expect(r.permissions, `${r.key}: ${p} needs ${need}`).toContain(need);
      }
    }
  });

  it("someone without settings.manage can't manage (or see documents of) an admin-level role", () => {
    const hr = { permissions: role("hr").permissions, scope: "all" as const };
    expect(mayManageRole(hr, { permissions: ["settings.manage"] })).toBe(false);
    expect(mayManageRole(hr, { permissions: ["leads.view"] })).toBe(true);
  });
});
