import type { Metadata } from "next";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { getCompanyProfile } from "@/services/settings.service";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const company = await getCompanyProfile();
  return {
    title: { default: company.name, template: `%s · ${company.name}` },
    description: company.tagline || "Sales and HR in one place",
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The boot script adds .dark / data-sidebar before hydration, so React must not complain about them.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
