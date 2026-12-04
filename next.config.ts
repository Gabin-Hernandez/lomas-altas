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

const HTML_CACHE_CONTROL =
  "public, max-age=0, s-maxage=60, stale-while-revalidate=300";

const standaloneHtmlRoutes = [
  "/",
  "/espacios/",
  "/espacios/:slug/",
  "/galeria/",
  "/contacto/",
  "/blog/",
  "/blog/:slug/",
  "/admin/",
  "/admin/:path*",
] as const;

const standaloneHeaders: NonNullable<NextConfig["headers"]> = async () =>
  standaloneHtmlRoutes.map((source) => ({
    source,
    headers: [
      {
        key: "Cache-Control",
        value: HTML_CACHE_CONTROL,
      },
    ],
  }));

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
        headers: standaloneHeaders,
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
