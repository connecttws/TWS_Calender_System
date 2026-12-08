import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getJwtSecretBytes } from "@/lib/secrets";
import { assertRole, getDashboardPathForRole, TenantAuthorizationError } from "@/lib/tenant-scope";
import type { SessionPayload, UserRole } from "@/types/tenant";

const DEFAULT_COOKIE_NAME = "tws_cal_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function getSessionCookieName(): string {
  return process.env.SESSION_COOKIE_NAME?.trim() || DEFAULT_COOKIE_NAME;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    name: payload.name,
    role: payload.role,
    agencyId: payload.agencyId,
    accountId: payload.accountId,
    impersonatedBy: payload.impersonatedBy,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getJwtSecretBytes());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
      algorithms: ["HS256"],
    });

    if (typeof payload.sub !== "string" || typeof payload.role !== "string") {
      return null;
    }

    return {
      userId: payload.sub,
      email: typeof payload.email === "string" ? payload.email : "",
      name: typeof payload.name === "string" ? payload.name : "",
      role: payload.role as UserRole,
      agencyId: typeof payload.agencyId === "string" ? payload.agencyId : null,
      accountId: typeof payload.accountId === "string" ? payload.accountId : null,
      impersonatedBy: typeof payload.impersonatedBy === "string" ? payload.impersonatedBy : null,
    };
  } catch {
    return null;
  }
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName())?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

/**
 * Verifies the user, parent agency, and customer account are still ACTIVE in Postgres
 * so suspended tenants are locked out immediately rather than waiting for JWT expiry.
 */
export async function assertSessionActiveInDb(session: SessionPayload): Promise<void> {
  if (session.impersonatedBy) {
    const impersonator = await prisma.user.findUnique({
      where: { id: session.impersonatedBy },
      select: { isActive: true, role: true },
    });
    if (!impersonator || !impersonator.isActive || impersonator.role !== "SUPER_ADMIN") {
      throw new TenantAuthorizationError("Impersonation session is no longer valid.", 401);
    }
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      isActive: true,
      agency: { select: { status: true } },
      account: { select: { status: true } },
    },
  });

  if (!user || !user.isActive) {
    throw new TenantAuthorizationError("Account is inactive or removed.", 401);
  }
  if (user.agency && user.agency.status !== "ACTIVE") {
    throw new TenantAuthorizationError("Agency workspace is suspended.", 403);
  }
  if (user.account && user.account.status !== "ACTIVE") {
    throw new TenantAuthorizationError("Customer account is suspended.", 403);
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const forwardedProto = headerStore.get("x-forwarded-proto");
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host") ?? "";
  const isLocal = host.includes("localhost") || host.startsWith("127.0.0.1");
  const isHttps =
    forwardedProto === "https" ||
    (!isLocal && process.env.NODE_ENV === "production");

  cookieStore.set(getSessionCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(getSessionCookieName());
}

/**
 * Server Component / Route Guard helper.
 * Redirects unauthenticated or suspended users to /login and wrong-role users to their own dashboard.
 */
export async function requirePageSession(allowedRoles?: UserRole[]): Promise<SessionPayload> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  try {
    await assertSessionActiveInDb(session);
  } catch {
    redirect("/login");
  }

  if (allowedRoles) {
    try {
      assertRole(session, allowedRoles);
    } catch {
      redirect(getDashboardPathForRole(session.role));
    }
  }

  return session;
}
