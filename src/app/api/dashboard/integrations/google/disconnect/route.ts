import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { prisma } from "@/lib/db";
import { invalidateGoogleBusyCache } from "@/lib/google-calendar";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const body = (await request.json().catch(() => ({}))) as { connectionId?: string };
    await prisma.calendarConnection.deleteMany({
      where: {
        accountId: session.accountId,
        ...(body.connectionId ? { id: body.connectionId } : {}),
      },
    });

    await Promise.all([
      invalidateGoogleBusyCache(session.accountId),
      invalidateAccountSlotCache(session.accountId),
    ]);
    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: session.accountId,
      action: "GOOGLE_CALENDAR_DISCONNECTED",
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
