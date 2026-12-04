import type { NextConfig } from "next";

const isStaticExport = process.env.STATIC_EXPORT === "true";
const isStandaloneBuild = process.env.STANDALONE_BUILD === "true";

if (isStaticExport && isStandaloneBuild) {
  throw new Error(
    "Configuración inválida: STATIC_EXPORT=true y STANDALONE_BUILD=true son mutuamente excluyentes. Define solo una modalidad de compilación."
  );
}

const imageRewrites: NonNullable<NextConfig["rewrites"]> = async () => [
  {
    source: "/images/Amenidades/:path*",
    destination: "/images/amenidades/:path*",
  },
  {
    source: "/images/Generales/:path*",
    destination: "/images/generales/:path*",
  },
];

const nextConfig: NextConfig = isStaticExport
  ? {
      output: "export",
      trailingSlash: true,
      images: {
        unoptimized: true,
        qualities: [75, 80, 90, 100],
      },
    }
  : isStandaloneBuild
    ? {
        output: "standalone",
        trailingSlash: true,
        images: {
          unoptimized: true,
          qualities: [75, 80, 90, 100],
        },
        rewrites: imageRewrites,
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
        rewrites: imageRewrites,
      };

export default nextConfig;
