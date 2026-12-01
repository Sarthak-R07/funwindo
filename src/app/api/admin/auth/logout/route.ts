import { NextResponse } from "next/server";
import { getAdminSessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  const cookieOptions = getAdminSessionCookieOptions(0);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieOptions.name, "", {
    httpOnly: cookieOptions.httpOnly,
    sameSite: cookieOptions.sameSite,
    secure: cookieOptions.secure,
    path: cookieOptions.path,
    maxAge: 0,
  });
  return response;
}
