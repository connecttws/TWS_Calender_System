import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { cacheDelete, cacheGet, cacheSet } from "@/lib/cache";
import { ensureCalendarCrmIntegrationSchema } from "@/lib/crm-tokens";
import { generateManageToken } from "@/lib/crypto";
import type { IntakeQuestion, NotificationPrefs, TimeWindow, WeeklyRules } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import {
  createGoogleCalendarEvent,
  getGoogleBusyIntervals,
} from "@/lib/google-calendar";
import { isValidIanaTimezone, normalizeIanaTimezone } from "@/lib/timezone";
import {
  computeAvailableSlots,
  formatDateInZone,
  type AvailableSlot,
  type OverrideInput,
} from "@/lib/slot-engine";
import type { ResolvedTenantContext } from "@/types/tenant";

const SLOT_RANGE_CACHE_TTL_SEC = 120;
const EVENT_BUNDLE_CACHE_TTL_SEC = 300;
const DEFAULT_PRELOAD_DAYS = 45;

export interface PublicEventBundle {
  account: {
    id: string;
    agencyId: string | null;
    slug: string;
    name: string;
    bio: string | null;
    timezone: string;
  };
  eventType: {
    id: string;
    slug: string;
    title: string;
    description: string | null;
    durationMinutes: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
    minNoticeMin: number;
    maxAdvanceDays: number;
    dailyLimit: number | null;
    locationType: string;
    locationValue: string | null;
    intakeQuestionsJson: unknown;
  };
  schedule: {
    id: string;
    timezone: string;
    weeklyRules: WeeklyRules;
    overrides: OverrideInput[];
  } | null;
}

interface CachedSlotRangePayload {
  slotsByDate: Record<string, AvailableSlot[]>;
  hostTimezone: string;
  minNoticeMin: number;
}

function addDaysToIso(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function trimExpiredNoticeSlots(
  slotsByDate: Record<string, AvailableSlot[]>,
  minNoticeMin: number
): Record<string, AvailableSlot[]> {
  const cutoffMs = Date.now() + minNoticeMin * 60 * 1000;
  const trimmed: Record<string, AvailableSlot[]> = {};
  for (const [dateStr, daySlots] of Object.entries(slotsByDate)) {
    trimmed[dateStr] = daySlots.filter((s) => new Date(s.startUtc).getTime() >= cutoffMs);
  }
  return trimmed;
}

export async function getAccountSlotCacheVersion(accountId: string): Promise<string> {
  return (await cacheGet<string>(`slots:ver:${accountId}`)) ?? "0";
}

export async function invalidateAccountSlotCache(accountId: string): Promise<void> {
  await cacheSet(`slots:ver:${accountId}`, `${Date.now()}`, 86400);
}

export async function invalidateAccountPublicLookup(
  agencyId: string | null,
  slug: string
): Promise<void> {
  const agencyKey = agencyId ?? "platform";
  await cacheDelete(`pub:accid:${agencyKey}:${slug}`);
}

export const publicCreateBookingSchema = z.object({
  accountSlug: z.string().trim().min(1),
  eventSlug: z.string().trim().min(1),
  agencySlug: z.string().trim().min(1).optional(),
  startUtc: z.string().datetime(),
  visitorName: z.string().trim().min(2).max(100),
  visitorEmail: z.string().trim().email(),
  visitorPhone: z.string().trim().max(30).optional(),
  externalLeadId: z.string().trim().max(128).optional().nullable(),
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
      eventTypes: {
        where: { slug: eventSlug, isActive: true },
        take: 1,
        include: {
          schedule: { include: { overrides: true } },
        },
      },
    },
  });

  if (!account) {
    return null;
  }

  const eventType = account.eventTypes[0] ?? null;
  if (!eventType) {
    return null;
  }

  const schedule = eventType.schedule ?? account.availabilitySchedules[0] ?? null;
  return { account, eventType, schedule };
}

