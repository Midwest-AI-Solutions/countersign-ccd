import type { NextConfig } from "next";

const facilitatorUrl = process.env.FACILITATOR_INTERNAL_URL || "http://127.0.0.1:4020";
const merchantUrl = process.env.MERCHANT_INTERNAL_URL || "http://127.0.0.1:4021";
const agentUrl = process.env.AGENT_INTERNAL_URL || "http://127.0.0.1:4022";

const nextConfig: NextConfig = {
  transpilePackages: ["@countersign-ccd/shared"],
  allowedDevOrigins: ["*.trycloudflare.com", "localhost", "127.0.0.1"],
  experimental: {
    proxyTimeout: 120_000,
  },
  async rewrites() {
    return [
      {
        source: "/api/facilitator/:path*",
        destination: `${facilitatorUrl}/:path*`,
      },
      {
        source: "/api/merchant/:path*",
        destination: `${merchantUrl}/:path*`,
      },
      {
        source: "/api/agent/:path*",
        destination: `${agentUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
