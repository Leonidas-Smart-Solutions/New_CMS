import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm text-slate-500">This record doesn&apos;t exist or you don&apos;t have access to it.</p>
      <Link href="/" className="link">Back to home</Link>
    </div>
  );
}
