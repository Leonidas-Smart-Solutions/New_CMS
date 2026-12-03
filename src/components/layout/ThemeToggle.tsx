"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";

export type ThemeMode = "light" | "dark" | "system";
const KEY = "theme";

function readMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

/** Puts .dark on <html> for the chosen mode (system = follow the OS), with a brief colour transition. */
function apply(mode: ThemeMode) {
  const root = document.documentElement;
  const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.add("theme-transition");
  window.setTimeout(() => root.classList.remove("theme-transition"), 300);
  root.classList.toggle("dark", dark);
}

/** Shared theme state: every switch on the page stays in sync. */
function useTheme() {
  const [mode, setMode] = useState<ThemeMode>("system");
  useEffect(() => {
    setMode(readMode());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onOs = () => readMode() === "system" && apply("system");
    const onSync = () => setMode(readMode());
    media.addEventListener("change", onOs);
    window.addEventListener("theme-change", onSync);
    return () => {
      media.removeEventListener("change", onOs);
      window.removeEventListener("theme-change", onSync);
    };
  }, []);
  const choose = (next: ThemeMode) => {
    try {
      if (next === "system") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      /* private mode: still switch for this page */
    }
    apply(next);
    setMode(next);
    window.dispatchEvent(new Event("theme-change"));
  };
  const flip = () => choose(document.documentElement.classList.contains("dark") ? "light" : "dark");
  return { mode, choose, flip };
}

/**
 * Sun/moon slider. Its position comes from the `.dark` class on <html> (set before paint),
 * so it is right on first load and never jumps after hydration.
 */
function Slider({ onClick, size = "md" }: { onClick: () => void; size?: "sm" | "md" }) {
  const track = size === "sm" ? "h-6 w-11" : "h-7 w-[52px]";
  const knob = size === "sm" ? "h-5 w-5 dark:translate-x-5" : "h-6 w-6 dark:translate-x-6";
  return (
    <button
      type="button"
      role="switch"
      aria-label="Dark mode"
      title="Switch light / dark"
      onClick={onClick}
      className={`group relative inline-flex shrink-0 items-center rounded-full p-0.5 ring-1 ring-inset transition-colors duration-300 ${track}
        bg-gradient-to-r from-sky-200 to-amber-100 ring-amber-200/80
        dark:from-brand-950 dark:to-[#1e1b4b] dark:ring-brand-500/40`}
    >
      {/* Stars, only at night */}
      <span className="pointer-events-none absolute left-2 top-1.5 h-0.5 w-0.5 rounded-full bg-snow opacity-0 transition-opacity duration-300 dark:opacity-90" />
      <span className="pointer-events-none absolute left-3.5 bottom-1.5 h-[3px] w-[3px] rounded-full bg-snow opacity-0 transition-opacity duration-300 dark:opacity-70" />
      <span className="pointer-events-none absolute left-[22px] top-2 h-0.5 w-0.5 rounded-full bg-snow opacity-0 transition-opacity duration-300 dark:opacity-60" />
      {/* Knob */}
      <span
        className={`relative flex items-center justify-center rounded-full bg-snow shadow-md shadow-amber-500/30 transition-all duration-300 ease-out group-active:scale-90 ${knob}
          dark:bg-brand-500 dark:shadow-brand-500/40`}
      >
        <Icon name="sun" className="h-3.5 w-3.5 text-amber-500 transition-all duration-300 dark:rotate-90 dark:scale-0 dark:opacity-0" />
        <Icon name="moon" className="absolute h-3.5 w-3.5 rotate-[-90deg] scale-0 text-snow opacity-0 transition-all duration-300 dark:rotate-0 dark:scale-100 dark:opacity-100" />
      </span>
    </button>
  );
}

/** Sidebar footer row: "Dark mode" + slider (+ "Auto" to follow the computer again). In the icon rail, just the slider. */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const { mode, choose, flip } = useTheme();
  if (compact) {
    return (
      <div className="flex justify-center">
        <Slider onClick={flip} size="sm" />
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5">
      <span className="flex items-center gap-2 text-sm font-medium text-slate-600">
        <Icon name="moon" className="h-4 w-4 text-slate-400" />
        Dark mode
        {mode === "system" ? (
          <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500" title="Following your computer's setting">
            Auto
          </span>
        ) : (
          <button type="button" onClick={() => choose("system")} className="text-[11px] font-medium text-brand-600 hover:underline" title="Follow your computer's light/dark setting">
            Auto
          </button>
        )}
      </span>
      <Slider onClick={flip} />
    </div>
  );
}

/** Top-bar switch. */
export function ThemeButton() {
  const { flip } = useTheme();
  return (
    <div className="px-1">
      <Slider onClick={flip} />
    </div>
  );
}
