import type { NextConfig } from "next";

// Everything the site shows is its own, but for the map's tiles once a reader moves the map. (Inline scripts and styles
// have to be allowed: the pages are finished files, and the theme and the opening are set by small scripts in their head.)
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self'",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // the old ?chat=true link to the chat. Doing it here rather than in the Home page lets Home be a static
  // page, served at once from the network's edge instead of being drawn up on a far-off server for every visit
  // the map tiles kept with the site never change: browsers may keep them for a year
  async headers() {
    return [
      { source: "/map/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      // the stills and marks may be redrawn one day: kept for a day, then shown at once while a newer one is asked for
      {
        source: "/:folder(posters|brand|projects)/:file(.*\\.(?:webp|svg|png))",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=2592000" }],
      },
      // (not on the résumé: a browser's own PDF viewer will not open one that forbids plugins; nor while developing, where
      // the tools need more)
      ...(process.env.NODE_ENV === "production" ? [{ source: "/((?!resume/).*)", headers: [{ key: "Content-Security-Policy", value: POLICY }] }] : []),
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // the chat may listen; nothing here asks for the camera or the reader's whereabouts
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
        ],
      },
    ];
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
