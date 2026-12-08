import type { NextConfig } from "next";

const BASE_SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const ADMIN_FRAME_GUARD_HEADERS = [
  ...BASE_SECURITY_HEADERS,
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const nextConfig: NextConfig = {
  allowedDevOrigins: ["localhost", "127.0.0.1", "*.localhost"],
  serverExternalPackages: ["pg", "bcryptjs", "ioredis"],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: BASE_SECURITY_HEADERS,
      },
      {
        source: "/superman/:path*",
        headers: ADMIN_FRAME_GUARD_HEADERS,
      },
      {
        source: "/agency/:path*",
        headers: ADMIN_FRAME_GUARD_HEADERS,
      },
      {
        source: "/dashboard/:path*",
        headers: ADMIN_FRAME_GUARD_HEADERS,
      },
      {
        source: "/login",
        headers: ADMIN_FRAME_GUARD_HEADERS,
      },
      {
        source: "/:accountSlug/:eventSlug",
        headers: [
          ...BASE_SECURITY_HEADERS,
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
      {
        source: "/:accountSlug",
        headers: [
          ...BASE_SECURITY_HEADERS,
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
      {
        source: "/p/:agencySlug/:accountSlug/:eventSlug",
        headers: [
          ...BASE_SECURITY_HEADERS,
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
      {
        source: "/p/:agencySlug/:accountSlug",
        headers: [
          ...BASE_SECURITY_HEADERS,
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
    ];
  },
};

export default nextConfig;
