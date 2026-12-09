import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { updateEventTypeSchema } from "@/lib/customer-validators";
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
    const parsed = updateEventTypeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid event type update" },
        { status: 400 }
      );
    }

    const existing = await prisma.eventType.findUnique({
      where: { id },
      include: { account: { select: { id: true, agencyId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Event type not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.account);

    const input = parsed.data;
    if (input.slug && input.slug !== existing.slug) {
      const conflict = await prisma.eventType.findUnique({
        where: { accountId_slug: { accountId: existing.accountId, slug: input.slug } },
      });
      if (conflict) {
        return NextResponse.json({ error: "Event slug is already in use." }, { status: 409 });
      }
    }

    if (input.scheduleId) {
      const schedule = await prisma.availabilitySchedule.findFirst({
        where: { id: input.scheduleId, accountId: existing.accountId },
      });
      if (!schedule) {
        return NextResponse.json({ error: "Selected schedule not found." }, { status: 400 });
      }
    }

    const updated = await prisma.eventType.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.scheduleId !== undefined ? { scheduleId: input.scheduleId } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        ...(input.bufferBeforeMin !== undefined ? { bufferBeforeMin: input.bufferBeforeMin } : {}),
        ...(input.bufferAfterMin !== undefined ? { bufferAfterMin: input.bufferAfterMin } : {}),
        ...(input.minNoticeMin !== undefined ? { minNoticeMin: input.minNoticeMin } : {}),
        ...(input.maxAdvanceDays !== undefined ? { maxAdvanceDays: input.maxAdvanceDays } : {}),
        ...(input.dailyLimit !== undefined ? { dailyLimit: input.dailyLimit } : {}),
        ...(input.locationType !== undefined ? { locationType: input.locationType } : {}),
        ...(input.locationValue !== undefined ? { locationValue: input.locationValue } : {}),
        ...(input.intakeQuestionsJson !== undefined
          ? { intakeQuestionsJson: input.intakeQuestionsJson as Prisma.InputJsonValue }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    await invalidateAccountSlotCache(existing.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: existing.accountId,
      action: "EVENT_TYPE_UPDATED",
      metadata: { eventTypeId: updated.id, isActive: updated.isActive },
    });

    return NextResponse.json({ eventType: updated });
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
    const existing = await prisma.eventType.findUnique({
      where: { id },
      include: { account: { select: { id: true, agencyId: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Event type not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.account);

    await prisma.eventType.delete({ where: { id: existing.id } });
    await invalidateAccountSlotCache(existing.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: existing.accountId,
      action: "EVENT_TYPE_DELETED",
      metadata: { eventTypeId: existing.id, slug: existing.slug },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
