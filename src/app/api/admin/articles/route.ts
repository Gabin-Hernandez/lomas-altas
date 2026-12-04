import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  authorizeApiRequest,
  buildSessionCookieOptions,
} from "@/lib/admin/session";
import type { ArticleContentFormat, ArticleFormInput, ArticleStatus } from "@/lib/admin/types";
import { pbAdminCreateArticle, pbAdminListArticles } from "@/lib/pocketbase/articles";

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

async function parseCreatePayload(
  request: Request
): Promise<{ input: ArticleFormInput; imageFile: File | null } | null> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const rawFile = form.get("featuredImage");
    const imageFile = rawFile instanceof File && rawFile.size > 0 ? rawFile : null;

    let tags: string[] | undefined;
    const rawTags = form.get("tags");
    if (typeof rawTags === "string" && rawTags.trim()) {
      try {
        const parsed = JSON.parse(rawTags);
        if (Array.isArray(parsed)) tags = parsed.filter((t): t is string => typeof t === "string");
      } catch {
        tags = undefined;
      }
    }

    return {
      imageFile,
      input: {
        title: String(form.get("title") ?? ""),
        slug: String(form.get("slug") ?? ""),
        excerpt: String(form.get("excerpt") ?? ""),
        content: String(form.get("content") ?? ""),
        contentFormat: (String(form.get("contentFormat") ?? "plain") as ArticleContentFormat),
        featuredImage: "",
        featuredImageAlt: String(form.get("featuredImageAlt") ?? ""),
        category: String(form.get("category") ?? ""),
        tags,
        author: String(form.get("author") ?? ""),
        publishedAt: String(form.get("publishedAt") ?? ""),
        status: (String(form.get("status") ?? "draft") as ArticleStatus),
        seoTitle: String(form.get("seoTitle") ?? ""),
        seoDescription: String(form.get("seoDescription") ?? ""),
      },
    };
  }

  try {
    const body = (await request.json()) as Partial<ArticleFormInput>;
    return {
      imageFile: null,
      input: {
        title: String(body.title ?? ""),
        slug: String(body.slug ?? ""),
        excerpt: String(body.excerpt ?? ""),
        content: String(body.content ?? ""),
        contentFormat: (body.contentFormat ?? "plain") as ArticleContentFormat,
        featuredImage: String(body.featuredImage ?? ""),
        featuredImageAlt: String(body.featuredImageAlt ?? ""),
        category: String(body.category ?? ""),
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        author: String(body.author ?? ""),
        publishedAt: String(body.publishedAt ?? ""),
        status: (body.status ?? "draft") as ArticleStatus,
        seoTitle: String(body.seoTitle ?? ""),
        seoDescription: String(body.seoDescription ?? ""),
      },
    };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const auth = await authorizeApiRequest({ permission: "articles:read" });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: auth.message },
      { status: auth.status }
    );
  }

  const { searchParams } = new URL(request.url);
  const page = Number(searchParams.get("page") ?? "1") || 1;
  const pageSize = Number(searchParams.get("pageSize") ?? "50") || 50;
  const search = searchParams.get("search") ?? undefined;
  const status = (searchParams.get("status") as ArticleStatus | "all" | null) ?? "all";
  const category = searchParams.get("category") ?? "all";

  const result = await pbAdminListArticles(auth.pb, { page, pageSize, search, status, category });
  if (!result.ok) {
    return NextResponse.json(result, { status: errorStatus(result.code, result.message) });
  }

  return attachRefreshedCookie(
    NextResponse.json(result, { status: 200, headers: { "Cache-Control": "no-store" } }),
    auth.refreshedToken
  );
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Origen de solicitud no autorizado." },
      { status: 403 }
    );
  }

  const auth = await authorizeApiRequest({ permission: "articles:create" });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: auth.message },
      { status: auth.status }
    );
  }

  const parsed = await parseCreatePayload(request);
  if (!parsed) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "Cuerpo de solicitud inválido." },
      { status: 400 }
    );
  }

  const result = await pbAdminCreateArticle(auth.pb, auth.user, parsed.input, parsed.imageFile);
  if (!result.ok) {
    return NextResponse.json(result, { status: errorStatus(result.code, result.message) });
  }

  revalidatePath("/blog");
  revalidatePath(`/blog/${result.data.slug}`);
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/articulos");

  return attachRefreshedCookie(
    NextResponse.json(result, { status: 201 }),
    auth.refreshedToken
  );
}
