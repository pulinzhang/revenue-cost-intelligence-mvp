import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = /^(?:__Secure-)?next-auth\.session-token(?:\.\d+)?$/;

function hasSessionCookie(req: NextRequest) {
  return req.cookies.getAll().some((cookie) => SESSION_COOKIE.test(cookie.name));
}

export async function middleware(req: NextRequest) {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;

  // On Cloudflare the middleware bundle often cannot see Worker secrets.
  // A missing secret must send the visitor to /login, not NextAuth's
  // /api/auth/error configuration page.
  if (secret) {
    const token = await getToken({ req, secret });
    if (token) return NextResponse.next();
  } else if (hasSessionCookie(req)) {
    return NextResponse.next();
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  const callbackUrl = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  if (callbackUrl !== "/") {
    loginUrl.searchParams.set("callbackUrl", callbackUrl);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth|login).*)"],
};
