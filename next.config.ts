import type { NextConfig } from "next";

const isStaticExport = process.env.STATIC_EXPORT === "true";

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? {
        output: "export",
        trailingSlash: true,
        images: {
          unoptimized: true,
          qualities: [75, 80, 90, 100],
        },
      }
    : {
        images: {
          qualities: [75, 80, 90, 100],
          remotePatterns: [
            {
              protocol: "https",
              hostname: "lomas-residencial.com",
              pathname: "/api/files/**",
            },
          ],
        },
        async rewrites() {
          return [
            {
              source: "/images/Amenidades/:path*",
              destination: "/images/amenidades/:path*",
            },
            {
              source: "/images/Generales/:path*",
              destination: "/images/generales/:path*",
            },
          ];
        },
      }),
};

export default nextConfig;
