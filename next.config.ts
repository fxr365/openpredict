import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Tests run their own server beside `npm run dev`, so they need their own build folder.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // A lockfile further up this computer would otherwise be taken as the project's root.
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default config;
