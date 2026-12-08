import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { generateManageToken } from "@/lib/crypto";
import type { IntakeQuestion, NotificationPrefs, TimeWindow, WeeklyRules } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import {
  createGoogleCalendarEvent,
  getGoogleBusyIntervals,
} from "@/lib/google-calendar";
import { isValidIanaTimezone } from "@/lib/timezone";
import {
  computeAvailableSlots,
  formatDateInZone,
  type AvailableSlot,
} from "@/lib/slot-engine";
import type { ResolvedTenantContext } from "@/types/tenant";

export const publicCreateBookingSchema = z.object({
  accountSlug: z.string().trim().min(1),
  eventSlug: z.string().trim().min(1),
  agencySlug: z.string().trim().min(1).optional(),
  startUtc: z.string().datetime(),
  visitorName: z.string().trim().min(2).max(100),
  visitorEmail: z.string().trim().email(),
  visitorPhone: z.string().trim().max(30).optional(),
  visitorTimezone: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .default("Asia/Kolkata")
    .refine(isValidIanaTimezone, "Invalid IANA timezone"),
  intakeAnswers: z.record(z.string(), z.string().max(2000)).default({}),
});

export const publicManageBookingSchema = z
  .object({
    action: z.enum(["CANCEL", "RESCHEDULE"]),
    cancelReason: z.string().trim().max(400).optional(),
    newStartUtc: z.string().datetime().optional(),
  })
  .refine(
    (d) => d.action !== "RESCHEDULE" || Boolean(d.newStartUtc),
    "newStartUtc is required when rescheduling"
  );

