// Bevidst almindelig JavaScript (ikke .ts), så `next start` ikke behøver TypeScript i produktions-imaget.

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Permissions-Policy", value: "geolocation=(), microphone=(), interest-cohort=()" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  agentRules: false,
  // Native og fil-afhængige pakker må ikke bundtes.
  serverExternalPackages: ["better-sqlite3", "sharp", "pdfkit", "heic-decode", "exifr", "nodemailer", "yazl", "yauzl"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
};

export default nextConfig;
