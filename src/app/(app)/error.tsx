"use client";

import { Button } from "@/components/ui/Button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const notFound = /doesn't exist|not found/i.test(error.message);
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">{notFound ? "Not found" : "Something went wrong"}</h1>
      <p className="max-w-md text-sm text-slate-500">
        {notFound ? "This record doesn't exist or you don't have access to it." : "Please try again. If it keeps happening, contact your Admin."}
      </p>
      {!notFound && <Button onClick={reset}>Try again</Button>}
    </div>
  );
}
