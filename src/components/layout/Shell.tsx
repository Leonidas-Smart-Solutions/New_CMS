"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_TIMEZONE } from "@/lib/dates";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { NotificationBell } from "./NotificationBell";
import { UserMenu } from "./UserMenu";
import { ThemeButton, ThemeSwitch } from "./ThemeToggle";
import type { NavItem } from "./nav";

export type Company = { name: string; tagline: string };

/** "Acme Logistics" → "AL" for the logo tile. */
const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "C";

/** Desktop sidebar can collapse to icons; the choice is kept on <html data-sidebar> + localStorage. */
function useCollapsed() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(document.documentElement.dataset.sidebar === "collapsed"), []);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    try {
      localStorage.setItem("sidebar", next ? "collapsed" : "open");
    } catch {
      /* ignore */
    }
  };
  return { collapsed, toggle };
}

/** App frame: light/dark sidebar (drawer on phones) + top bar with theme, notifications and the user menu. */
export function Shell({ nav, user, company, children }: { nav: NavItem[]; user: { name: string; role: string }; company: Company; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { collapsed, toggle } = useCollapsed();
  const pathname = usePathname();
  const sections = [...new Set(nav.map((n) => n.section))];
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: APP_TIMEZONE, weekday: "long", day: "numeric", month: "long" }).format(new Date());

  /** `rail` = collapsed desktop sidebar (icons only). The mobile drawer is always full width. */
  const sidebar = (rail: boolean) => (
    <div className="flex h-full flex-col border-r border-slate-200/80 bg-white">
      {/* Brand */}
      <div className={`flex h-16 shrink-0 items-center gap-3 ${rail ? "justify-center px-2" : "px-5"}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 via-indigo-500 to-violet-500 text-sm font-bold text-snow shadow-md shadow-brand-500/30">
          {initials(company.name)}
        </span>
        {!rail && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight tracking-tight text-slate-900">{company.name}</p>
            {company.tagline && <p className="truncate text-xs text-slate-500">{company.tagline}</p>}
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className={`flex-1 space-y-5 overflow-y-auto py-3 ${rail ? "px-2" : "px-3"}`}>
        {sections.map((section) => (
          <div key={section}>
            {rail ? (
              <div className="mx-3 mb-2 border-t border-slate-200" />
            ) : (
              <p className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">{section}</p>
            )}
            <div className="space-y-0.5">
              {nav.filter((n) => n.section === section).map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={rail ? item.label : undefined}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`group relative flex items-center gap-3 rounded-xl py-2 text-sm font-medium transition ${rail ? "justify-center px-0" : "px-3"} ${
                      active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {active && <span className="absolute -left-3 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-accent" />}
                    <Icon name={item.icon} className={`h-[18px] w-[18px] shrink-0 ${active ? "text-brand-600" : "text-slate-400 group-hover:text-slate-600"}`} />
                    {!rail && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer: theme + signed-in user */}
      <div className={`space-y-3 border-t border-slate-200/80 p-3`}>
        {/* <ThemeSwitch compact={rail} /> */}
        <div className={`flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 ${rail ? "justify-center" : ""}`} title={rail ? `${user.name} · ${user.role}` : undefined}>
          <Avatar name={user.name} />
          {!rail && (
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
              <p className="text-xs text-slate-500">{user.role}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64 lg:in-data-[sidebar=collapsed]:pl-[76px] print:pl-0">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 transition-[width] duration-200 lg:block lg:in-data-[sidebar=collapsed]:w-[76px] print:hidden">
        {sidebar(collapsed)}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-2xl">{sidebar(false)}</aside>
        </div>
      )}

      <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur-md sm:px-6 print:hidden">
        <button type="button" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
          <Icon name="menu" className="h-5 w-5" />
        </button>
        <button
          type="button"
          className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 lg:block"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Icon name={collapsed ? "expand" : "collapse"} className="h-5 w-5" />
        </button>
        <p className="hidden text-sm text-slate-500 sm:block">{today}</p>
        <div className="flex-1" />
        <ThemeButton />
        <NotificationBell />
        <div className="mx-1 h-6 w-px bg-slate-200" />
        <UserMenu name={user.name} role={user.role} />
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
