import { NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const now = new Date();
    const [account, activeEventTypes, scheduleCount, upcomingCount, cancelledCount, calendarCount] =
      await Promise.all([
        prisma.account.findUnique({
          where: { id: session.accountId },
          include: {
            agency: { select: { name: true, slug: true, customDomain: true, domainVerified: true } },
            plan: { select: { name: true, limitsJson: true } },
          },
        }),
        prisma.eventType.count({ where: { accountId: session.accountId, isActive: true } }),
        prisma.availabilitySchedule.count({ where: { accountId: session.accountId } }),
        prisma.booking.count({
          where: {
            accountId: session.accountId,
            status: { in: ["CONFIRMED", "RESCHEDULED"] },
            startUtc: { gte: now },
          },
        }),
        prisma.booking.count({
          where: { accountId: session.accountId, status: "CANCELLED" },
        }),
        prisma.calendarConnection.count({ where: { accountId: session.accountId } }),
      ]);

    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    return NextResponse.json({
      account,
      stats: {
        activeEventTypes,
        scheduleCount,
        upcomingCount,
        cancelledCount,
        calendarConnected: calendarCount > 0,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
