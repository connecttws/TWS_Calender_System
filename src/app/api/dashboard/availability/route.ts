import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { createScheduleSchema } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const schedules = await prisma.availabilitySchedule.findMany({
      where: { accountId: session.accountId },
      include: {
        overrides: { orderBy: { date: "asc" } },
        _count: { select: { eventTypes: true } },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    return NextResponse.json({ schedules });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const body = await request.json();
    const parsed = createScheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid schedule payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const schedule = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.availabilitySchedule.updateMany({
          where: { accountId: session.accountId! },
          data: { isDefault: false },
        });
      }

      return tx.availabilitySchedule.create({
        data: {
          accountId: session.accountId!,
          name: input.name,
          timezone: input.timezone,
          weeklyRulesJson: input.weeklyRulesJson as Prisma.InputJsonValue,
          isDefault: input.isDefault,
        },
      });
    });

    await invalidateAccountSlotCache(session.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: session.accountId,
      action: "AVAILABILITY_SCHEDULE_CREATED",
      metadata: { scheduleId: schedule.id, name: schedule.name },
    });

    return NextResponse.json({ schedule }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
