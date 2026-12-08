import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getDashboardPathForRole, ROLE_GROUPS } from "@/lib/tenant-scope";
import type { UserRole } from "@/types/tenant";

const impersonateSchema = z.object({
  targetType: z.enum(["AGENCY", "ACCOUNT"]),
  targetId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const body = await request.json();
    const parsed = impersonateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid impersonation request." }, { status: 400 });
    }

    const { targetType, targetId } = parsed.data;
    const targetUser =
      targetType === "AGENCY"
        ? await prisma.user.findFirst({
            where: { agencyId: targetId, role: "AGENCY_ADMIN", isActive: true },
          })
        : await prisma.user.findFirst({
            where: { accountId: targetId, role: "CUSTOMER_ADMIN", isActive: true },
          });

    if (!targetUser) {
      return NextResponse.json(
        { error: "No active primary admin user found for this tenant." },
        { status: 404 }
      );
    }

    const role = targetUser.role as UserRole;
    await setSessionCookie({
      userId: targetUser.id,
      email: targetUser.email,
      name: targetUser.name,
      role,
      agencyId: targetUser.agencyId,
      accountId: targetUser.accountId,
      impersonatedBy: session.impersonatedBy ?? session.userId,
    });

    await recordAuditLog({
      actorUserId: targetUser.id,
      impersonatedBy: session.impersonatedBy ?? session.userId,
      agencyId: targetUser.agencyId,
      accountId: targetUser.accountId,
      action: "IMPERSONATION_STARTED",
      metadata: { targetType, targetId, targetEmail: targetUser.email },
    });

    return NextResponse.json({ redirectTo: getDashboardPathForRole(role) });
  } catch (error) {
    return handleApiError(error);
  }
}
