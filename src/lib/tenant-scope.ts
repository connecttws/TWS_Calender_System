import type { SessionPayload, UserRole } from "@/types/tenant";

export class TenantAuthorizationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = "TenantAuthorizationError";
    this.statusCode = statusCode;
  }
}

export const ROLE_GROUPS = {
  SUPER_ADMIN: ["SUPER_ADMIN"] as UserRole[],
  AGENCY: ["AGENCY_ADMIN", "AGENCY_STAFF"] as UserRole[],
  CUSTOMER: ["CUSTOMER_ADMIN", "CUSTOMER_STAFF"] as UserRole[],
} as const;

export function isSuperAdmin(session: SessionPayload): boolean {
  return session.role === "SUPER_ADMIN";
}

export function isAgencyRole(role: UserRole): boolean {
  return role === "AGENCY_ADMIN" || role === "AGENCY_STAFF";
}

export function isCustomerRole(role: UserRole): boolean {
  return role === "CUSTOMER_ADMIN" || role === "CUSTOMER_STAFF";
}

/**
 * Returns the default dashboard home path for a given role.
 */
export function getDashboardPathForRole(role: UserRole): string {
  if (role === "SUPER_ADMIN") return "/superman";
  if (isAgencyRole(role)) return "/agency";
  return "/dashboard";
}

/**
 * Enforces that the caller holds one of the allowed roles.
 */
export function assertRole(session: SessionPayload | null, allowedRoles: UserRole[]): SessionPayload {
  if (!session) {
    throw new TenantAuthorizationError("Authentication required", 401);
  }
  if (!allowedRoles.includes(session.role)) {
    throw new TenantAuthorizationError("Insufficient role permissions", 403);
  }
  return session;
}

/**
 * Verifies that a user signing in on a given host belongs to that host's tenant context.
 * - SuperMan Admin may only sign in on the primary TWS platform host (unless impersonating).
 * - Agency users may sign in on their own agency domain/subdomain OR the primary TWS platform host.
 * - Agency Customers may sign in on their parent agency's domain/subdomain OR the primary TWS platform host.
 * - Direct Customers (agencyId = null) may only sign in on the primary TWS platform host.
 */
export function assertUserAllowedOnHost(
  user: { role: UserRole; agencyId: string | null },
  hostAgencyId: string | null
): void {
  if (hostAgencyId === null) {
    // Primary TWS platform domain allows all valid platform/agency/direct users.
    return;
  }

  // On an agency white-label domain/subdomain:
  if (user.role === "SUPER_ADMIN") {
    throw new TenantAuthorizationError(
      "Platform SuperMan Admin must sign in from the primary TWS portal",
      403
    );
  }

  if (user.agencyId !== hostAgencyId) {
    throw new TenantAuthorizationError(
      "This account does not belong to this white-label portal",
      403
    );
  }
}

/**
 * Builds a Prisma-compatible WHERE scope for Account queries.
 * - SUPER_ADMIN: unrestricted (optionally filtered by agencyId)
 * - AGENCY_ADMIN / AGENCY_STAFF: strictly pinned to session.agencyId
 * - CUSTOMER_ADMIN / CUSTOMER_STAFF: strictly pinned to session.accountId
 */
export function buildAccountScopeFilter(
  session: SessionPayload,
  requestedAgencyId?: string | null
): { id?: string; agencyId?: string } {
  if (session.role === "SUPER_ADMIN") {
    return requestedAgencyId ? { agencyId: requestedAgencyId } : {};
  }

  if (isAgencyRole(session.role)) {
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency user missing agencyId binding", 403);
    }
    if (requestedAgencyId && requestedAgencyId !== session.agencyId) {
      throw new TenantAuthorizationError("Cross-agency access denied", 403);
    }
    return { agencyId: session.agencyId };
  }

  if (!session.accountId) {
    throw new TenantAuthorizationError("Customer user missing accountId binding", 403);
  }
  return { id: session.accountId };
}

/**
 * Verifies a session is allowed to access a specific customer Account record.
 */
export function assertCanAccessAccount(
  session: SessionPayload,
  targetAccount: { id: string; agencyId: string | null }
): void {
  if (session.role === "SUPER_ADMIN") return;

  if (isAgencyRole(session.role)) {
    if (!session.agencyId || targetAccount.agencyId !== session.agencyId) {
      throw new TenantAuthorizationError("Account does not belong to your agency", 403);
    }
    return;
  }

  if (!session.accountId || targetAccount.id !== session.accountId) {
    throw new TenantAuthorizationError("Access denied to another customer account", 403);
  }
}

/**
 * Verifies a session is allowed to access a specific Agency record.
 */
export function assertCanAccessAgency(session: SessionPayload, targetAgencyId: string): void {
  if (session.role === "SUPER_ADMIN") return;
  if (isAgencyRole(session.role) && session.agencyId === targetAgencyId) return;
  throw new TenantAuthorizationError("Cross-agency access denied", 403);
}
