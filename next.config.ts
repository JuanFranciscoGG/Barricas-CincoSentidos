import type { NextConfig } from "next";

// Baseline hardening for every response. No full CSP (Next's inline bootstrap scripts would need
// nonces); `frame-ancestors` alone blocks clickjacking of the PIN screen and the staff panel.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : []),
];

const noStore = [
  { key: "Cache-Control", value: "private, no-store" },
  { key: "Referrer-Policy", value: "no-referrer" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Cover-photo uploads go through a server action (max file 8 MB + multipart overhead).
  experimental: { serverActions: { bodySizeLimit: "9mb" } },
  // Private barrel pages must never sit in a shared/browser cache after logout.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/wine/:path*", headers: noStore },
      { source: "/activar", headers: noStore },
      // Staff pages and the login screen carry customer and owner data: never cache them either.
      { source: "/dashboard/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
      { source: "/login", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
    ];
  },
};

export default nextConfig;
