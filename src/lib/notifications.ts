import { prisma } from "@/lib/db";
import { DEFAULT_PLATFORM_BRANDING } from "@/lib/tenant-resolver";
import type { WhiteLabelMode } from "@/types/tenant";

export interface NotificationBranding {
  brandName: string;
  senderName: string;
  supportEmail: string;
  whitelabelMode: WhiteLabelMode;
  primaryColor: string;
}

export interface NotificationTemplateInput {
  bookingId: string;
  type: "CONFIRMATION" | "REMINDER_24H" | "REMINDER_1H" | "CANCELLED" | "RESCHEDULED";
  eventTitle: string;
  hostName: string;
  hostEmail: string;
  visitorName: string;
  visitorEmail: string;
  visitorTimezone: string;
  startUtc: Date;
  endUtc: Date;
  meetingUrl: string | null;
  cancelReason: string | null;
  branding: NotificationBranding;
}

function toIcsUtc(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeHexColor(raw: string): string {
  return /^#[0-9a-fA-F]{3,8}$/.test(raw) ? raw : "#2563EB";
}

export function generateIcsContent(input: NotificationTemplateInput): string {
  const isCancelled = input.type === "CANCELLED";
  const method = isCancelled ? "CANCEL" : "REQUEST";
  const status = isCancelled ? "CANCELLED" : "CONFIRMED";
  const prodId =
    input.branding.whitelabelMode === "FULL"
      ? `-//${input.branding.brandName}//Scheduling//EN`
      : "-//TWS Calendar//Scheduling//EN";

  const location = input.meetingUrl ?? "Online / Confirmed via Booking";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:${prodId}`,
    `METHOD:${method}`,
    "BEGIN:VEVENT",
    `UID:booking-${input.bookingId}@calendar`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(input.startUtc)}`,
    `DTEND:${toIcsUtc(input.endUtc)}`,
    `SUMMARY:${escapeIcsText(`${input.eventTitle} — ${input.hostName}`)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `ORGANIZER;CN=${escapeIcsText(input.hostName)}:mailto:${input.hostEmail}`,
    `ATTENDEE;CN=${escapeIcsText(input.visitorName)}:mailto:${input.visitorEmail}`,
    `STATUS:${status}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return lines.join("\r\n");
}

export function buildWhiteLabeledNotificationContent(input: NotificationTemplateInput): {
  subject: string;
  html: string;
  whatsappText: string;
  ics: string;
  senderDisplay: string;
} {
  const whenVisitor = new Intl.DateTimeFormat("en-US", {
    timeZone: input.visitorTimezone,
    dateStyle: "full",
    timeStyle: "short",
  }).format(input.startUtc);

  const verbMap: Record<NotificationTemplateInput["type"], string> = {
    CONFIRMATION: "Confirmed",
    RESCHEDULED: "Rescheduled",
    CANCELLED: "Cancelled",
    REMINDER_24H: "Reminder (in 24 hours)",
    REMINDER_1H: "Reminder (in 1 hour)",
  };

  const statusLabel = verbMap[input.type];
  const subject = `${statusLabel}: ${input.eventTitle} with ${input.hostName}`;

  const safeBrand = escapeHtml(input.branding.brandName);
  const safeSupport = escapeHtml(input.branding.supportEmail);
  const safeVisitor = escapeHtml(input.visitorName);
  const safeEvent = escapeHtml(input.eventTitle);
  const safeHost = escapeHtml(input.hostName);
  const safeTz = escapeHtml(input.visitorTimezone);
  const safeWhen = escapeHtml(whenVisitor);
  const safeColor = sanitizeHexColor(input.branding.primaryColor);
  const safeMeetingUrl = sanitizeHttpUrl(input.meetingUrl);

  const footerAttribution =
    input.branding.whitelabelMode === "FULL"
      ? `<p style="color:#64748b;font-size:12px;">${safeBrand} · Support: ${safeSupport}</p>`
      : `<p style="color:#64748b;font-size:12px;">${safeBrand} · Powered by TWS Calendar</p>`;

  const meetingRow = safeMeetingUrl
    ? `<p><strong>Meeting Link:</strong> <a href="${escapeHtml(safeMeetingUrl)}">${escapeHtml(safeMeetingUrl)}</a></p>`
    : "";

  const cancelRow =
    input.type === "CANCELLED" && input.cancelReason
      ? `<p><strong>Reason:</strong> ${escapeHtml(input.cancelReason)}</p>`
      : "";

  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin-top:0;color:${safeColor};">${safeBrand}</h2>
      <p>Hi ${safeVisitor},</p>
      <p>Your appointment <strong>${safeEvent}</strong> with <strong>${safeHost}</strong> is <strong>${statusLabel.toLowerCase()}</strong>.</p>
      <div style="background:#f8fafc;padding:12px 16px;border-radius:8px;margin:16px 0;">
        <p style="margin:0;"><strong>When:</strong> ${safeWhen} (${safeTz})</p>
        ${meetingRow}
        ${cancelRow}
      </div>
      ${footerAttribution}
    </div>
  `.trim();

  const whatsappText = [
    `${input.branding.brandName}: ${statusLabel}`,
    `${input.eventTitle} with ${input.hostName}`,
    `Time: ${whenVisitor} (${input.visitorTimezone})`,
    input.meetingUrl ? `Link: ${input.meetingUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    subject,
    html,
    whatsappText,
    ics: generateIcsContent(input),
    senderDisplay: `${input.branding.senderName} <${input.branding.supportEmail}>`,
  };
}

function resolveBrandingFromAgency(
  agency: {
    name: string;
    whitelabelMode: string;
    brandingJson: unknown;
  } | null
): NotificationBranding {
  if (!agency) {
    return {
      brandName: DEFAULT_PLATFORM_BRANDING.brandName,
      senderName: DEFAULT_PLATFORM_BRANDING.emailSenderName,
      supportEmail: DEFAULT_PLATFORM_BRANDING.supportEmail,
      whitelabelMode: "POWERED_BY_TWS",
      primaryColor: DEFAULT_PLATFORM_BRANDING.primaryColor,
    };
  }
  const b = (agency.brandingJson ?? {}) as Record<string, unknown>;
  return {
    brandName: typeof b.brandName === "string" && b.brandName ? b.brandName : agency.name,
    senderName:
      typeof b.emailSenderName === "string" && b.emailSenderName ? b.emailSenderName : agency.name,
    supportEmail:
      typeof b.supportEmail === "string" && b.supportEmail
        ? b.supportEmail
        : DEFAULT_PLATFORM_BRANDING.supportEmail,
    whitelabelMode: (agency.whitelabelMode as WhiteLabelMode) ?? "POWERED_BY_TWS",
    primaryColor:
      typeof b.primaryColor === "string" && b.primaryColor
        ? b.primaryColor
        : DEFAULT_PLATFORM_BRANDING.primaryColor,
  };
}

export async function dispatchPendingNotificationJobs(limit = 50): Promise<{
  processed: number;
  sent: number;
  failed: number;
}> {
  const now = new Date();
  const [jobs, integrations] = await Promise.all([
    prisma.notificationJob.findMany({
      where: { status: "PENDING", runAtUtc: { lte: now } },
      take: limit,
      orderBy: { runAtUtc: "asc" },
      include: {
        booking: {
          include: {
            account: true,
            agency: true,
            eventType: true,
          },
        },
      },
    }),
    prisma.platformIntegration.findMany({
      where: { provider: { in: ["EMAIL_SMTP_RESEND", "TWS_WHATSAPP_CONNECT"] } },
    }),
  ]);

  const emailInt = integrations.find((i) => i.provider === "EMAIL_SMTP_RESEND");
  const waInt = integrations.find((i) => i.provider === "TWS_WHATSAPP_CONNECT");

  let sent = 0;
  let failed = 0;

  for (const job of jobs) {
    const b = job.booking;
    const branding = resolveBrandingFromAgency(b.agency);
    const content = buildWhiteLabeledNotificationContent({
      bookingId: b.id,
      type: job.type,
      eventTitle: b.eventType.title,
      hostName: b.account.name,
      hostEmail: b.account.ownerEmail,
      visitorName: b.visitorName,
      visitorEmail: b.visitorEmail,
      visitorTimezone: b.visitorTimezone,
      startUtc: b.startUtc,
      endUtc: b.endUtc,
      meetingUrl: b.meetingUrl,
      cancelReason: b.cancelReason,
      branding,
    });

    try {
      if (job.channel === "EMAIL") {
        const cfg = (emailInt?.configJson ?? {}) as Record<string, unknown>;
        const sec = (emailInt?.secretsJson ?? {}) as Record<string, unknown>;
        const resendKey =
          (typeof sec.apiKey === "string" && sec.apiKey) || process.env.RESEND_API_KEY || "";

        if (emailInt?.isEnabled && resendKey) {
          const fromEmail =
            (typeof cfg.defaultFromEmail === "string" && cfg.defaultFromEmail) ||
            branding.supportEmail;
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: `${branding.senderName} <${fromEmail}>`,
              reply_to: branding.supportEmail,
              to: [b.visitorEmail],
              subject: content.subject,
              html: content.html,
              attachments: [
                {
                  filename: "invite.ics",
                  content: Buffer.from(content.ics, "utf8").toString("base64"),
                },
              ],
            }),
          });
          if (!res.ok) {
            throw new Error(`Resend HTTP ${res.status}`);
          }
        }
      } else if (job.channel === "WHATSAPP" && b.visitorPhone) {
        const cfg = (waInt?.configJson ?? {}) as Record<string, unknown>;
        const sec = (waInt?.secretsJson ?? {}) as Record<string, unknown>;
        const waBaseUrl =
          (typeof cfg.baseUrl === "string" && cfg.baseUrl) ||
          process.env.TWS_WHATSAPP_BASE_URL ||
          "";
        const waApiKey =
          (typeof sec.apiKey === "string" && sec.apiKey) ||
          process.env.TWS_WHATSAPP_API_KEY ||
          "";

        if (waInt?.isEnabled && waBaseUrl) {
          const res = await fetch(`${waBaseUrl.replace(/\/+$/, "")}/api/messages/send`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(waApiKey ? { Authorization: `Bearer ${waApiKey}` } : {}),
            },
            body: JSON.stringify({
              to: b.visitorPhone,
              text: content.whatsappText,
              metadata: { bookingId: b.id, accountId: b.accountId },
            }),
          });
          if (!res.ok) {
            throw new Error(`WhatsApp bridge HTTP ${res.status}`);
          }
        }
      }

      await prisma.notificationJob.update({
        where: { id: job.id },
        data: { status: "SENT", attempts: job.attempts + 1, lastError: null },
      });
      sent++;
    } catch (err) {
      const nextAttempts = job.attempts + 1;
      await prisma.notificationJob.update({
        where: { id: job.id },
        data: {
          attempts: nextAttempts,
          status: nextAttempts >= 3 ? "FAILED" : "PENDING",
          lastError: err instanceof Error ? err.message : "Dispatch failed",
        },
      });
      failed++;
    }
  }

  return { processed: jobs.length, sent, failed };
}
