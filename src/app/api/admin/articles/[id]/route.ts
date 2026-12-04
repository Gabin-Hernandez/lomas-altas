import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  authorizeApiRequest,
  buildSessionCookieOptions,
} from "@/lib/admin/session";
import type { ArticleContentFormat, ArticleFormInput, ArticleStatus } from "@/lib/admin/types";
import {
  pbAdminDeleteArticle,
  pbAdminGetArticleById,
  pbAdminUpdateArticle,
} from "@/lib/pocketbase/articles";

function attachRefreshedCookie(response: NextResponse, refreshedToken: string | null) {
  if (!refreshedToken) return response;
  const opts = buildSessionCookieOptions(refreshedToken);
  response.cookies.set(opts.name, refreshedToken, {
    httpOnly: opts.httpOnly,
    secure: opts.secure,
    sameSite: opts.sameSite,
    path: opts.path,
    maxAge: opts.maxAge,
  });
  return response;
}

function errorStatus(code: string, message: string): number {
  if (code === "UNAUTHORIZED") return 401;
  if (code === "FORBIDDEN") return 403;
  if (code === "NOT_FOUND") return 404;
  if (code === "VALIDATION_ERROR") {
    return message.toLowerCase().includes("slug") && message.toLowerCase().includes("existe")
      ? 409
      : 400;
  }
  return 500;
}

type UpdatePayload = Partial<ArticleFormInput> & { authorUser?: string };

async function parseUpdatePayload(
  request: Request
): Promise<{ input: UpdatePayload; imageFile: File | null } | null> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const rawFile = form.get("featuredImage");
    const imageFile = rawFile instanceof File && rawFile.size > 0 ? rawFile : null;

    const input: UpdatePayload = {};
    if (form.has("title")) input.title = String(form.get("title") ?? "");
    if (form.has("slug")) input.slug = String(form.get("slug") ?? "");
    if (form.has("excerpt")) input.excerpt = String(form.get("excerpt") ?? "");
    if (form.has("content")) input.content = String(form.get("content") ?? "");
    if (form.has("contentFormat")) {
      input.contentFormat = String(form.get("contentFormat") ?? "plain") as ArticleContentFormat;
    }
    if (form.has("featuredImageAlt")) {
      input.featuredImageAlt = String(form.get("featuredImageAlt") ?? "");
    }
    if (form.has("category")) input.category = String(form.get("category") ?? "");
    if (form.has("author")) input.author = String(form.get("author") ?? "");
    if (form.has("authorUser")) input.authorUser = String(form.get("authorUser") ?? "");
    if (form.has("publishedAt")) input.publishedAt = String(form.get("publishedAt") ?? "");
    if (form.has("status")) input.status = String(form.get("status") ?? "draft") as ArticleStatus;
    if (form.has("seoTitle")) input.seoTitle = String(form.get("seoTitle") ?? "");
    if (form.has("seoDescription")) input.seoDescription = String(form.get("seoDescription") ?? "");
    if (form.has("tags")) {
      const rawTags = form.get("tags");
      if (typeof rawTags === "string" && rawTags.trim()) {
        try {
          const parsed = JSON.parse(rawTags);
          if (Array.isArray(parsed)) {
            input.tags = parsed.filter((t): t is string => typeof t === "string");
          }
        } catch {
          // ignore malformed tags
        }
      }
    }

    return { input, imageFile };
  }

  try {
    const body = (await request.json()) as UpdatePayload;
    return { input: body ?? {}, imageFile: null };
  } catch {
    return null;
  }
}

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await authorizeApiRequest({ permission: "articles:read" });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  const result = await pbAdminGetArticleById(auth.pb, id);
  if (!result.ok) {
    return NextResponse.json(result, { status: errorStatus(result.code, result.message) });
  }
  if (!result.data) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", message: "Artículo no encontrado." },
      { status: 404 }
    );
  }

  return attachRefreshedCookie(
    NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } }),
    auth.refreshedToken
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Origen de solicitud no autorizado." },
      { status: 403 }
    );
  }

  const auth = await authorizeApiRequest({ permission: "articles:update" });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  const parsed = await parseUpdatePayload(request);
  if (!parsed) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const before = await pbAdminGetArticleById(auth.pb, id);
  const previousSlug = before.ok && before.data ? before.data.slug : null;

  const result = await pbAdminUpdateArticle(auth.pb, auth.user, id, parsed.input, parsed.imageFile);
  if (!result.ok) {
    return NextResponse.json(result, { status: errorStatus(result.code, result.message) });
  }

  revalidatePath("/blog");
  if (previousSlug) revalidatePath(`/blog/${previousSlug}`);
  revalidatePath(`/blog/${result.data.slug}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/articulos");
  revalidatePath(`/admin/articulos/${id}`);

  return attachRefreshedCookie(
    NextResponse.json(result, { status: 200 }),
    auth.refreshedToken
  );
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Origen de solicitud no autorizado." },
      { status: 403 }
    );
  }

  const auth = await authorizeApiRequest({
    permission: "articles:delete",
    roles: ["admin"],
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: auth.message },
      { status: auth.status }
    );
  }

  const { id } = await context.params;
  const result = await pbAdminDeleteArticle(auth.pb, auth.user, id);
  if (!result.ok) {
    return NextResponse.json(result, { status: errorStatus(result.code, result.message) });
  }

  revalidatePath("/blog");
  if (result.data.deletedSlug) {
    revalidatePath(`/blog/${result.data.deletedSlug}`);
  }
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/articulos");

  return attachRefreshedCookie(
    NextResponse.json({ ok: true, data: null }, { status: 200 }),
    auth.refreshedToken
  );
}
