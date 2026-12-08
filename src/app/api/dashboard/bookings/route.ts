import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { formatBookingsCsv } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const tab = request.nextUrl.searchParams.get("tab") ?? "upcoming";
    const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
    const format = request.nextUrl.searchParams.get("format");
    const now = new Date();

    const where: Prisma.BookingWhereInput = {
      accountId: session.accountId,
    };

    if (tab === "upcoming") {
      where.status = { in: ["CONFIRMED", "RESCHEDULED"] };
      where.startUtc = { gte: now };
    } else if (tab === "past") {
      where.OR = [{ status: "COMPLETED" }, { startUtc: { lt: now }, status: { not: "CANCELLED" } }];
    } else if (tab === "cancelled") {
      where.status = "CANCELLED";
    }

    if (q) {
      where.AND = [
        {
          OR: [
            { visitorName: { contains: q, mode: "insensitive" } },
            { visitorEmail: { contains: q, mode: "insensitive" } },
          ],
        },
      ];
    }

    const bookings = await prisma.booking.findMany({
      where,
      include: {
        eventType: {
          select: {
            id: true,
            title: true,
            slug: true,
            durationMinutes: true,
            locationType: true,
            locationValue: true,
            intakeQuestionsJson: true,
          },
        },
      },
      orderBy: { startUtc: tab === "upcoming" ? "asc" : "desc" },
      take: 200,
    });

    if (format === "csv") {
      const csv = formatBookingsCsv(
        bookings.map((b) => ({
          id: b.id,
          eventTitle: b.eventType.title,
          visitorName: b.visitorName,
          visitorEmail: b.visitorEmail,
          visitorPhone: b.visitorPhone,
          visitorTimezone: b.visitorTimezone,
          startUtc: b.startUtc.toISOString(),
          endUtc: b.endUtc.toISOString(),
          status: b.status,
          cancelReason: b.cancelReason,
        }))
      );

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="bookings-${tab}.csv"`,
        },
      });
    }

    return NextResponse.json({ bookings });
  } catch (error) {
    return handleApiError(error);
  }
}
