import type { Permission } from "@/lib/permissions";
import type { IconName } from "@/components/ui/Icon";

export type NavItem = { href: string; label: string; icon: IconName; section: "Sales" | "HR" | "Manage" | "You" };

/** Main navigation (Requirement Doc §9). Items are shown only to roles with the permission (none = everyone). */
export const NAV_ITEMS: (NavItem & { permission?: Permission })[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", section: "Sales", permission: "dashboard.view" },
  { href: "/leads", label: "Leads", icon: "leads", section: "Sales", permission: "leads.view" },
  { href: "/assignment", label: "Lead Assignment", icon: "assignment", section: "Sales", permission: "leads.assign" },
  { href: "/follow-ups", label: "Follow-ups", icon: "followups", section: "Sales", permission: "followups.view" },
  { href: "/appointments", label: "Appointments", icon: "appointments", section: "Sales", permission: "appointments.view" },
  { href: "/clients", label: "Clients", icon: "clients", section: "Sales", permission: "clients.view" },
  { href: "/attendance", label: "Attendance", icon: "attendance", section: "HR", permission: "attendance.self" },
  { href: "/leaves", label: "Leaves", icon: "leave", section: "HR", permission: "leave.self" },
  { href: "/payroll", label: "Payroll", icon: "payroll", section: "HR", permission: "payroll.self" },
  { href: "/documents", label: "Documents", icon: "file", section: "HR" },
  { href: "/reports", label: "Reports", icon: "reports", section: "Manage", permission: "reports.view" },
  { href: "/employees", label: "Employee Management", icon: "employees", section: "Manage", permission: "employees.view" },
  { href: "/roles", label: "Roles & Permissions", icon: "shield", section: "Manage", permission: "roles.manage" },
  { href: "/settings", label: "Settings", icon: "settings", section: "Manage", permission: "settings.manage" },
  { href: "/notifications", label: "Notifications", icon: "bell", section: "You" },
];
