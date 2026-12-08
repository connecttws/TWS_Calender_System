import type { TimeWindow, WeekdayKey, WeeklyRules } from "@/lib/customer-validators";

export interface BusyInterval {
  startUtc: Date;
  endUtc: Date;
}

export interface OverrideInput {
  dateStr: string; // YYYY-MM-DD
  isUnavailable: boolean;
  customWindows: TimeWindow[];
}

export interface SlotGenerationInput {
  targetDateVisitor: string; // YYYY-MM-DD in visitorTimezone
  visitorTimezone: string;
  hostTimezone: string;
  weeklyRules: WeeklyRules;
  overrides: OverrideInput[];
  durationMinutes: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
  dailyLimit: number | null;
  existingBookings: BusyInterval[];
  externalBusy: BusyInterval[];
  now?: Date;
}

export interface AvailableSlot {
  startUtc: string;
  endUtc: string;
  labelVisitorTz: string;
}

const WEEKDAY_MAP: Record<string, WeekdayKey> = {
  Mon: "mon",
  Tue: "tue",
  Wed: "wed",
  Thu: "thu",
  Fri: "fri",
  Sat: "sat",
  Sun: "sun",
};

export function formatDateInZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function formatTimeLabelInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

/**
 * Computes the UTC offset in milliseconds (local - UTC) for a given instant in `timeZone`.
 */
function getZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(instant);

  const y = Number(parts.find((p) => p.type === "year")?.value ?? 1970);
  const m = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const d = Number(parts.find((p) => p.type === "day")?.value ?? 1);
  let hr = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (hr === 24) hr = 0;
  const min = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const sec = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const asUtc = Date.UTC(y, m - 1, d, hr, min, sec);
  return asUtc - instant.getTime();
}

/**
 * Converts a wall-clock date ("YYYY-MM-DD") and time ("HH:MM") in `timeZone`
 * into an exact UTC Date, accounting for DST transitions.
 */
export function zonedWallTimeToUtc(dateStr: string, hhmm: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guessUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);

  const firstOffset = getZoneOffsetMs(new Date(guessUtcMs), timeZone);
  const firstPass = new Date(guessUtcMs - firstOffset);
  const secondOffset = getZoneOffsetMs(firstPass, timeZone);

  if (secondOffset !== firstOffset) {
    return new Date(guessUtcMs - secondOffset);
  }
  return firstPass;
}

export function getWeekdayKeyForDateStr(dateStr: string, timeZone: string): WeekdayKey {
  const midDayUtc = zonedWallTimeToUtc(dateStr, "12:00", timeZone);
  const shortDay = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(midDayUtc);
  return WEEKDAY_MAP[shortDay] ?? "mon";
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Computes available booking slots for `targetDateVisitor` in `visitorTimezone`.
 */
export function computeAvailableSlots(input: SlotGenerationInput): AvailableSlot[] {
  const now = input.now ?? new Date();
  const minStartMs = now.getTime() + input.minNoticeMin * 60 * 1000;
  const maxStartMs = now.getTime() + input.maxAdvanceDays * 24 * 60 * 60 * 1000;
  const durationMs = input.durationMinutes * 60 * 1000;
  const bufferBeforeMs = input.bufferBeforeMin * 60 * 1000;
  const bufferAfterMs = input.bufferAfterMin * 60 * 1000;
  const stepMin = Math.min(input.durationMinutes, 30);
  const stepMs = Math.max(stepMin, 15) * 60 * 1000;

  const overrideMap = new Map(input.overrides.map((o) => [o.dateStr, o]));
  const candidateHostDates = [
    shiftDateStr(input.targetDateVisitor, -1),
    input.targetDateVisitor,
    shiftDateStr(input.targetDateVisitor, 1),
  ];

  const slots: AvailableSlot[] = [];
  const seenStarts = new Set<number>();

  for (const hostDateStr of candidateHostDates) {
    const override = overrideMap.get(hostDateStr);
    let windows: TimeWindow[];

    if (override) {
      if (override.isUnavailable) continue;
      windows = override.customWindows;
    } else {
      const weekday = getWeekdayKeyForDateStr(hostDateStr, input.hostTimezone);
      windows = input.weeklyRules[weekday] ?? [];
    }

    if (windows.length === 0) continue;

    // Enforce daily booking cap per host calendar day
    if (input.dailyLimit !== null) {
      const bookingsOnHostDay = input.existingBookings.filter(
        (b) => formatDateInZone(b.startUtc, input.hostTimezone) === hostDateStr
      ).length;
      if (bookingsOnHostDay >= input.dailyLimit) continue;
    }

    for (const win of windows) {
      const winStartMs = zonedWallTimeToUtc(hostDateStr, win.start, input.hostTimezone).getTime();
      const winEndMs = zonedWallTimeToUtc(hostDateStr, win.end, input.hostTimezone).getTime();

      for (let slotStartMs = winStartMs; slotStartMs + durationMs <= winEndMs; slotStartMs += stepMs) {
        const slotEndMs = slotStartMs + durationMs;

        if (slotStartMs < minStartMs || slotStartMs > maxStartMs) continue;

        const slotDateVisitor = formatDateInZone(new Date(slotStartMs), input.visitorTimezone);
        if (slotDateVisitor !== input.targetDateVisitor) continue;

        // Check buffered window against internal bookings
        const bufferedStart = slotStartMs - bufferBeforeMs;
        const bufferedEnd = slotEndMs + bufferAfterMs;

        const hasBookingConflict = input.existingBookings.some((b) =>
          intervalsOverlap(bufferedStart, bufferedEnd, b.startUtc.getTime(), b.endUtc.getTime())
        );
        if (hasBookingConflict) continue;

        // Check exact slot window against external calendar busy blocks
        const hasExternalConflict = input.externalBusy.some((b) =>
          intervalsOverlap(slotStartMs, slotEndMs, b.startUtc.getTime(), b.endUtc.getTime())
        );
        if (hasExternalConflict) continue;

        if (!seenStarts.has(slotStartMs)) {
          seenStarts.add(slotStartMs);
          const startDate = new Date(slotStartMs);
          slots.push({
            startUtc: startDate.toISOString(),
            endUtc: new Date(slotEndMs).toISOString(),
            labelVisitorTz: formatTimeLabelInZone(startDate, input.visitorTimezone),
          });
        }
      }
    }
  }

  slots.sort((a, b) => a.startUtc.localeCompare(b.startUtc));
  return slots;
}
