/**
 * Standalone Next.js build script compatible with Hostinger Phusion Passenger
 * (`npm run build:standalone`).
 *
 * Produces `standalone-dist/nodejs/` ready to be transferred into
 * `hbuilds/versions/<VERSION_ID>/nodejs/` on Hostinger without modifying
 * `server.js` or Passenger's external `preload-timestamp.js`.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = process.cwd();
const NEXT_DIR = path.join(ROOT, ".next");
const STANDALONE_SRC = path.join(NEXT_DIR, "standalone");
const STATIC_SRC = path.join(NEXT_DIR, "static");
const PUBLIC_SRC = path.join(ROOT, "public");
const OUTPUT_ROOT = path.join(ROOT, "standalone-dist");
const NODEJS_DIR = path.join(OUTPUT_ROOT, "nodejs");

const EXCLUDED_NAMES = new Set([
  ".DS_Store",
  "console.log",
  "stderr.log",
  "preload-timestamp.js",
]);

const EXCLUDED_EXTENSIONS = [".log", ".zip", ".bak", ".tar", ".gz"];

/**
 * Legacy server-only paths excluded temporarily during standalone build and always restored.
 * The production CMS uses client-side PocketBase auth (sessionStorage + AdminAuthGuard),
 * and Hostinger routes `/api/*` to PocketBase; keeping `src/proxy.ts` active with
 * `trailingSlash: true` would loop `/admin/login/` and block `/admin/*` without a `pb_auth` cookie.
 */
const SERVER_ONLY_ENTRIES = [
  "src/app/admin/(panel)/articulos/[id]",
  "src/app/api",
  "src/proxy.ts",
];

const STASH_DIR = path.join(ROOT, ".standalone-build-stash");
const stashed = [];
let stashCreated = false;
let restored = false;

function assertNoExistingStash() {
  if (fs.existsSync(STASH_DIR)) {
    throw new Error(
      "Se detectó un directorio previo .standalone-build-stash/. Inspecciona y recupera manualmente su contenido antes de volver a ejecutar npm run build:standalone."
    );
  }
}

function stashServerOnlyEntries() {
  assertNoExistingStash();
  fs.mkdirSync(STASH_DIR, { recursive: true });
  stashCreated = true;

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
  if (stashCreated) {
    fs.rmSync(STASH_DIR, { recursive: true, force: true });
  }
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    restoreServerOnlyEntries();
    process.exit(130);
  });
}

function shouldExcludeEntry(name) {
  if (EXCLUDED_NAMES.has(name)) return true;
  if (name === ".env" || name.startsWith(".env.")) return true;
  const lower = name.toLowerCase();
  for (const ext of EXCLUDED_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function readEnvLocalValue(key) {
  const envLocalPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envLocalPath)) return "";
  const content = fs.readFileSync(envLocalPath, "utf8");
  const pattern = new RegExp(`^${key}=(.+)$`);
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(pattern);
    if (match) {
      return match[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return "";
}

function resolveRequiredUrl(name) {
  const raw = (process.env[name]?.trim() || readEnvLocalValue(name)).trim();
  if (!raw) {
    throw new Error(
      `Variable requerida ausente: ${name}. Define ${name} (ej. https://lomas-residencial.com) antes de ejecutar npm run build:standalone.`
    );
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Variable inválida ${name}: "${raw}" no es una URL válida.`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Variable inválida ${name}: debe usar protocolo http:// o https://.`);
  }

  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1") {
    throw new Error(
      `Variable inválida ${name}: no se permite "${host}" en el artefacto standalone para evitar filtrar URLs locales en canonical, sitemap o cliente CMS.`
    );
  }

  return raw.replace(/\/+$/, "");
}

function copyFilteredDir(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (shouldExcludeEntry(entry.name)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);

    if (entry.isSymbolicLink()) {
      const target = fs.readlinkSync(srcPath);
      fs.rmSync(dstPath, { force: true });
      fs.symlinkSync(target, dstPath);
    } else if (entry.isDirectory()) {
      copyFilteredDir(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function walkFiles(dir, onEntry) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    onEntry(fullPath, entry);
    if (entry.isDirectory()) {
      walkFiles(fullPath, onEntry);
    }
  }
}

async function fetchPublishedSlugs(pbUrl) {
  const filter = encodeURIComponent("status = 'published' && publishedAt != ''");
  const url = `${pbUrl}/api/collections/articles/records?perPage=200&filter=${filter}&fields=slug`;
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(
      `No se pudo consultar PocketBase (${url}) para validar artículos publicados: HTTP ${response.status}`
    );
  }
  const data = await response.json();
  const items = Array.isArray(data?.items) ? data.items : [];
  return items
    .map((item) => (typeof item?.slug === "string" ? item.slug.trim() : ""))
    .filter(Boolean)
    .sort();
}