function serializeEventBundle(
  resolved: NonNullable<Awaited<ReturnType<typeof findPublicAccountAndEvent>>>
): PublicEventBundle {
  const { account, eventType, schedule } = resolved;
  return {
    account: {
      id: account.id,
      agencyId: account.agencyId,
      slug: account.slug,
      name: account.name,
      bio: account.bio,
      timezone: account.timezone,
    },
    eventType: {
      id: eventType.id,
      slug: eventType.slug,
      title: eventType.title,
      description: eventType.description,
      durationMinutes: eventType.durationMinutes,
      bufferBeforeMin: eventType.bufferBeforeMin,
      bufferAfterMin: eventType.bufferAfterMin,
      minNoticeMin: eventType.minNoticeMin,
      maxAdvanceDays: eventType.maxAdvanceDays,
      dailyLimit: eventType.dailyLimit,
      locationType: eventType.locationType,
      locationValue: eventType.locationValue,
      intakeQuestionsJson: eventType.intakeQuestionsJson,
    },
    schedule: schedule
      ? {
          id: schedule.id,
          timezone: schedule.timezone,
          weeklyRules: (schedule.weeklyRulesJson ?? {}) as WeeklyRules,
          overrides: schedule.overrides.map((o) => ({
            dateStr: o.date.toISOString().slice(0, 10),
            isUnavailable: o.isUnavailable,
            customWindows: Array.isArray(o.customWindowsJson)
              ? (o.customWindowsJson as TimeWindow[])
              : [],
          })),
        }
      : null,
  };
}

export async function getCachedPublicEventBundle(
  tenant: ResolvedTenantContext,
  accountSlug: string,
  eventSlug: string
): Promise<PublicEventBundle | null> {
  const agencyKey = tenant.agencyId ?? "platform";
  const accIdKey = `pub:accid:${agencyKey}:${accountSlug}`;
  const cachedAccountId = await cacheGet<string>(accIdKey);

  if (cachedAccountId) {
    const ver = await getAccountSlotCacheVersion(cachedAccountId);
    const bundleKey = `pub:bundle:${cachedAccountId}:${eventSlug}:v${ver}`;
    const cachedBundle = await cacheGet<PublicEventBundle>(bundleKey);
    if (cachedBundle) {
      return cachedBundle;
    }
  }

  const resolved = await findPublicAccountAndEvent(tenant, accountSlug, eventSlug);
  if (!resolved) {
    return null;
  }

  const bundle = serializeEventBundle(resolved);
  const ver = await getAccountSlotCacheVersion(bundle.account.id);
  const bundleKey = `pub:bundle:${bundle.account.id}:${eventSlug}:v${ver}`;

  await Promise.all([
    cacheSet(accIdKey, bundle.account.id, EVENT_BUNDLE_CACHE_TTL_SEC),
    cacheSet(bundleKey, bundle, EVENT_BUNDLE_CACHE_TTL_SEC),
  ]);

  return bundle;
}

