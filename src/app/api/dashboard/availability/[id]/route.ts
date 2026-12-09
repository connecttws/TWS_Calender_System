import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { updateScheduleSchema } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import {
  assertCanAccessAccount,
  ROLE_GROUPS,
  TenantAuthorizationError,
} from "@/lib/tenant-scope";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateScheduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid schedule update" },
        { status: 400 }
      );
    }

    const existing = await prisma.availabilitySchedule.findUnique({
      where: { id },
      include: { account: { select: { id: true, agencyId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.account);

    const input = parsed.data;
    const updated = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.availabilitySchedule.updateMany({
          where: { accountId: existing.accountId },
          data: { isDefault: false },
        });
      }

      return tx.availabilitySchedule.update({
        where: { id: existing.id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          ...(input.weeklyRulesJson !== undefined
            ? { weeklyRulesJson: input.weeklyRulesJson as Prisma.InputJsonValue }
            : {}),
          ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        },
      });
    });

    await invalidateAccountSlotCache(existing.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: existing.accountId,
      action: "AVAILABILITY_SCHEDULE_UPDATED",
      metadata: { scheduleId: updated.id },
    });

    return NextResponse.json({ schedule: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const { id } = await context.params;
    const existing = await prisma.availabilitySchedule.findUnique({
      where: { id },
      include: { account: { select: { id: true, agencyId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Schedule not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.account);

    await prisma.availabilitySchedule.delete({ where: { id: existing.id } });
    await invalidateAccountSlotCache(existing.accountId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
