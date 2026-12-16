import type { NextConfig } from "next";

const DEFAULT_PRODUCTION_BACKEND_URL = "https://token-backend-gamma.vercel.app";

const backendOrigin = (
  process.env.TOKEN_BACKEND_URL?.trim() ||
  process.env.NEXT_PUBLIC_BACKEND_URL?.trim() ||
  process.env.NEXT_PUBLIC_API_URL?.trim() ||
  DEFAULT_PRODUCTION_BACKEND_URL
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return [
      {
        source: "/login/patient",
        destination: "/login",
        permanent: false,
      },
      {
        source: "/dashboard",
        destination: "/clinicdashboard",
        permanent: false,
      },
      {
        source: "/dashboard/:path*",
        destination: "/clinicdashboard/:path*",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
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
