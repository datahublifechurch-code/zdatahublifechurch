import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // better-sqlite3 is a native Node module — keep it out of the bundler.
  serverExternalPackages: ["better-sqlite3"],
  images: {
    // Local member photos & QR codes are served from /static, so no remote
    // domains are required for V1. Configure later if you host on a CDN.
  },
  // Web App manifest + service worker for installable PWA support.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
