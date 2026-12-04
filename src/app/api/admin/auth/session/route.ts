import { NextResponse } from "next/server";
import {
  buildClearedCookieOptions,
  buildSessionCookieOptions,
  getServerSession,
} from "@/lib/admin/session";

export async function GET() {
  const session = await getServerSession();

  if (session.status !== "authenticated" || !session.user) {
    const response = NextResponse.json(
      {
        status: "unauthenticated" as const,
        user: null,
        expiresAt: null,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );

    if (session.expired) {
      const cleared = buildClearedCookieOptions();
      response.cookies.set(cleared.name, "", {
        httpOnly: cleared.httpOnly,
        secure: cleared.secure,
        sameSite: cleared.sameSite,
        path: cleared.path,
        maxAge: cleared.maxAge,
      });
    }

    return response;
  }

  const response = NextResponse.json(
    {
      status: "authenticated" as const,
      user: session.user,
      expiresAt: session.expiresAt,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );

  // Renew the HttpOnly cookie whenever PocketBase issues a refreshed token
  if (session.refreshedToken) {
    const cookieOptions = buildSessionCookieOptions(session.refreshedToken);
    response.cookies.set(cookieOptions.name, session.refreshedToken, {
      httpOnly: cookieOptions.httpOnly,
      secure: cookieOptions.secure,
      sameSite: cookieOptions.sameSite,
      path: cookieOptions.path,
      maxAge: cookieOptions.maxAge,
    });
  }

  return response;
}
