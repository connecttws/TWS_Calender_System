import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cacheDelete, cacheGet, cacheSet } from "@/lib/cache";
import { prisma, withDbRetry } from "@/lib/db";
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

export async function checkControlPlaneCalendarAccess(externalOrgId?: string | null): Promise<boolean> {
  if (!externalOrgId) return true;
  const cacheKey = `cp:access:${externalOrgId}`;
  const cached = await cacheGet<"ok" | "denied">(cacheKey);
  if (cached) return cached === "ok";

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        is_active: boolean;
        parent_is_active: boolean | null;
        is_enabled: boolean | null;
        expires_at: Date | null;
      }>
    >(
      `SELECT o.is_active,
              p_org.is_active AS parent_is_active,
              acc.is_enabled,
              acc.expires_at
       FROM public.organizations o
       LEFT JOIN public.organizations p_org ON p_org.id = o.parent_organization_id
       LEFT JOIN LATERAL (
         SELECT a.is_enabled, a.expires_at
         FROM public.organization_product_access a
         JOIN public.products p ON p.id = a.product_id
         WHERE a.organization_id = o.id
           AND (
             LOWER(p.slug) IN ('tws-calendar-system', 'calendar-system', 'tws-calendar')
             OR LOWER(p.schema_name) IN ('tws_calendar', 'tws-calender')
           )
         LIMIT 1
       ) acc ON true
       WHERE o.id = $1::uuid
       LIMIT 1`,
      externalOrgId
    );

    const row = rows[0];
    if (!row) {
      await cacheSet(cacheKey, "ok", 20);
      return true;
    }

    const allowed =
      row.is_active &&
      row.parent_is_active !== false &&
      row.is_enabled === true &&
      (!row.expires_at || new Date(row.expires_at).getTime() > Date.now());

    await cacheSet(cacheKey, allowed ? "ok" : "denied", 20);
    return allowed;
  } catch {
    return true;
  }
}

export interface ControlPlaneDirectLoginUser {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string | null;
  accountType: string;
  parentOrganizationId?: string | null;
  authUserId: string;
  email: string;
  name?: string | null;
  role: string;
  isGlobalAdmin: boolean;
  passwordHash: string;
  branding?: {
    brandName?: string | null;
    logoUrl?: string | null;
    faviconUrl?: string | null;
    primaryColor?: string | null;
    accentColor?: string | null;
    whitelabelMode?: string | null;
    customDomain?: string | null;
  } | null;
}

/**
 * Verifies user credentials against Supabase Auth (when configured) OR directly against 1-DB `auth.users`.
 */