export async function getAvailableSlotsRange(params: {
  tenant: ResolvedTenantContext;
  accountSlug: string;
  eventSlug: string;
  startDateStr: string;
  days: number;
  visitorTimezone: string;
  preloadedBundle?: PublicEventBundle | null;
}): Promise<{
  slotsByDate: Record<string, AvailableSlot[]>;
  hostTimezone: string;
  bundle: PublicEventBundle;
}> {
  const safeDays = Math.min(Math.max(Math.trunc(params.days), 1), 60);
  const visitorTz = normalizeIanaTimezone(params.visitorTimezone);
  const agencyKey = params.tenant.agencyId ?? "platform";

  let bundle = params.preloadedBundle ?? null;
  let accountId = bundle?.account.id ?? (await cacheGet<string>(`pub:accid:${agencyKey}:${params.accountSlug}`));

  if (accountId) {
    const ver = await getAccountSlotCacheVersion(accountId);
    const rangeKey = `pub:range:${accountId}:${params.eventSlug}:${visitorTz}:${params.startDateStr}:${safeDays}:v${ver}`;
    const [cachedRange, cachedBundle] = await Promise.all([
      cacheGet<CachedSlotRangePayload>(rangeKey),
      bundle ? Promise.resolve(bundle) : cacheGet<PublicEventBundle>(`pub:bundle:${accountId}:${params.eventSlug}:v${ver}`),
    ]);

    if (cachedRange && cachedBundle) {
      return {
        slotsByDate: trimExpiredNoticeSlots(cachedRange.slotsByDate, cachedRange.minNoticeMin),
        hostTimezone: cachedRange.hostTimezone,
        bundle: cachedBundle,
      };
    }
  }

  if (!bundle) {
    bundle = await getCachedPublicEventBundle(params.tenant, params.accountSlug, params.eventSlug);
  }
  if (!bundle) {
    throw new PublicBookingError("Booking page not found.", 404);
  }

  accountId = bundle.account.id;
  const hostTimezone = normalizeIanaTimezone(
    bundle.schedule?.timezone ?? bundle.account.timezone
  );

  const dateList: string[] = [];
  for (let i = 0; i < safeDays; i++) {
    dateList.push(addDaysToIso(params.startDateStr, i));
  }

  if (!bundle.schedule) {
    const emptyMap: Record<string, AvailableSlot[]> = {};
    for (const d of dateList) emptyMap[d] = [];
    return { slotsByDate: emptyMap, hostTimezone, bundle };
  }

  const endDateStr = dateList[dateList.length - 1] ?? params.startDateStr;
  const windowStart = new Date(
    new Date(`${params.startDateStr}T00:00:00.000Z`).getTime() - 3 * 24 * 60 * 60 * 1000
  );
  const windowEnd = new Date(
    new Date(`${endDateStr}T23:59:59.999Z`).getTime() + 3 * 24 * 60 * 60 * 1000
  );

  const ver = await getAccountSlotCacheVersion(accountId);
  const busyKey = `pub:busy:${accountId}:${params.startDateStr}:${safeDays}:v${ver}`;

  interface CachedBusyWindow {
    bookings: Array<{ startUtc: string; endUtc: string }>;
    external: Array<{ startUtc: string; endUtc: string }>;
  }

  let existingBookings: Array<{ startUtc: Date; endUtc: Date }>;
  let externalBusy: Array<{ startUtc: Date; endUtc: Date }>;

  const cachedBusy = await cacheGet<CachedBusyWindow>(busyKey);
  if (cachedBusy) {
    existingBookings = cachedBusy.bookings.map((b) => ({
      startUtc: new Date(b.startUtc),
      endUtc: new Date(b.endUtc),
    }));
    externalBusy = cachedBusy.external.map((b) => ({
      startUtc: new Date(b.startUtc),
      endUtc: new Date(b.endUtc),
    }));
  } else {
    [existingBookings, externalBusy] = await Promise.all([
      prisma.booking.findMany({
        where: {
          accountId,
          status: { in: ["CONFIRMED", "RESCHEDULED"] },
          startUtc: { lt: windowEnd },
          endUtc: { gt: windowStart },
        },
        select: { startUtc: true, endUtc: true },
      }),
      getGoogleBusyIntervals(accountId, windowStart, windowEnd),
    ]);

    await cacheSet(
      busyKey,
      {
        bookings: existingBookings.map((b) => ({
          startUtc: b.startUtc.toISOString(),
          endUtc: b.endUtc.toISOString(),
        })),
        external: externalBusy.map((b) => ({
          startUtc: b.startUtc.toISOString(),
          endUtc: b.endUtc.toISOString(),
        })),
      },
      SLOT_RANGE_CACHE_TTL_SEC
    );
  }

  const now = new Date();
  const slotsByDate: Record<string, AvailableSlot[]> = {};
  for (const dateStr of dateList) {
    slotsByDate[dateStr] = computeAvailableSlots({
      targetDateVisitor: dateStr,
      visitorTimezone: visitorTz,
      hostTimezone,
      weeklyRules: bundle.schedule.weeklyRules,
      overrides: bundle.schedule.overrides,
      durationMinutes: bundle.eventType.durationMinutes,
      bufferBeforeMin: bundle.eventType.bufferBeforeMin,
      bufferAfterMin: bundle.eventType.bufferAfterMin,
      minNoticeMin: bundle.eventType.minNoticeMin,
      maxAdvanceDays: bundle.eventType.maxAdvanceDays,
      dailyLimit: bundle.eventType.dailyLimit,
      existingBookings,
      externalBusy,
      now,
    });
  }

  const rangeKey = `pub:range:${accountId}:${params.eventSlug}:${visitorTz}:${params.startDateStr}:${safeDays}:v${ver}`;
  await cacheSet<CachedSlotRangePayload>(
    rangeKey,
    {
      slotsByDate,
      hostTimezone,
      minNoticeMin: bundle.eventType.minNoticeMin,
    },
    SLOT_RANGE_CACHE_TTL_SEC
  );

  return { slotsByDate, hostTimezone, bundle };
}

