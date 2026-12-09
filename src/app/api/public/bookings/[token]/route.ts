import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { invalidateAccountSlotCache, publicManageBookingSchema } from "@/lib/booking-service";
import { hashManageToken } from "@/lib/crypto";
import type { TimeWindow, WeeklyRules } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import {
  deleteGoogleCalendarEvent,
  getGoogleBusyIntervals,
  updateGoogleCalendarEvent,
} from "@/lib/google-calendar";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { computeAvailableSlots, formatDateInZone } from "@/lib/slot-engine";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(`rl:manage:get:${ip}`, 30, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }

  const { token } = await context.params;
  const tokenHash = hashManageToken(token);

  const booking = await prisma.booking.findUnique({
    where: { manageTokenHash: tokenHash },
    include: {
      account: { select: { name: true, slug: true, timezone: true } },
      eventType: {
        select: { title: true, slug: true, durationMinutes: true, locationType: true },
      },
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json({
    booking: {
      id: booking.id,
      visitorName: booking.visitorName,
      visitorEmail: booking.visitorEmail,
      visitorTimezone: booking.visitorTimezone,
      startUtc: booking.startUtc,
      endUtc: booking.endUtc,
      status: booking.status,
      meetingUrl: booking.meetingUrl,
      cancelReason: booking.cancelReason,
      account: booking.account,
      eventType: booking.eventType,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`rl:manage:patch:${ip}`, 15, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const { token } = await context.params;
    const tokenHash = hashManageToken(token);
    const body = await request.json();
    const parsed = publicManageBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request" },
        { status: 400 }
      );
    }

    const existing = await prisma.booking.findUnique({
      where: { manageTokenHash: tokenHash },
      include: {
        account: {
          include: {
            availabilitySchedules: {
              include: { overrides: true },
              orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
            },
          },
        },
        eventType: {
          include: { schedule: { include: { overrides: true } } },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    if (existing.status === "CANCELLED" || existing.status === "COMPLETED") {
      return NextResponse.json(
        { error: `Booking is already ${existing.status.toLowerCase()}.` },
        { status: 400 }
      );
    }

    if (parsed.data.action === "CANCEL") {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.notificationJob.updateMany({
          where: { bookingId: existing.id, status: "PENDING" },
          data: { status: "CANCELLED" },
        });
        await tx.notificationJob.create({
          data: {
            bookingId: existing.id,
            channel: "EMAIL",
            type: "CANCELLED",
            runAtUtc: new Date(),
          },
        });
        return tx.booking.update({
          where: { id: existing.id },
          data: {
            status: "CANCELLED",
            cancelReason: parsed.data.cancelReason?.trim() || "Cancelled by visitor",
          },
        });
      });

      if (existing.googleEventId) {
        await deleteGoogleCalendarEvent(existing.accountId, existing.googleEventId);
      }
      await invalidateAccountSlotCache(existing.accountId);

      return NextResponse.json({ booking: updated });
    }

    // RESCHEDULE flow with advisory lock
    const newStart = new Date(parsed.data.newStartUtc!);
    const newEnd = new Date(
      newStart.getTime() + existing.eventType.durationMinutes * 60 * 1000
    );
    const schedule =
      existing.eventType.schedule ?? existing.account.availabilitySchedules[0] ?? null;

    if (!schedule) {
      return NextResponse.json(
        { error: "Host schedule unavailable for rescheduling." },
        { status: 400 }
      );
    }

    const externalBusy = await getGoogleBusyIntervals(
      existing.accountId,
      new Date(newStart.getTime() - 60 * 60 * 1000),
      new Date(newEnd.getTime() + 60 * 60 * 1000)
    );

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${existing.accountId}))`;

      const dayStart = new Date(newStart.getTime() - 2 * 24 * 60 * 60 * 1000);
      const dayEnd = new Date(newEnd.getTime() + 2 * 24 * 60 * 60 * 1000);

      const otherBookings = await tx.booking.findMany({
        where: {
          accountId: existing.accountId,
          id: { not: existing.id },
          status: { in: ["CONFIRMED", "RESCHEDULED"] },
          startUtc: { lt: dayEnd },
          endUtc: { gt: dayStart },
        },
        select: { startUtc: true, endUtc: true },
      });

      const slots = computeAvailableSlots({
        targetDateVisitor: formatDateInZone(newStart, existing.visitorTimezone),
        visitorTimezone: existing.visitorTimezone,
        hostTimezone: schedule.timezone,
        weeklyRules: (schedule.weeklyRulesJson ?? {}) as WeeklyRules,
        overrides: schedule.overrides.map((o) => ({
          dateStr: o.date.toISOString().slice(0, 10),
          isUnavailable: o.isUnavailable,
          customWindows: Array.isArray(o.customWindowsJson)
            ? (o.customWindowsJson as TimeWindow[])
            : [],
        })),
        durationMinutes: existing.eventType.durationMinutes,
        bufferBeforeMin: existing.eventType.bufferBeforeMin,
        bufferAfterMin: existing.eventType.bufferAfterMin,
        minNoticeMin: existing.eventType.minNoticeMin,
        maxAdvanceDays: existing.eventType.maxAdvanceDays,
        dailyLimit: existing.eventType.dailyLimit,
        existingBookings: otherBookings,
        externalBusy,
      });

      const open = slots.some((s) => new Date(s.startUtc).getTime() === newStart.getTime());
      if (!open) {
        throw new Error("SLOT_UNAVAILABLE");
      }

      await tx.notificationJob.updateMany({
        where: { bookingId: existing.id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      await tx.notificationJob.create({
        data: {
          bookingId: existing.id,
          channel: "EMAIL",
          type: "RESCHEDULED",
          runAtUtc: new Date(),
        },
      });

      return tx.booking.update({
        where: { id: existing.id },
        data: {
          startUtc: newStart,
          endUtc: newEnd,
          status: "RESCHEDULED",
          intakeAnswersJson: existing.intakeAnswersJson as Prisma.InputJsonValue,
        },
      });
    });

    if (existing.googleEventId) {
      await updateGoogleCalendarEvent({
        accountId: existing.accountId,
        googleEventId: existing.googleEventId,
        startUtc: newStart,
        endUtc: newEnd,
      });
    }
    await invalidateAccountSlotCache(existing.accountId);

    return NextResponse.json({ booking: updated });
  } catch (error) {
    if (error instanceof Error && error.message === "SLOT_UNAVAILABLE") {
      return NextResponse.json(
        { error: "Selected time slot is no longer available." },
        { status: 409 }
      );
    }
    console.error("Public manage booking error:", error);
    return NextResponse.json({ error: "Unable to update booking." }, { status: 500 });
  }
}
