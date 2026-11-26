import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Default is 1MB; a handover posts six photos of up to ~300KB each.
    // Vercel's own request cap is 4.5MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
