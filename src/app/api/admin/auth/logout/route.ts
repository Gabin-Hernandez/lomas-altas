import { NextResponse } from "next/server";
import { assertSameOrigin, buildClearedCookieOptions } from "@/lib/admin/session";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Origen de solicitud no autorizado." },
      { status: 403 }
    );
  }

  const response = NextResponse.json({ ok: true, data: null }, { status: 200 });
  const cleared = buildClearedCookieOptions();
  response.cookies.set(cleared.name, "", {
    httpOnly: cleared.httpOnly,
    secure: cleared.secure,
    sameSite: cleared.sameSite,
    path: cleared.path,
    maxAge: cleared.maxAge,
  });

  return response;
}
