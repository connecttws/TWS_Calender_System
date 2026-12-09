import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { createOverrideSchema } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import {
  assertCanAccessAccount,
  ROLE_GROUPS,
  TenantAuthorizationError,
} from "@/lib/tenant-scope";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const { id: scheduleId } = await context.params;
    const body = await request.json();
    const parsed = createOverrideSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid override payload" },
        { status: 400 }
      );
    }

    const schedule = await prisma.availabilitySchedule.findUnique({
      where: { id: scheduleId },
      include: { account: { select: { id: true, agencyId: true } } },
    });
    if (!schedule) {
      return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, schedule.account);

    const dateObj = new Date(`${parsed.data.date}T00:00:00.000Z`);
    const override = await prisma.availabilityOverride.upsert({
      where: { scheduleId_date: { scheduleId, date: dateObj } },
      create: {
        scheduleId,
        date: dateObj,
        isUnavailable: parsed.data.isUnavailable,
        customWindowsJson: (parsed.data.isUnavailable
          ? []
          : parsed.data.customWindowsJson) as Prisma.InputJsonValue,
      },
      update: {
        isUnavailable: parsed.data.isUnavailable,
        customWindowsJson: (parsed.data.isUnavailable
          ? []
          : parsed.data.customWindowsJson) as Prisma.InputJsonValue,
      },
    });

    await invalidateAccountSlotCache(schedule.account.id);

    return NextResponse.json({ override }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const { id: scheduleId } = await context.params;
    const overrideId = request.nextUrl.searchParams.get("overrideId");
    if (!overrideId) {
      return NextResponse.json({ error: "overrideId is required." }, { status: 400 });
    }

    const existing = await prisma.availabilityOverride.findFirst({
      where: { id: overrideId, scheduleId },
      include: {
        schedule: { include: { account: { select: { id: true, agencyId: true } } } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Override not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.schedule.account);

    await prisma.availabilityOverride.delete({ where: { id: existing.id } });
    await invalidateAccountSlotCache(existing.schedule.account.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
