import Link from "next/link";
import type { ComponentProps } from "react";

const VARIANTS = {
  primary: "bg-accent text-snow shadow-sm shadow-brand-600/30 hover:bg-accent-hover active:bg-accent-active",
  secondary: "bg-white text-slate-700 border border-slate-300 shadow-xs hover:bg-slate-50 hover:border-slate-400",
  danger: "bg-rose-600 text-snow shadow-sm shadow-rose-600/30 hover:bg-danger-hover",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
} as const;

const SIZES = { sm: "px-2.5 py-1.5 text-xs", md: "px-4 py-2 text-sm" } as const;

export type ButtonStyle = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES };

export const buttonClass = ({ variant = "primary", size = "md" }: ButtonStyle = {}, extra = "") =>
  `inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;

export function Button({ variant, size, className = "", ...props }: ComponentProps<"button"> & ButtonStyle) {
  return <button type="button" className={buttonClass({ variant, size }, className)} {...props} />;
}

export function ButtonLink({ variant, size, className = "", ...props }: ComponentProps<typeof Link> & ButtonStyle) {
  return <Link className={buttonClass({ variant, size }, className)} {...props} />;
}
