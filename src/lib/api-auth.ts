import { NextResponse } from "next/server";
import { assertSessionActiveInDb, getCurrentSession } from "@/lib/auth";
import { assertRole, TenantAuthorizationError } from "@/lib/tenant-scope";
import type { SessionPayload, UserRole } from "@/types/tenant";

export async function requireApiSession(allowedRoles: UserRole[]): Promise<SessionPayload> {
  const session = await getCurrentSession();
  const authorized = assertRole(session, allowedRoles);
  await assertSessionActiveInDb(authorized);
  return authorized;
}

export function handleApiError(error: unknown) {
  if (error instanceof TenantAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }
  console.error("API error:", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
