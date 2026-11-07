import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "pg"],
  outputFileTracingIncludes: {
    "/**": ["./prisma/dev.db"],
  },
  experimental: {
    serverActions: {
      // driver documents are uploaded one image at a time (resized client-side)
      bodySizeLimit: "6mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
