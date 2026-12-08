import { prisma } from "@/lib/db";
import { formatDateInZone } from "@/lib/slot-engine";

export interface BookingMetricInput {
  startUtc: Date;
  status: "CONFIRMED" | "CANCELLED" | "RESCHEDULED" | "COMPLETED";
}

export interface BookingMetricsSummary {
  total: number;
  confirmed: number;
  rescheduled: number;
  completed: number;
  cancelled: number;
  cancellationRatePercent: number;
  dailyTrend: Array<{ date: string; count: number }>;
  peakHours: Array<{ hourLabel: string; count: number }>;
}

export function computeBookingMetrics(
  bookings: BookingMetricInput[],
  timezone = "Asia/Kolkata",
  now = new Date()
): BookingMetricsSummary {
  let confirmed = 0;
  let rescheduled = 0;
  let completed = 0;
  let cancelled = 0;

  const dayCounts = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    dayCounts.set(formatDateInZone(d, timezone), 0);
  }

  const hourCounts = new Map<number, number>();

  for (const b of bookings) {
    if (b.status === "CONFIRMED") confirmed++;
    else if (b.status === "RESCHEDULED") rescheduled++;
    else if (b.status === "COMPLETED") completed++;
    else if (b.status === "CANCELLED") cancelled++;

    const dateStr = formatDateInZone(b.startUtc, timezone);
    if (dayCounts.has(dateStr)) {
      dayCounts.set(dateStr, (dayCounts.get(dateStr) ?? 0) + 1);
    }

    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      hour12: false,
    }).format(b.startUtc);
    const hr = Number(hourStr) % 24;
    hourCounts.set(hr, (hourCounts.get(hr) ?? 0) + 1);
  }

  const total = bookings.length;
  const cancellationRatePercent = total > 0 ? Math.round((cancelled / total) * 1000) / 10 : 0;

  const dailyTrend = Array.from(dayCounts.entries()).map(([date, count]) => ({ date, count }));
  const peakHours = Array.from(hourCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([hr, count]) => ({
      hourLabel: `${String(hr).padStart(2, "0")}:00`,
      count,
    }));

  return {
    total,
    confirmed,
    rescheduled,
    completed,
    cancelled,
    cancellationRatePercent,
    dailyTrend,
    peakHours,
  };
}

export async function getSuperManAnalytics() {
  const [bookings, agencies, directBookingCount] = await Promise.all([
    prisma.booking.findMany({
      select: { startUtc: true, status: true, agencyId: true },
      orderBy: { startUtc: "desc" },
      take: 2000,
    }),
    prisma.agency.findMany({
      include: { _count: { select: { accounts: true, bookings: true } } },
      orderBy: { bookings: { _count: "desc" } },
      take: 8,
    }),
    prisma.booking.count({ where: { agencyId: null } }),
  ]);

  const metrics = computeBookingMetrics(bookings, "Asia/Kolkata");
  const agencyBookingCount = bookings.filter((b) => b.agencyId !== null).length;

  return {
    metrics,
    channelSplit: {
      agencyBookings: agencyBookingCount,
      directBookings: directBookingCount,
    },
    breakdown: agencies.map((a) => ({
      label: a.name,
      sublabel: `${a._count.accounts} customers`,
      count: a._count.bookings,
    })),
  };
}

export async function getAgencyAnalytics(agencyId: string) {
  const [bookings, accounts] = await Promise.all([
    prisma.booking.findMany({
      where: { agencyId },
      select: { startUtc: true, status: true },
      orderBy: { startUtc: "desc" },
      take: 2000,
    }),
    prisma.account.findMany({
      where: { agencyId },
      include: { _count: { select: { bookings: true, eventTypes: true } } },
      orderBy: { bookings: { _count: "desc" } },
      take: 10,
    }),
  ]);

  return {
    metrics: computeBookingMetrics(bookings, "Asia/Kolkata"),
    breakdown: accounts.map((a) => ({
      label: a.name,
      sublabel: `${a._count.eventTypes} pages`,
      count: a._count.bookings,
    })),
  };
}

export async function getCustomerAnalytics(accountId: string) {
  const [account, bookings, eventTypes] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId }, select: { timezone: true } }),
    prisma.booking.findMany({
      where: { accountId },
      select: { startUtc: true, status: true },
      orderBy: { startUtc: "desc" },
      take: 2000,
    }),
    prisma.eventType.findMany({
      where: { accountId },
      include: { _count: { select: { bookings: true } } },
      orderBy: { bookings: { _count: "desc" } },
    }),
  ]);

  return {
    metrics: computeBookingMetrics(bookings, account?.timezone ?? "Asia/Kolkata"),
    breakdown: eventTypes.map((e) => ({
      label: e.title,
      sublabel: `${e.durationMinutes} min`,
      count: e._count.bookings,
    })),
  };
}
