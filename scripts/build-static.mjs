/**
 * Static export build script for Hostinger static hosting (`npm run build:static`).
 *
 * Preserves the full Next.js server CMS (`/admin/*`, `/api/admin/*`, `src/proxy.ts`)
 * intact in the repository while generating a clean static public site + blog
 * fetched anonymously from PocketBase into `dist/`.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const STASH_DIR = path.join(ROOT, ".static-build-stash");
const OUT_DIR = path.join(ROOT, "out");
const DIST_DIR = path.join(ROOT, "dist");
const NEXT_DIR = path.join(ROOT, ".next");

/** Server-only paths excluded temporarily during static export and always restored. */
const SERVER_ONLY_ENTRIES = [
  "src/app/admin/(panel)/articulos/[id]",
  "src/app/api",
  "src/app/internal",
  "src/proxy.ts",
];

/**
 * Minimal Apache/LiteSpeed `.htaccess` for Hostinger static hosting:
 * - Preserves case-insensitive rewrites for `/images/Amenidades/*` and `/images/Generales/*`
 * - Serves Next.js static `404.html` for missing routes / unpublished draft URLs
 * - Enables immutable caching for hashed `/_next/static/*` assets
 */
const HOSTINGER_HTACCESS = `# Lomas Altas — Static Hosting Rules (Hostinger / Apache / LiteSpeed)
DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteRule ^images/Amenidades/(.*)$ /images/amenidades/$1 [L,NC]
  RewriteRule ^images/Generales/(.*)$ /images/generales/$1 [L,NC]
</IfModule>

<IfModule mod_headers.c>
  <FilesMatch "\\.(js|css|woff2|woff|svg|png|jpg|jpeg|webp|avif|ico)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
</IfModule>
`;

function loadPocketBaseUrlFromEnvLocal() {
  if (process.env.POCKETBASE_URL?.trim()) return process.env.POCKETBASE_URL.trim();
  const envLocalPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envLocalPath)) return "";
  const content = fs.readFileSync(envLocalPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^POCKETBASE_URL=(.+)$/);
    if (match) {
      return match[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

const stashed = [];
let restored = false;

function stashServerOnlyEntries() {
  fs.rmSync(STASH_DIR, { recursive: true, force: true });
  fs.mkdirSync(STASH_DIR, { recursive: true });

  for (const rel of SERVER_ONLY_ENTRIES) {
    const srcPath = path.join(ROOT, rel);
    if (!fs.existsSync(srcPath)) continue;
    const dstPath = path.join(STASH_DIR, rel);
    fs.mkdirSync(path.dirname(dstPath), { recursive: true });
    fs.renameSync(srcPath, dstPath);
    stashed.push({ rel, srcPath, dstPath });
  }
}

function restoreServerOnlyEntries() {
  if (restored) return;
  restored = true;
  for (const entry of stashed.reverse()) {
    if (fs.existsSync(entry.dstPath)) {
      fs.mkdirSync(path.dirname(entry.srcPath), { recursive: true });
      fs.renameSync(entry.dstPath, entry.srcPath);
    }
  }
  fs.rmSync(STASH_DIR, { recursive: true, force: true });
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    restoreServerOnlyEntries();
    process.exit(130);
  });
}

async function main() {
  const pbUrl = loadPocketBaseUrlFromEnvLocal();
  if (!pbUrl) {
    console.error(
      "Error: POCKETBASE_URL is required to generate the static blog (e.g. POCKETBASE_URL=https://lomas-residencial.com)."
    );
    process.exit(1);
  }

  console.log(`[build:static] Using PocketBase URL: ${pbUrl}`);

  // Clean previous outputs
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  fs.rmSync(NEXT_DIR, { recursive: true, force: true });

  let buildSucceeded = false;

  try {
    stashServerOnlyEntries();

    const result = spawnSync("npx", ["next", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      env: {
        ...process.env,
        POCKETBASE_URL: pbUrl,
        STATIC_EXPORT: "true",
      },
    });

    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      return;
    }

    buildSucceeded = true;
  } finally {
    restoreServerOnlyEntries();
  }

  if (!buildSucceeded || !fs.existsSync(OUT_DIR)) {
    console.error("[build:static] Static export did not produce `out/`.");
    process.exit(1);
  }

  // Move generated static output into `dist/`
  fs.renameSync(OUT_DIR, DIST_DIR);

  // Remove macOS .DS_Store files copied from public/
  const removeDsStore = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) removeDsStore(full);
      else if (entry.name === ".DS_Store") fs.rmSync(full, { force: true });
    }
  };
  removeDsStore(DIST_DIR);

  // Add Hostinger .htaccess
  fs.writeFileSync(path.join(DIST_DIR, ".htaccess"), HOSTINGER_HTACCESS, "utf8");

  if (!process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
    console.warn(
      "[build:static] Note: NEXT_PUBLIC_SITE_URL was not set; canonical/OG URLs default to http://localhost:3000. Pass NEXT_PUBLIC_SITE_URL=https://<tu-dominio> for production SEO URLs."
    );
  }

  if (!process.env.NEXT_PUBLIC_POCKETBASE_URL?.trim()) {
    console.warn(
      "[build:static] Note: NEXT_PUBLIC_POCKETBASE_URL was not set in environment; client CMS requires NEXT_PUBLIC_POCKETBASE_URL at build time."
    );
  }

  // Verify exported client CMS admin shells
  const expectedAdminRoutes = [
    "admin/index.html",
    "admin/login/index.html",
    "admin/dashboard/index.html",
    "admin/articulos/index.html",
    "admin/articulos/nuevo/index.html",
    "admin/articulos/editar/index.html",
  ];
  for (const rel of expectedAdminRoutes) {
    if (!fs.existsSync(path.join(DIST_DIR, rel))) {
      console.error(`[build:static] Expected static admin route missing: dist/${rel}`);
      process.exit(1);
    }
  }

  // Basic integrity check on `dist/`
  const blogIndex = path.join(DIST_DIR, "blog", "index.html");
  if (!fs.existsSync(blogIndex)) {
    console.error("[build:static] Expected dist/blog/index.html was not generated.");
    process.exit(1);
  }

  const blogDirEntries = fs
    .readdirSync(path.join(DIST_DIR, "blog"), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(DIST_DIR, "blog", d.name, "index.html")))
    .map((d) => d.name);

  console.log(`[build:static] Static site ready in ./dist/`);
  console.log(`[build:static] Published blog articles generated (${blogDirEntries.length}):`);
  for (const slug of blogDirEntries) {
    console.log(`  - /blog/${slug}/`);
  }
}

main().catch((err) => {
  restoreServerOnlyEntries();
  console.error("[build:static] Unexpected error:", err);
  process.exit(1);
});