export async function verifyControlPlanePasswordFallback(email: string, password: string): Promise<boolean> {
  const supabaseOk = await verifySupabasePasswordFallback(email, password);
  if (supabaseOk) return true;

  try {
    const authRows = await prisma.$queryRawUnsafe<Array<{ encrypted_password: string | null }>>(
      `SELECT encrypted_password FROM auth.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      email
    );
    const enc = authRows[0]?.encrypted_password;
    if (enc && enc.startsWith("$2")) {
      return await verifyPassword(password, enc);
    }
  } catch {
    // Separate DB without auth.users access
  }
  return false;
}

/**
 * Resolves a Control Plane user who has active Calendar access (`organization_product_access` or `global_admins`)
 * so they can log in directly at `/login` even before ever clicking SSO Launch.
 */
export async function resolveControlPlaneUserForDirectLogin(
  email: string
): Promise<ControlPlaneDirectLoginUser | null> {
  try {
    const probe = await prisma.$queryRawUnsafe<Array<{ has_orgs: boolean }>>(
      `SELECT to_regclass('public.organizations') IS NOT NULL AS has_orgs`
    );
    if (!probe[0]?.has_orgs) return null;

    const authRows = await prisma.$queryRawUnsafe<
      Array<{ id: string; encrypted_password: string | null; raw_user_meta_data: Record<string, unknown> | null }>
    >(
      `SELECT id::text AS id, encrypted_password, raw_user_meta_data FROM auth.users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
      email
    ).catch(() => []);

    const authUser = authRows[0];
    if (!authUser) return null;
    const meta = authUser.raw_user_meta_data || {};
    const displayName =
      typeof meta.full_name === "string" && meta.full_name.trim()
        ? meta.full_name.trim()
        : email.split("@")[0];

    // Check Control Plane Global / SuperMan Admin first
    const globalRows = await prisma.$queryRawUnsafe<
      Array<{ role: string; full_name: string | null; is_active: boolean }>
    >(
      `SELECT role::text AS role, full_name, is_active FROM public.global_admins WHERE user_id = $1::uuid AND is_active = true LIMIT 1`,
      authUser.id
    ).catch(() => []);

    if (globalRows[0]) {
      return {
        organizationId: "00000000-0000-0000-0000-000000000000",
        organizationName: "TWS Calendar",
        accountType: "internal_tws",
        authUserId: authUser.id,
        email,
        name: globalRows[0].full_name || displayName,
        role: globalRows[0].role,
        isGlobalAdmin: true,
        passwordHash: authUser.encrypted_password || "",
        branding: null,
      };
    }

    // Check Tenant Organization Member with enabled Calendar product entitlement
    const memberRows = await prisma.$queryRawUnsafe<
      Array<{
        organization_id: string;
        organization_name: string;
        organization_slug: string;
        account_type: string;
        parent_organization_id: string | null;
        member_role: string;
        brand_name: string | null;
        logo_url: string | null;
        favicon_url: string | null;
        primary_color: string | null;
        accent_color: string | null;
        whitelabel_mode: string | null;
        custom_domain: string | null;
      }>
    >(
      `SELECT
         o.id::text AS organization_id,
         o.name AS organization_name,
         o.slug AS organization_slug,
         o.account_type::text AS account_type,
         o.parent_organization_id::text AS parent_organization_id,
         m.role::text AS member_role,
         COALESCE(b_own.brand_name, b_parent.brand_name) AS brand_name,
         COALESCE(b_own.logo_url, b_parent.logo_url) AS logo_url,
         COALESCE(b_own.favicon_url, b_parent.favicon_url) AS favicon_url,
         COALESCE(b_own.primary_color, b_parent.primary_color) AS primary_color,
         COALESCE(b_own.accent_color, b_parent.accent_color) AS accent_color,
         COALESCE(b_own.whitelabel_mode, b_parent.whitelabel_mode) AS whitelabel_mode,
         COALESCE(b_own.custom_domain, b_parent.custom_domain) AS custom_domain
       FROM public.organization_members m
       JOIN public.organizations o ON o.id = m.organization_id
       LEFT JOIN public.organizations p_org ON p_org.id = o.parent_organization_id
       LEFT JOIN public.org_brandings b_own ON b_own.organization_id = o.id
       LEFT JOIN public.org_brandings b_parent ON b_parent.organization_id = o.parent_organization_id
       JOIN public.organization_product_access a ON a.organization_id = o.id
       JOIN public.products p ON p.id = a.product_id
       WHERE m.user_id = $1::uuid
         AND o.is_active = true
         AND (p_org.id IS NULL OR p_org.is_active = true)
         AND a.is_enabled = true
         AND (a.expires_at IS NULL OR a.expires_at > NOW())
         AND (
           LOWER(p.slug) IN ('tws-calendar-system', 'calendar-system', 'tws-calendar')
           OR LOWER(p.schema_name) IN ('tws_calendar', 'tws-calender')
         )
       ORDER BY a.granted_at DESC NULLS LAST
       LIMIT 1`,
      authUser.id
    ).catch(() => []);

    const row = memberRows[0];
    if (!row) return null;

    return {
      organizationId: row.organization_id,
      organizationName: row.organization_name,
      organizationSlug: row.organization_slug,
      accountType: row.account_type,
      parentOrganizationId: row.parent_organization_id,
      authUserId: authUser.id,
      email,
      name: displayName,
      role: row.member_role || "org_admin",
      isGlobalAdmin: false,
      passwordHash: authUser.encrypted_password || "",
      branding: row.brand_name
        ? {
            brandName: row.brand_name,
            logoUrl: row.logo_url,
            faviconUrl: row.favicon_url,
            primaryColor: row.primary_color,
            accentColor: row.accent_color,
            whitelabelMode: row.whitelabel_mode,
            customDomain: row.custom_domain,
          }
        : null,
    };
  } catch {
    return null;
  }
}

