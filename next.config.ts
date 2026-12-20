import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // the old ?chat=true link to the chat. Doing it here rather than in the Home page lets Home be a static
  // page, served at once from the network's edge instead of being drawn up on a far-off server for every visit
  async redirects() {
    return [{ source: "/", has: [{ type: "query", key: "chat", value: "true" }], destination: "/chat", permanent: false }];
  },
};

export default nextConfig;