export class PublicBookingError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function findPublicAccountAndEvent(
  tenant: ResolvedTenantContext,
  accountSlug: string,
  eventSlug: string
) {
  const account = await prisma.account.findFirst({
    where: {
      agencyId: tenant.agencyId,
      slug: accountSlug,
      status: "ACTIVE",
    },
    include: {
      availabilitySchedules: {
        include: { overrides: true },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!account) {
    return null;
  }

  const eventType = await prisma.eventType.findFirst({
    where: {
      accountId: account.id,
      slug: eventSlug,
      isActive: true,
    },
    include: {
      schedule: { include: { overrides: true } },
    },
  });

  if (!eventType) {
    return null;
  }

  const schedule = eventType.schedule ?? account.availabilitySchedules[0] ?? null;
  return { account, eventType, schedule };
}

export async function getAvailableSlotsForDate(params: {
  tenant: ResolvedTenantContext;
  accountSlug: string;
  eventSlug: string;
  dateStr: string;
  visitorTimezone: string;
}): Promise<{ slots: AvailableSlot[]; hostTimezone: string }> {
  const resolved = await findPublicAccountAndEvent(
    params.tenant,
    params.accountSlug,
    params.eventSlug
  );
  if (!resolved) {
    throw new PublicBookingError("Booking page not found.", 404);
  }

  const { account, eventType, schedule } = resolved;
  const hostTimezone = schedule?.timezone ?? account.timezone;
  if (!schedule) {
    return { slots: [], hostTimezone };
  }

  // Fetch existing bookings + external Google busy within a +/- 3 day window
  const targetAnchor = new Date(`${params.dateStr}T12:00:00.000Z`);
  const windowStart = new Date(targetAnchor.getTime() - 3 * 24 * 60 * 60 * 1000);
  const windowEnd = new Date(targetAnchor.getTime() + 3 * 24 * 60 * 60 * 1000);

  const [existingBookings, externalBusy] = await Promise.all([
    prisma.booking.findMany({
      where: {
        accountId: account.id,
        status: { in: ["CONFIRMED", "RESCHEDULED"] },
        startUtc: { lt: windowEnd },
        endUtc: { gt: windowStart },
      },
      select: { startUtc: true, endUtc: true },
    }),
    getGoogleBusyIntervals(account.id, windowStart, windowEnd),
  ]);

  const weeklyRules = (schedule.weeklyRulesJson ?? {}) as WeeklyRules;
  const overrides = schedule.overrides.map((o) => ({
    dateStr: o.date.toISOString().slice(0, 10),
    isUnavailable: o.isUnavailable,
    customWindows: Array.isArray(o.customWindowsJson)
      ? (o.customWindowsJson as TimeWindow[])
      : [],
  }));

  const slots = computeAvailableSlots({
    targetDateVisitor: params.dateStr,
    visitorTimezone: params.visitorTimezone,
    hostTimezone,
    weeklyRules,
    overrides,
    durationMinutes: eventType.durationMinutes,
    bufferBeforeMin: eventType.bufferBeforeMin,
    bufferAfterMin: eventType.bufferAfterMin,
    minNoticeMin: eventType.minNoticeMin,
    maxAdvanceDays: eventType.maxAdvanceDays,
    dailyLimit: eventType.dailyLimit,
    existingBookings,
    externalBusy,
  });

  return { slots, hostTimezone };
}

export async function createConcurrencySafeBooking(
  tenant: ResolvedTenantContext,
  input: z.infer<typeof publicCreateBookingSchema>
) {
  const resolved = await findPublicAccountAndEvent(tenant, input.accountSlug, input.eventSlug);
  if (!resolved) {
    throw new PublicBookingError("Booking page not found.", 404);
  }

  const { account, eventType, schedule } = resolved;
  if (!schedule) {
    throw new PublicBookingError("Host has not configured an availability schedule.", 400);
  }

  const questions = Array.isArray(eventType.intakeQuestionsJson)
    ? (eventType.intakeQuestionsJson as IntakeQuestion[])
    : [];
  for (const q of questions) {
    if (q.required && !input.intakeAnswers[q.id]?.trim()) {
      throw new PublicBookingError(`Please answer required field: ${q.label}`, 400);
    }
  }

  const startDate = new Date(input.startUtc);
  const endDate = new Date(startDate.getTime() + eventType.durationMinutes * 60 * 1000);
  const visitorDateStr = formatDateInZone(startDate, input.visitorTimezone);

  // Check Google busy outside transaction before acquiring DB lock
  const externalBusy = await getGoogleBusyIntervals(
    account.id,
    new Date(startDate.getTime() - 60 * 60 * 1000),
    new Date(endDate.getTime() + 60 * 60 * 1000)
  );

  const { rawToken, tokenHash } = generateManageToken();

  const booking = await prisma.$transaction(async (tx) => {
    // Transaction-scoped advisory lock per customer account prevents double bookings
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${account.id}))`;

    const dayStart = new Date(startDate.getTime() - 2 * 24 * 60 * 60 * 1000);
    const dayEnd = new Date(endDate.getTime() + 2 * 24 * 60 * 60 * 1000);

    const existingBookings = await tx.booking.findMany({
      where: {
        accountId: account.id,
        status: { in: ["CONFIRMED", "RESCHEDULED"] },
        startUtc: { lt: dayEnd },
        endUtc: { gt: dayStart },
      },
      select: { startUtc: true, endUtc: true },
    });

    const slots = computeAvailableSlots({
      targetDateVisitor: visitorDateStr,
      visitorTimezone: input.visitorTimezone,
      hostTimezone: schedule.timezone,
      weeklyRules: (schedule.weeklyRulesJson ?? {}) as WeeklyRules,
      overrides: schedule.overrides.map((o) => ({
        dateStr: o.date.toISOString().slice(0, 10),
        isUnavailable: o.isUnavailable,
        customWindows: Array.isArray(o.customWindowsJson)
          ? (o.customWindowsJson as TimeWindow[])
          : [],
      })),
      durationMinutes: eventType.durationMinutes,
      bufferBeforeMin: eventType.bufferBeforeMin,
      bufferAfterMin: eventType.bufferAfterMin,
      minNoticeMin: eventType.minNoticeMin,
      maxAdvanceDays: eventType.maxAdvanceDays,
      dailyLimit: eventType.dailyLimit,
      existingBookings,
      externalBusy,
    });

    const isSlotStillOpen = slots.some(
      (s) => new Date(s.startUtc).getTime() === startDate.getTime()
    );
    if (!isSlotStillOpen) {
      throw new PublicBookingError(
        "This time slot was just booked or is no longer available. Please pick another time.",
        409
      );
    }

    const created = await tx.booking.create({
      data: {
        accountId: account.id,
        agencyId: account.agencyId,
        eventTypeId: eventType.id,
        visitorName: input.visitorName,
        visitorEmail: input.visitorEmail.toLowerCase(),
        visitorPhone: input.visitorPhone?.trim() || null,
        visitorTimezone: input.visitorTimezone,
        intakeAnswersJson: input.intakeAnswers as Prisma.InputJsonValue,
        startUtc: startDate,
        endUtc: endDate,
        status: "CONFIRMED",
        manageTokenHash: tokenHash,
      },
    });

    // Queue notification jobs based on customer preferences
    const prefs = (account.notificationPrefsJson ?? {}) as Partial<NotificationPrefs>;
    const jobs: Prisma.NotificationJobCreateManyInput[] = [];

    if (prefs.sendEmailConfirmation !== false) {
      jobs.push({
        bookingId: created.id,
        channel: "EMAIL",
        type: "CONFIRMATION",
        runAtUtc: new Date(),
      });
    }
    if (prefs.reminder24h !== false) {
      const run24 = new Date(startDate.getTime() - 24 * 60 * 60 * 1000);
      if (run24.getTime() > Date.now()) {
        jobs.push({
          bookingId: created.id,
          channel: "EMAIL",
          type: "REMINDER_24H",
          runAtUtc: run24,
        });
      }
    }
    if (prefs.reminder1h !== false) {
      const run1 = new Date(startDate.getTime() - 60 * 60 * 1000);
      if (run1.getTime() > Date.now()) {
        jobs.push({
          bookingId: created.id,
          channel: "EMAIL",
          type: "REMINDER_1H",
          runAtUtc: run1,
        });
      }
    }
    if (prefs.whatsappReminders && created.visitorPhone) {
      const runWa = new Date(startDate.getTime() - 60 * 60 * 1000);
      if (runWa.getTime() > Date.now()) {
        jobs.push({
          bookingId: created.id,
          channel: "WHATSAPP",
          type: "REMINDER_1H",
          runAtUtc: runWa,
        });
      }
    }

    if (jobs.length > 0) {
      await tx.notificationJob.createMany({ data: jobs });
    }

    return created;
  });

  // Create Google Calendar event (+ Meet link if applicable)
  const gcal = await createGoogleCalendarEvent({
    accountId: account.id,
    summary: `${eventType.title} — ${input.visitorName}`,
    description: `Booked by ${input.visitorName} (${input.visitorEmail})`,
    startUtc: startDate,
    endUtc: endDate,
    attendeeEmail: input.visitorEmail,
    attendeeName: input.visitorName,
    createMeetLink: eventType.locationType === "GOOGLE_MEET",
  });

  if (gcal.googleEventId || gcal.meetingUrl) {
    await prisma.booking.update({
      where: { id: booking.id },
      data: {
        googleEventId: gcal.googleEventId,
        meetingUrl: gcal.meetingUrl,
      },
    });
  }

  return {
    booking: {
      ...booking,
      googleEventId: gcal.googleEventId,
      meetingUrl: gcal.meetingUrl,
    },
    manageToken: rawToken,
    eventTitle: eventType.title,
    accountName: account.name,
  };
}