function assertExists(relPath, kind = "any") {
  const fullPath = path.join(NODEJS_DIR, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Falta elemento requerido en standalone-dist/nodejs/: ${relPath}`);
  }
  const stat = fs.statSync(fullPath);
  if (kind === "file" && !stat.isFile()) {
    throw new Error(`Se esperaba archivo y no directorio: standalone-dist/nodejs/${relPath}`);
  }
  if (kind === "dir" && !stat.isDirectory()) {
    throw new Error(`Se esperaba directorio y no archivo: standalone-dist/nodejs/${relPath}`);
  }
  return fullPath;
}

async function validateStandaloneOutput({ pbUrl, siteUrl }) {
  // 1. Core Passenger + Next.js standalone structure
  assertExists("server.js", "file");
  assertExists("package.json", "file");
  assertExists("node_modules", "dir");
  const buildIdPath = assertExists(".next/BUILD_ID", "file");
  assertExists(".next/server", "dir");
  assertExists(".next/static", "dir");
  assertExists("public", "dir");
  assertExists("tmp", "dir");

  if (fs.existsSync(path.join(NODEJS_DIR, "standalone"))) {
    throw new Error(
      "Anidamiento inválido detectado: existe standalone-dist/nodejs/standalone/. El contenido debe vivir directamente en nodejs/."
    );
  }

  const buildId = fs.readFileSync(buildIdPath, "utf8").trim();

  // 2. Prerendered public routes
  const appServerDir = path.join(NODEJS_DIR, ".next", "server", "app");
  const expectedPublicHtml = [
    "index.html",
    "espacios.html",
    "espacios/ta-nj-pb.html",
    "espacios/ta.html",
    "espacios/tb.html",
    "espacios/ta-ph-pb.html",
    "galeria.html",
    "contacto.html",
    "blog.html",
  ];
  for (const rel of expectedPublicHtml) {
    assertExists(path.join(".next/server/app", rel), "file");
  }

  // 3. Prerendered client CMS /admin/* routes
  const expectedAdminHtml = [
    "admin.html",
    "admin/login.html",
    "admin/dashboard.html",
    "admin/articulos.html",
    "admin/articulos/nuevo.html",
    "admin/articulos/editar.html",
  ];
  for (const rel of expectedAdminHtml) {
    assertExists(path.join(".next/server/app", rel), "file");
  }

  // 3b. On-demand blog revalidation Route Handler (must be present in standalone server)
  assertExists(".next/server/app/internal/revalidate-blog/route.js", "file");

  // 4. SEO artifacts (robots.txt and sitemap.xml)
  const robotsBodyPath = assertExists(".next/server/app/robots.txt.body", "file");
  const robotsBody = fs.readFileSync(robotsBodyPath, "utf8");
  if (!robotsBody.includes("Disallow: /admin/") || !robotsBody.includes("Disallow: /_/")) {
    throw new Error("robots.txt no contiene las reglas esperadas Disallow: /admin/ y Disallow: /_/.");
  }
  if (!robotsBody.includes(siteUrl) || robotsBody.includes("localhost")) {
    throw new Error(`robots.txt no coincide con NEXT_PUBLIC_SITE_URL (${siteUrl}) o contiene localhost.`);
  }

  const sitemapBodyPath = assertExists(".next/server/app/sitemap.xml.body", "file");
  const sitemapBody = fs.readFileSync(sitemapBodyPath, "utf8");
  if (!sitemapBody.includes(siteUrl) || sitemapBody.includes("localhost")) {
    throw new Error(`sitemap.xml no coincide con NEXT_PUBLIC_SITE_URL (${siteUrl}) o contiene localhost.`);
  }
  if (sitemapBody.includes("/admin/")) {
    throw new Error("sitemap.xml contiene rutas /admin/ indebidas.");
  }

  // 5. Dynamic PocketBase published articles cross-check (0 drafts)
  const expectedSlugs = await fetchPublishedSlugs(pbUrl);
  const blogDir = path.join(appServerDir, "blog");
  const generatedSlugs = fs.existsSync(blogDir)
    ? fs
        .readdirSync(blogDir, { withFileTypes: true })
        .filter((d) => d.isFile() && d.name.endsWith(".html"))
        .map((d) => d.name.slice(0, -".html".length))
        .sort()
    : [];

  for (const slug of expectedSlugs) {
    if (!generatedSlugs.includes(slug)) {
      throw new Error(`Falta artículo publicado en el artefacto standalone: /blog/${slug}/`);
    }
    const articleHtml = fs.readFileSync(path.join(blogDir, `${slug}.html`), "utf8");
    if (!articleHtml.includes(siteUrl) || articleHtml.includes("http://localhost:3000")) {
      throw new Error(`El artículo /blog/${slug}/ contiene URLs locales o no usa ${siteUrl}.`);
    }
    if (!sitemapBody.includes(`/blog/${slug}/`)) {
      throw new Error(`El artículo publicado /blog/${slug}/ no aparece en sitemap.xml.`);
    }
  }

  const unexpectedSlugs = generatedSlugs.filter((slug) => !expectedSlugs.includes(slug));
  if (unexpectedSlugs.length > 0) {
    throw new Error(
      `Se generaron artículos que no están publicados en PocketBase (posibles borradores): ${unexpectedSlugs.join(", ")}`
    );
  }

  // 6. Security & hygiene scan
  let fileCount = 0;
  let totalBytes = 0;
  const forbiddenFound = [];
  const jwtFound = [];

  walkFiles(NODEJS_DIR, (fullPath, entry) => {
    if (shouldExcludeEntry(entry.name)) {
      forbiddenFound.push(path.relative(NODEJS_DIR, fullPath));
    }
    if (entry.isFile()) {
      fileCount += 1;
      totalBytes += fs.statSync(fullPath).size;
      if (
        fullPath.startsWith(appServerDir) &&
        entry.name.endsWith(".html")
      ) {
        const html = fs.readFileSync(fullPath, "utf8");
        if (html.includes("eyJhbGci")) {
          jwtFound.push(path.relative(NODEJS_DIR, fullPath));
        }
      }
    }
  });

  if (forbiddenFound.length > 0) {
    throw new Error(
      `Se detectaron archivos prohibidos en standalone-dist/nodejs/: ${forbiddenFound.join(", ")}`
    );
  }
  if (jwtFound.length > 0) {
    throw new Error(
      `Se detectaron posibles tokens JWT en HTML prerenderizado: ${jwtFound.join(", ")}`
    );
  }

  return {
    buildId,
    publishedSlugs: generatedSlugs,
    fileCount,
    totalBytes,
  };
}

async function main() {
  if (process.env.STATIC_EXPORT === "true") {
    console.error(
      "[build:standalone] Error: STATIC_EXPORT=true y STANDALONE_BUILD=true son mutuamente excluyentes. Desactiva STATIC_EXPORT para ejecutar npm run build:standalone."
    );
    process.exit(1);
  }

  const pbUrl = resolveRequiredUrl("POCKETBASE_URL");
  const publicPbUrl = resolveRequiredUrl("NEXT_PUBLIC_POCKETBASE_URL");
  const siteUrl = resolveRequiredUrl("NEXT_PUBLIC_SITE_URL");

  assertNoExistingStash();

  console.log(`[build:standalone] POCKETBASE_URL: ${pbUrl}`);
  console.log(`[build:standalone] NEXT_PUBLIC_POCKETBASE_URL: ${publicPbUrl}`);
  console.log(`[build:standalone] NEXT_PUBLIC_SITE_URL: ${siteUrl}`);

  // Clean ONLY standalone output and .next
  fs.rmSync(OUTPUT_ROOT, { recursive: true, force: true });
  fs.rmSync(NEXT_DIR, { recursive: true, force: true });

  const childEnv = {
    ...process.env,
    POCKETBASE_URL: pbUrl,
    NEXT_PUBLIC_POCKETBASE_URL: publicPbUrl,
    NEXT_PUBLIC_SITE_URL: siteUrl,
    STANDALONE_BUILD: "true",
  };
  delete childEnv.STATIC_EXPORT;

  let result;
  try {
    stashServerOnlyEntries();
    result = spawnSync("npx", ["next", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      env: childEnv,
    });
  } finally {
    restoreServerOnlyEntries();
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  if (!fs.existsSync(path.join(STANDALONE_SRC, "server.js"))) {
    console.error(
      "[build:standalone] Error: Next.js no generó .next/standalone/server.js."
    );
    process.exit(1);
  }

  // Assemble standalone-dist/nodejs/ directly (no extra nesting)
  copyFilteredDir(STANDALONE_SRC, NODEJS_DIR);

  if (!fs.existsSync(STATIC_SRC)) {
    console.error("[build:standalone] Error: No se encontró .next/static/.");
    process.exit(1);
  }
  copyFilteredDir(STATIC_SRC, path.join(NODEJS_DIR, ".next", "static"));

  if (!fs.existsSync(PUBLIC_SRC)) {
    console.error("[build:standalone] Error: No se encontró public/.");
    process.exit(1);
  }
  copyFilteredDir(PUBLIC_SRC, path.join(NODEJS_DIR, "public"));

  // PassengerRestartDir requires nodejs/tmp/
  fs.mkdirSync(path.join(NODEJS_DIR, "tmp"), { recursive: true });

  // Validate assembled output
  const summary = await validateStandaloneOutput({ pbUrl, siteUrl });
  const sizeMb = (summary.totalBytes / (1024 * 1024)).toFixed(2);

  console.log("[build:standalone] Artefacto standalone listo en ./standalone-dist/nodejs/");
  console.log(`[build:standalone] BUILD_ID: ${summary.buildId}`);
  console.log(`[build:standalone] Archivos: ${summary.fileCount} (${sizeMb} MB)`);
  console.log(
    `[build:standalone] Artículos publicados validados (${summary.publishedSlugs.length}):`
  );
  for (const slug of summary.publishedSlugs) {
    console.log(`  - /blog/${slug}/`);
  }
}

main().catch((err) => {
  restoreServerOnlyEntries();
  console.error("[build:standalone] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
