import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import {
  createServerPocketBase,
  mapPocketBaseUserToAdminUser,
} from "@/lib/pocketbase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_ACTIONS = new Set(["publish", "update", "unpublish", "delete"]);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ARTICLE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

interface RevalidatePayload {
  action: "publish" | "update" | "unpublish" | "delete";
  articleId?: string;
  slug?: string;
  previousSlug?: string;
}

function constantTimeSecretEqual(provided: string, expected: string): boolean {
  const providedDigest = crypto.createHash("sha256").update(provided, "utf8").digest();
  const expectedDigest = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function jsonResponse(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

async function authorizeRequest(
  request: NextRequest
): Promise<{ ok: true; method: "secret" | "admin-session" } | { ok: false; response: NextResponse }> {
  const secretHeader = request.headers.get("x-revalidation-secret")?.trim() ?? "";
  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch ? bearerMatch[1].trim() : "";

  // Path A: Server-to-server shared secret authentication
  if (secretHeader || !bearerToken) {
    const configuredSecret = process.env.BLOG_REVALIDATION_SECRET?.trim() ?? "";
    if (!configuredSecret) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: "REVALIDATION_NOT_CONFIGURED",
            message: "La variable privada BLOG_REVALIDATION_SECRET no está configurada en el servidor.",
          },
          503
        ),
      };
    }

    if (!secretHeader || !constantTimeSecretEqual(secretHeader, configuredSecret)) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: "UNAUTHORIZED",
            message: "No autorizado.",
          },
          401
        ),
      };
    }

    return { ok: true, method: "secret" };
  }

  // Path B: Authenticated same-origin CMS admin session verified against PocketBase
  try {
    const pb = createServerPocketBase();
    pb.authStore.save(bearerToken, null);
    const refreshed = await pb.collection("users").authRefresh();
    const user = mapPocketBaseUserToAdminUser(refreshed.record);

    if (!user) {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: "UNAUTHORIZED",
            message: "Sesión editorial inválida o expirada.",
          },
          401
        ),
      };
    }

    if (user.role !== "admin") {
      return {
        ok: false,
        response: jsonResponse(
          {
            ok: false,
            code: "FORBIDDEN",
            message: "Solo un administrador puede revalidar el blog público.",
          },
          403
        ),
      };
    }

    return { ok: true, method: "admin-session" };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          code: "UNAUTHORIZED",
          message: "No se pudo verificar la sesión administrativa.",
        },
        401
      ),
    };
  }
}

function parseAndValidatePayload(
  raw: unknown
): { ok: true; data: RevalidatePayload } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, message: "El cuerpo de la solicitud debe ser un objeto JSON." };
  }

  const record = raw as Record<string, unknown>;

  // Explicitly reject arbitrary client-supplied paths
  if ("path" in record || "paths" in record || "url" in record || "urls" in record) {
    return {
      ok: false,
      message: "No se permiten rutas arbitrarias; envía únicamente action, articleId y slugs.",
    };
  }

  const action = typeof record.action === "string" ? record.action.trim() : "";
  if (!ALLOWED_ACTIONS.has(action)) {
    return {
      ok: false,
      message: "Acción inválida. Valores permitidos: publish, update, unpublish, delete.",
    };
  }

  let articleId: string | undefined;
  if (record.articleId !== undefined && record.articleId !== null && record.articleId !== "") {
    if (typeof record.articleId !== "string" || !ARTICLE_ID_RE.test(record.articleId.trim())) {
      return { ok: false, message: "articleId tiene un formato inválido." };
    }
    articleId = record.articleId.trim();
  }

  let slug: string | undefined;
  if (record.slug !== undefined && record.slug !== null && record.slug !== "") {
    if (typeof record.slug !== "string") {
      return { ok: false, message: "slug debe ser una cadena de texto." };
    }
    const normalized = record.slug.trim().toLowerCase();
    if (!SLUG_RE.test(normalized)) {
      return { ok: false, message: "slug contiene caracteres inválidos." };
    }
    slug = normalized;
  }

  let previousSlug: string | undefined;
  if (
    record.previousSlug !== undefined &&
    record.previousSlug !== null &&
    record.previousSlug !== ""
  ) {
    if (typeof record.previousSlug !== "string") {
      return { ok: false, message: "previousSlug debe ser una cadena de texto." };
    }
    const normalized = record.previousSlug.trim().toLowerCase();
    if (!SLUG_RE.test(normalized)) {
      return { ok: false, message: "previousSlug contiene caracteres inválidos." };
    }
    previousSlug = normalized;
  }

  if (!slug && !previousSlug) {
    return {
      ok: false,
      message: "Debes proporcionar al menos un slug o previousSlug válido.",
    };
  }

  return {
    ok: true,
    data: {
      action: action as RevalidatePayload["action"],
      articleId,
      slug,
      previousSlug,
    },
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await authorizeRequest(request);
  if (!auth.ok) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      {
        ok: false,
        code: "INVALID_JSON",
        message: "El cuerpo de la solicitud no es JSON válido.",
      },
      400
    );
  }

  const parsed = parseAndValidatePayload(body);
  if (!parsed.ok) {
    return jsonResponse(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.message,
      },
      400
    );
  }

  const { action, slug, previousSlug } = parsed.data;
  const affectedSlugs = Array.from(
    new Set([slug, previousSlug].filter((s): s is string => Boolean(s)))
  );

  const revalidatedPaths: string[] = ["/blog/"];

  try {
    // Invalidate public blog listing (concrete path, no second `type` arg)
    revalidatePath("/blog");

    // Invalidate each affected concrete article route (current and/or previous slug)
    for (const targetSlug of affectedSlugs) {
      revalidatePath(`/blog/${targetSlug}`);
      revalidatedPaths.push(`/blog/${targetSlug}/`);
    }

    return jsonResponse(
      {
        ok: true,
        action,
        revalidatedPaths,
      },
      200
    );
  } catch {
    return jsonResponse(
      {
        ok: false,
        code: "REVALIDATION_ERROR",
        message: "No se pudo completar la revalidación del blog en el servidor.",
      },
      500
    );
  }
}