export async function verifySupabasePasswordFallback(email: string, password: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function invalidateSessionActiveCaches(params: {
  agencyId?: string | null;
  accountId?: string | null;
  userId?: string | null;
}): Promise<void> {
  if (params.userId) {
    await cacheDelete(`sess:active:${params.userId}`);
  }
  if (params.agencyId || params.accountId) {
    try {
      const users = await prisma.user.findMany({
        where: {
          OR: [
            ...(params.agencyId ? [{ agencyId: params.agencyId }] : []),
            ...(params.accountId ? [{ accountId: params.accountId }] : []),
          ],
        },
        select: { id: true },
      });
      await Promise.all(users.map((u) => cacheDelete(`sess:active:${u.id}`)));
    } catch {
      // Best-effort cache invalidation
    }
  }
}

/**
 * Verifies the user, parent agency, and customer account are still ACTIVE in Postgres
 * so suspended tenants are locked out immediately rather than waiting for JWT expiry.
 */
export async function assertSessionActiveInDb(session: SessionPayload): Promise<void> {
  if (session.impersonatedBy) {
    const impersonator = await withDbRetry((client) =>
      client.user.findUnique({
        where: { id: session.impersonatedBy! },
        select: { isActive: true, role: true },
      })
    );
    if (!impersonator || !impersonator.isActive || impersonator.role !== "SUPER_ADMIN") {
      throw new TenantAuthorizationError("Impersonation session is no longer valid.", 401);
    }
    return;
  }

  const sessCacheKey = `sess:active:${session.userId}`;
  const cachedVerdict = await cacheGet<{ ok: boolean; message?: string; status?: number }>(sessCacheKey);
  if (cachedVerdict) {
    if (!cachedVerdict.ok) {
      throw new TenantAuthorizationError(
        cachedVerdict.message ?? "Session is no longer active.",
        cachedVerdict.status ?? 401
      );
    }
    return;
  }

  const user = await withDbRetry((client) =>
    client.user.findUnique({
      where: { id: session.userId },
      select: {
        role: true,
        isActive: true,
        agency: { select: { status: true, externalOrganizationId: true } },
        account: { select: { status: true, externalOrganizationId: true } },
      },
    })
  );

  if (!user || !user.isActive) {
    await cacheSet(sessCacheKey, { ok: false, message: "Account is inactive or removed.", status: 401 }, 15);
    throw new TenantAuthorizationError("Account is inactive or removed.", 401);
  }
  if (user.agency && user.agency.status !== "ACTIVE") {
    await cacheSet(sessCacheKey, { ok: false, message: "Agency workspace is suspended.", status: 403 }, 15);
    throw new TenantAuthorizationError("Agency workspace is suspended.", 403);
  }
  if (user.account && user.account.status !== "ACTIVE") {
    await cacheSet(sessCacheKey, { ok: false, message: "Customer account is suspended.", status: 403 }, 15);
    throw new TenantAuthorizationError("Customer account is suspended.", 403);
  }
  if (user.role !== "SUPER_ADMIN") {
    const extOrgId = user.account?.externalOrganizationId || user.agency?.externalOrganizationId;
    if (extOrgId && !(await checkControlPlaneCalendarAccess(extOrgId))) {
      await cacheSet(
        sessCacheKey,
        { ok: false, message: "Organization suspended or Calendar product unassigned.", status: 403 },
        15
      );
      throw new TenantAuthorizationError("Organization suspended or Calendar product unassigned.", 403);
    }
  }

  await cacheSet(sessCacheKey, { ok: true }, 15);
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
