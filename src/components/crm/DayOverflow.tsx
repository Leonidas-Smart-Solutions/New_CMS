"use client";

import { useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/ui/Modal";

/**
 * "+N more" link for a calendar cell. Opens a popup with all of that day's meetings
 * (rendered on the server and passed in as children), so cells keep a fixed size.
 */
export function DayOverflow({ hidden, title, dayHref, bookHref, children }: {
  hidden: number;
  title: string;
  dayHref: string;
  bookHref: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-md bg-slate-100 px-2 py-1 text-left text-[11px] font-semibold text-slate-600 transition hover:bg-brand-50 hover:text-brand-700"
      >
        +{hidden} more
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        {/* Clicking a meeting (or a link) navigates, so close the popup too. */}
        <div className="space-y-2" onClick={(e) => (e.target as HTMLElement).closest("a") && setOpen(false)}>
          {children}
        </div>
        <div className="mt-4 flex justify-between gap-2 border-t border-slate-100 pt-4 text-sm">
          <Link href={dayHref} className="link" onClick={() => setOpen(false)}>Open day view</Link>
          <Link href={bookHref} scroll={false} className="link" onClick={() => setOpen(false)}>+ Book another</Link>
        </div>
      </Modal>
    </>
  );
}
