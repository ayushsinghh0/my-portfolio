import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the old ?chat=true link to the chat. Doing it here rather than in the Home page lets Home be a static
  // page, served at once from the network's edge instead of being drawn up on a far-off server for every visit
  // the map tiles kept with the site never change: browsers may keep them for a year
  async headers() {
    return [{ source: "/map/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }];
  },
  async redirects() {
    return [
      { source: "/", has: [{ type: "query", key: "chat", value: "true" }], destination: "/chat", permanent: false },
      // a page that no longer exists
      { source: "/account", destination: "/about", permanent: true },
    ];
  },
};

export default nextConfig;