export async function getAvailableSlotsForDate(params: {
  tenant: ResolvedTenantContext;
  accountSlug: string;
  eventSlug: string;
  dateStr: string;
  visitorTimezone: string;
}): Promise<{ slots: AvailableSlot[]; hostTimezone: string }> {
  const range = await getAvailableSlotsRange({
    tenant: params.tenant,
    accountSlug: params.accountSlug,
    eventSlug: params.eventSlug,
    startDateStr: params.dateStr,
    days: 1,
    visitorTimezone: params.visitorTimezone,
  });
  return {
    slots: range.slotsByDate[params.dateStr] ?? [],
    hostTimezone: range.hostTimezone,
  };
}

export async function getPublicBookingPageData(params: {
  tenant: ResolvedTenantContext;
  accountSlug: string;
  eventSlug: string;
  requestedTimezone?: string;
}): Promise<{
  bundle: PublicEventBundle;
  slotsByDate: Record<string, AvailableSlot[]>;
  hostTimezone: string;
  initialTimezone: string;
  defaultDateStr: string;
} | null> {
  const bundle = await getCachedPublicEventBundle(
    params.tenant,
    params.accountSlug,
    params.eventSlug
  );
  if (!bundle) return null;

  const hostTimezone = normalizeIanaTimezone(
    bundle.schedule?.timezone ?? bundle.account.timezone
  );
  const initialTimezone = params.requestedTimezone
    ? normalizeIanaTimezone(params.requestedTimezone, hostTimezone)
    : hostTimezone;

  const todayInTz = formatDateInZone(new Date(), initialTimezone);
  const preloadStart = addDaysToIso(todayInTz, -1);
  const { slotsByDate } = await getAvailableSlotsRange({
    tenant: params.tenant,
    accountSlug: params.accountSlug,
    eventSlug: params.eventSlug,
    startDateStr: preloadStart,
    days: DEFAULT_PRELOAD_DAYS,
    visitorTimezone: initialTimezone,
    preloadedBundle: bundle,
  });

  // Pick the first date >= today that actually has open slots, else fallback to tomorrow/next weekday
  let defaultDateStr = "";
  for (let i = 0; i < DEFAULT_PRELOAD_DAYS; i++) {
    const candidate = addDaysToIso(todayInTz, i);
    if ((slotsByDate[candidate]?.length ?? 0) > 0) {
      defaultDateStr = candidate;
      break;
    }
  }
  if (!defaultDateStr) {
    const tomorrow = addDaysToIso(todayInTz, 1);
    const day = new Date(`${tomorrow}T12:00:00.000Z`).getUTCDay();
    if (day === 6) defaultDateStr = addDaysToIso(tomorrow, 2);
    else if (day === 0) defaultDateStr = addDaysToIso(tomorrow, 1);
    else defaultDateStr = tomorrow;
  }

  return {
    bundle,
    slotsByDate,
    hostTimezone,
    initialTimezone,
    defaultDateStr,
  };
}

export async function createConcurrencySafeBooking(
  tenant: ResolvedTenantContext,
  input: z.infer<typeof publicCreateBookingSchema>
) {
  await ensureCalendarCrmIntegrationSchema();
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
        externalLeadId: input.externalLeadId?.trim() || null,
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

  await invalidateAccountSlotCache(account.id);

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
