import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Security headers on every response.
 * CSP: only our own origin may load scripts, styles, images and make requests; the page can't be framed.
 * 'unsafe-inline' scripts are needed for Next.js hydration data and the theme boot script;
 * 'unsafe-eval' only in development (React Refresh).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  // Self-contained server build: runs on Vercel, Docker, AWS (ECS/App Runner/EC2) alike.
  output: "standalone",
  serverExternalPackages: ["exceljs", "nodemailer", "imapflow", "cloudinary"],
  poweredByHeader: false,
  experimental: {
    // The proxy buffers request bodies up to this size; must fit a 10 MB email attachment plus multipart overhead.
    proxyClientMaxBodySize: "15mb",
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // API responses (personal data) must never be cached by browsers or proxies.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }] },
    ];
  },
};

export default nextConfig;
