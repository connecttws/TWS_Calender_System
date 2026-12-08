import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { resolveTenantByHost } from "@/lib/tenant-resolver";
import {
  assertUserAllowedOnHost,
  getDashboardPathForRole,
  TenantAuthorizationError,
} from "@/lib/tenant-scope";
import type { UserRole } from "@/types/tenant";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await checkRateLimit(`rl:login:${ip}`, 20, 60);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid email and password." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const host =
      request.headers.get("x-tws-host") ??
      request.headers.get("x-forwarded-host") ??
      request.headers.get("host");

    const tenant = await resolveTenantByHost(host);

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        agency: { select: { status: true } },
        account: { select: { status: true } },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const validPassword = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (user.agency && user.agency.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "This agency account is currently suspended." },
        { status: 403 }
      );
    }

    if (user.account && user.account.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "This customer account is currently suspended." },
        { status: 403 }
      );
    }

    const role = user.role as UserRole;
    assertUserAllowedOnHost({ role, agencyId: user.agencyId }, tenant.agencyId);

    const sessionPayload = {
      userId: user.id,
      email: user.email,
      name: user.name,
      role,
      agencyId: user.agencyId,
      accountId: user.accountId,
      impersonatedBy: null,
    };

    await setSessionCookie(sessionPayload);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return NextResponse.json({
      user: sessionPayload,
      redirectTo: getDashboardPathForRole(role),
    });
  } catch (error) {
    if (error instanceof TenantAuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Login error:", error);
    return NextResponse.json({ error: "Unable to complete sign in." }, { status: 500 });
  }
}
