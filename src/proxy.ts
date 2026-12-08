import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookieName, verifySessionToken } from "@/lib/auth";
import { getDashboardPathForRole, isAgencyRole, isCustomerRole } from "@/lib/tenant-scope";

const PROTECTED_PREFIXES = ["/superman", "/agency", "/dashboard"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const requestHeaders = new Headers(request.headers);
  const incomingHost =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "localhost";
  requestHeaders.set("x-tws-host", incomingHost);

  const isProtected = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isProtected) {
    return NextResponse.next({
      request: { headers: requestHeaders },
    });
  }

  const token = request.cookies.get(getSessionCookieName())?.value;
  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifySessionToken(token);
  if (!session) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Enforce dashboard boundary by role
  if (pathname.startsWith("/superman") && session.role !== "SUPER_ADMIN") {
    return NextResponse.redirect(new URL(getDashboardPathForRole(session.role), request.url));
  }
  if (pathname.startsWith("/agency") && !isAgencyRole(session.role)) {
    return NextResponse.redirect(new URL(getDashboardPathForRole(session.role), request.url));
  }
  if (pathname.startsWith("/dashboard") && !isCustomerRole(session.role)) {
    return NextResponse.redirect(new URL(getDashboardPathForRole(session.role), request.url));
  }

  return NextResponse.next({
    request: { headers: requestHeaders },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
