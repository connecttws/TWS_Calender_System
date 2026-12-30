import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  normalizePhoneDigits,
  normalizePhoneTail10,
  verifyCalendarCrmBearerToken,
} from "@/lib/crm-tokens";
import { withDbRetry } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const token = await verifyCalendarCrmBearerToken(request.headers.get("authorization"));
    if (!token) {
      return NextResponse.json(
        { error: "Invalid or revoked Calendar System API token." },
        { status: 401 }
      );
    }

    const sp = request.nextUrl.searchParams;
    const isVerify = sp.get("verify") === "true" || sp.get("verify") === "1";

    if (isVerify) {
      const eventTypesCount = await withDbRetry((client) =>
        client.eventType.count({
          where: {
            accountId: token.accountId,
            ...(token.eventTypeId ? { id: token.eventTypeId } : {}),
          },
        })
      );

      return NextResponse.json({
        success: true,
        verified: true,
        accountId: token.accountId,
        externalOrganizationId: token.externalOrganizationId,
        accountName: token.accountName,
        accountSlug: token.accountSlug,
        eventTypeId: token.eventTypeId,
        eventTypeTitle: token.eventTypeTitle,
        eventTypeSlug: token.eventTypeSlug,
        eventTypesCount,
      });
    }

    const isSummary = sp.get("summary") === "true" || sp.get("summary") === "1";
    const leadId = sp.get("leadId")?.trim() || null;
    const email = sp.get("email")?.trim().toLowerCase() || null;
    const phoneRaw = sp.get("phone")?.trim() || null;
    const phoneDigits = normalizePhoneDigits(phoneRaw);
    const phoneTail10 = normalizePhoneTail10(phoneRaw);

    if (!isSummary && !leadId && !email && !phoneTail10) {
      return NextResponse.json(
        { error: "Provide at least one lead identifier (leadId, email, or phone)." },
        { status: 400 }
      );
    }

    const matchFilters: Prisma.BookingWhereInput[] = [];
    if (!isSummary) {
      if (leadId) {
        matchFilters.push({ externalLeadId: leadId });
      }
      if (email) {
        matchFilters.push({
          visitorEmail: { equals: email, mode: "insensitive" },
        });
      }
      if (phoneDigits || phoneTail10) {
        const candidates = Array.from(
          new Set([phoneDigits, phoneTail10].filter((x): x is string => Boolean(x)))
        );
        for (const candidate of candidates) {
          matchFilters.push({
            visitorPhone: { endsWith: candidate },
          });
        }
      }
    }

    const bookings = await withDbRetry((client) =>
      client.booking.findMany({
        where: {
          accountId: token.accountId,
          ...(token.eventTypeId ? { eventTypeId: token.eventTypeId } : {}),
          ...(matchFilters.length > 0 ? { OR: matchFilters } : {}),
        },
        include: {
          eventType: {
            select: { id: true, title: true, slug: true, durationMinutes: true },
          },
        },
        orderBy: { startUtc: "desc" },
        take: isSummary ? 200 : 25,
      })
    );

    return NextResponse.json({
      success: true,
      accountId: token.accountId,
      externalOrganizationId: token.externalOrganizationId,
      eventTypeId: token.eventTypeId,
      eventTypeTitle: token.eventTypeTitle,
      bookings: bookings.map((b) => ({
        bookingId: b.id,
        eventTypeId: b.eventType.id,
        eventTypeTitle: b.eventType.title,
        eventTypeSlug: b.eventType.slug,
        durationMinutes: b.eventType.durationMinutes,
        startUtc: b.startUtc.toISOString(),
        endUtc: b.endUtc.toISOString(),
        status: b.status,
        meetingUrl: b.meetingUrl,
        visitorName: b.visitorName,
        visitorEmail: b.visitorEmail,
        visitorPhone: b.visitorPhone,
        visitorTimezone: b.visitorTimezone,
        externalLeadId: b.externalLeadId,
        intakeAnswers: b.intakeAnswersJson,
        cancelReason: b.cancelReason,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[GET /api/integrations/crm/bookings] Error:", error);
    return NextResponse.json(
      { error: "Unable to load calendar bookings." },
      { status: 500 }
    );
  }
}
