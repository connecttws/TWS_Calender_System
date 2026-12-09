import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { bookingActionSchema } from "@/lib/customer-validators";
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
    const parsed = bookingActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid booking action" },
        { status: 400 }
      );
    }

    const existing = await prisma.booking.findUnique({
      where: { id },
      include: {
        account: { select: { id: true, agencyId: true } },
        eventType: { select: { durationMinutes: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, existing.account);

    const input = parsed.data;
    let updated;

    if (input.action === "CANCEL") {
      updated = await prisma.$transaction(async (tx) => {
        await tx.notificationJob.updateMany({
          where: { bookingId: existing.id, status: "PENDING" },
          data: { status: "CANCELLED" },
        });
        return tx.booking.update({
          where: { id: existing.id },
          data: {
            status: "CANCELLED",
            cancelReason: input.cancelReason?.trim() || "Cancelled by host",
          },
        });
      });
    } else if (input.action === "COMPLETE") {
      updated = await prisma.booking.update({
        where: { id: existing.id },
        data: { status: "COMPLETED" },
      });
    } else {
      const startUtc = new Date(input.newStartUtc!);
      const endUtc = new Date(
        startUtc.getTime() + existing.eventType.durationMinutes * 60 * 1000
      );

      // Guard against rescheduling on top of another active booking
      const conflict = await prisma.booking.findFirst({
        where: {
          accountId: existing.accountId,
          id: { not: existing.id },
          status: { in: ["CONFIRMED", "RESCHEDULED"] },
          startUtc: { lt: endUtc },
          endUtc: { gt: startUtc },
        },
      });
      if (conflict) {
        return NextResponse.json(
          { error: "That time slot conflicts with another active booking." },
          { status: 409 }
        );
      }

      updated = await prisma.booking.update({
        where: { id: existing.id },
        data: {
          startUtc,
          endUtc,
          status: "RESCHEDULED",
        },
      });
    }

    await invalidateAccountSlotCache(existing.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: existing.accountId,
      action: `BOOKING_${input.action}`,
      metadata: { bookingId: updated.id, status: updated.status },
    });

    return NextResponse.json({ booking: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
