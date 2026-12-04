import { NextResponse } from "next/server";
import { validateLoginCredentials } from "@/lib/admin/auth";
import {
  assertSameOrigin,
  buildSessionCookieOptions,
} from "@/lib/admin/session";
import {
  createServerPocketBase,
  mapPocketBaseUserToAdminUser,
} from "@/lib/pocketbase/server";

const GENERIC_INVALID_CREDENTIALS_MESSAGE =
  "Correo electrónico o contraseña incorrectos.";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", message: "Origen de solicitud no autorizado." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "Solicitud inválida." },
      { status: 400 }
    );
  }

  const email =
    typeof (body as { email?: unknown })?.email === "string"
      ? (body as { email: string }).email.trim()
      : "";
  const password =
    typeof (body as { password?: unknown })?.password === "string"
      ? (body as { password: string }).password
      : "";

  const validationErrors = validateLoginCredentials({ email, password });
  if (validationErrors.email || validationErrors.password) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        message: validationErrors.email ?? validationErrors.password ?? "Credenciales inválidas.",
      },
      { status: 400 }
    );
  }

  try {
    const pb = createServerPocketBase();
    const authData = await pb.collection("users").authWithPassword(email, password);
    const user = mapPocketBaseUserToAdminUser(authData.record);

    if (!user) {
      return NextResponse.json(
        { ok: false, code: "UNAUTHORIZED", message: GENERIC_INVALID_CREDENTIALS_MESSAGE },
        { status: 401 }
      );
    }

    const response = NextResponse.json(
      {
        ok: true,
        data: {
          status: "authenticated" as const,
          user,
        },
      },
      { status: 200 }
    );

    const cookieOptions = buildSessionCookieOptions(authData.token);
    response.cookies.set(cookieOptions.name, authData.token, {
      httpOnly: cookieOptions.httpOnly,
      secure: cookieOptions.secure,
      sameSite: cookieOptions.sameSite,
      path: cookieOptions.path,
      maxAge: cookieOptions.maxAge,
    });

    return response;
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === "number"
        ? (err as { status: number }).status
        : 500;

    if (status === 400 || status === 401 || status === 403) {
      return NextResponse.json(
        { ok: false, code: "UNAUTHORIZED", message: GENERIC_INVALID_CREDENTIALS_MESSAGE },
        { status: 401 }
      );
    }

    return NextResponse.json(
      {
        ok: false,
        code: "UNKNOWN_ERROR",
        message: "No se pudo conectar con el servicio de autenticación. Intenta nuevamente.",
      },
      { status: 502 }
    );
  }
}
