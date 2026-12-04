import { NextResponse, type NextRequest } from "next/server";

const AUTH_COOKIE_NAME = "pb_auth";

/**
 * Next.js 16 Proxy — optimistic edge gate for `/admin/*`.
 *
 * Checks only for the presence of the HttpOnly session cookie to perform fast
 * redirects to `/admin/login`. Cryptographic verification against PocketBase
 * and role enforcement ALWAYS happen on the server inside
 * `src/app/admin/(panel)/layout.tsx` and every `/api/admin/*` Route Handler.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/admin/login") {
    return NextResponse.next();
  }

  const hasSessionCookie = Boolean(request.cookies.get(AUTH_COOKIE_NAME)?.value);
  if (!hasSessionCookie) {
    const loginUrl = new URL("/admin/login", request.url);
    if (pathname.startsWith("/admin/") && pathname !== "/admin/dashboard") {
      loginUrl.searchParams.set("next", `${pathname}${search}`);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
