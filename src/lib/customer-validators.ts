import { z } from "zod";
import { isValidIanaTimezone } from "@/lib/timezone";
import { slugRegex } from "@/lib/superman-validators";

export const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const timeWindowSchema = z
  .object({
    start: z.string().regex(hhmmRegex, "Time must be HH:MM (24-hour)"),
    end: z.string().regex(hhmmRegex, "Time must be HH:MM (24-hour)"),
  })
  .refine((w) => w.start < w.end, "End time must be after start time");

export type TimeWindow = z.infer<typeof timeWindowSchema>;

export function hasOverlappingWindows(windows: TimeWindow[]): boolean {
  const sorted = [...windows].sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      return true;
    }
  }
  return false;
}

const dayWindowsSchema = z
  .array(timeWindowSchema)
  .max(6)
  .refine((windows) => !hasOverlappingWindows(windows), "Time windows on the same day cannot overlap");

export const weeklyRulesSchema = z.object({
  mon: dayWindowsSchema.default([]),
  tue: dayWindowsSchema.default([]),
  wed: dayWindowsSchema.default([]),
  thu: dayWindowsSchema.default([]),
  fri: dayWindowsSchema.default([]),
  sat: dayWindowsSchema.default([]),
  sun: dayWindowsSchema.default([]),
});

export type WeeklyRules = z.infer<typeof weeklyRulesSchema>;

export const createScheduleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  timezone: z.string().trim().min(2).max(60).default("Asia/Kolkata").refine(isValidIanaTimezone, "Invalid timezone"),
  weeklyRulesJson: weeklyRulesSchema,
  isDefault: z.boolean().default(false),
});

export const updateScheduleSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  timezone: z.string().trim().min(2).max(60).refine(isValidIanaTimezone, "Invalid timezone").optional(),
  weeklyRulesJson: weeklyRulesSchema.optional(),
  isDefault: z.boolean().optional(),
});

export const createOverrideSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  isUnavailable: z.boolean().default(true),
  customWindowsJson: dayWindowsSchema.default([]),
});

export const intakeQuestionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(150),
  type: z.enum(["text", "textarea", "phone", "select"]).default("text"),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(80)).optional(),
});

export type IntakeQuestion = z.infer<typeof intakeQuestionSchema>;

export const createEventTypeSchema = z.object({
  title: z.string().trim().min(2).max(100),
  slug: z.string().trim().toLowerCase().min(2).max(60).regex(slugRegex, "Slug must be lowercase alphanumeric with hyphens"),
  description: z.string().trim().max(1000).nullable().optional(),
  scheduleId: z.string().uuid().nullable().optional(),
  durationMinutes: z.number().int().min(5).max(480).default(30),
  bufferBeforeMin: z.number().int().min(0).max(180).default(0),
  bufferAfterMin: z.number().int().min(0).max(180).default(0),
  minNoticeMin: z.number().int().min(0).max(43200).default(60),
  maxAdvanceDays: z.number().int().min(1).max(365).default(60),
  dailyLimit: z.number().int().min(1).max(100).nullable().optional(),
  locationType: z.enum(["GOOGLE_MEET", "PHONE", "IN_PERSON", "CUSTOM"]).default("GOOGLE_MEET"),
  locationValue: z.string().trim().max(300).nullable().optional(),
  intakeQuestionsJson: z.array(intakeQuestionSchema).max(20).default([]),
  isActive: z.boolean().default(true),
});

export const updateEventTypeSchema = createEventTypeSchema.partial();

export const bookingActionSchema = z
  .object({
    action: z.enum(["CANCEL", "RESCHEDULE", "COMPLETE"]),
    cancelReason: z.string().trim().max(500).optional(),
    newStartUtc: z.string().datetime().optional(),
  })
  .refine(
    (data) => data.action !== "RESCHEDULE" || Boolean(data.newStartUtc),
    "newStartUtc is required when rescheduling"
  );

export const notificationPrefsSchema = z.object({
  sendEmailConfirmation: z.boolean().default(true),
  reminder24h: z.boolean().default(true),
  reminder1h: z.boolean().default(true),
  whatsappReminders: z.boolean().default(false),
  notifyHostOnBooking: z.boolean().default(true),
});

export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>;

export const updateAccountSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  slug: z.string().trim().toLowerCase().min(2).max(50).regex(slugRegex, "Slug must be lowercase alphanumeric with hyphens").optional(),
  timezone: z.string().trim().min(2).max(60).refine(isValidIanaTimezone, "Invalid timezone").optional(),
  bio: z.string().trim().max(600).nullable().optional(),
  notificationPrefsJson: notificationPrefsSchema.optional(),
});

export function buildEmbedSnippets(baseUrl: string, accountSlug: string, eventSlug?: string) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const path = eventSlug ? `/${accountSlug}/${eventSlug}` : `/${accountSlug}`;
  const bookingUrl = `${cleanBase}${path}`;

  const inlineIframe = `<iframe\n  src="${bookingUrl}?embed=inline"\n  style="width:100%;min-height:680px;border:0;border-radius:12px;"\n  loading="lazy"\n  title="Schedule an appointment"\n></iframe>`;

  const popupLink = `<a\n  href="${bookingUrl}"\n  target="_blank"\n  rel="noopener noreferrer"\n  style="display:inline-block;padding:12px 20px;background:#2563eb;color:#ffffff;border-radius:8px;font-weight:600;text-decoration:none;"\n>\n  Book an Appointment\n</a>`;

  const floatingWidget = `<script>\n(function(){\n  var btn=document.createElement('button');\n  btn.innerText='Book Now';\n  btn.style.cssText='position:fixed;right:20px;bottom:20px;z-index:9999;padding:12px 18px;background:#2563eb;color:#fff;border:0;border-radius:999px;font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.18);';\n  btn.onclick=function(){window.open('${bookingUrl}','_blank','noopener');};\n  document.body.appendChild(btn);\n})();\n</script>`;

  return { bookingUrl, inlineIframe, popupLink, floatingWidget };
}

function escapeCsvCell(raw: string): string {
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface CsvBookingRow {
  id: string;
  eventTitle: string;
  visitorName: string;
  visitorEmail: string;
  visitorPhone: string | null;
  visitorTimezone: string;
  startUtc: string;
  endUtc: string;
  status: string;
  cancelReason: string | null;
}

export function formatBookingsCsv(rows: CsvBookingRow[]): string {
  const header = [
    "Booking ID",
    "Event Type",
    "Visitor Name",
    "Visitor Email",
    "Visitor Phone",
    "Visitor Timezone",
    "Start (UTC)",
    "End (UTC)",
    "Status",
    "Cancel Reason",
  ].join(",");

  const lines = rows.map((r) =>
    [
      r.id,
      r.eventTitle,
      r.visitorName,
      r.visitorEmail,
      r.visitorPhone ?? "",
      r.visitorTimezone,
      r.startUtc,
      r.endUtc,
      r.status,
      r.cancelReason ?? "",
    ]
      .map(escapeCsvCell)
      .join(",")
  );

  return [header, ...lines].join("\n");
}
