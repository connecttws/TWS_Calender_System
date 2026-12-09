import { NextRequest, NextResponse } from "next/server";
import {
  getAvailableSlotsForDate,
  getAvailableSlotsRange,
  PublicBookingError,
} from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isValidIanaTimezone, normalizeIanaTimezone } from "@/lib/timezone";
import { resolveTenantByAgencySlug, resolveTenantByHost } from "@/lib/tenant-resolver";

export async function GET(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await checkRateLimit(`rl:slots:${ip}`, 60, 60);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many slot requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const accountSlug = request.nextUrl.searchParams.get("accountSlug")?.trim() ?? "";
    const eventSlug = request.nextUrl.searchParams.get("eventSlug")?.trim() ?? "";
    const agencySlug = request.nextUrl.searchParams.get("agencySlug")?.trim() ?? "";
    const dateStr = request.nextUrl.searchParams.get("date")?.trim() ?? "";
    const rawTz = request.nextUrl.searchParams.get("tz")?.trim() || "Asia/Kolkata";
    const daysParam = request.nextUrl.searchParams.get("days");

    if (!accountSlug || !eventSlug || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return NextResponse.json(
        { error: "accountSlug, eventSlug, and date (YYYY-MM-DD) are required." },
        { status: 400 }
      );
    }
    if (!isValidIanaTimezone(rawTz)) {
      return NextResponse.json({ error: "Invalid visitor timezone." }, { status: 400 });
    }
    const visitorTimezone = normalizeIanaTimezone(rawTz);

    const host =
      request.headers.get("x-tws-host") ??
      request.headers.get("x-forwarded-host") ??
      request.headers.get("host");
    let tenant = await resolveTenantByHost(host);
    if (tenant.agencyId === null && agencySlug) {
      const pathTenant = await resolveTenantByAgencySlug(agencySlug, host);
      if (!pathTenant) {
        return NextResponse.json({ error: "Booking page not found." }, { status: 404 });
      }
      tenant = pathTenant;
    }

    const parsedDays = daysParam ? Number.parseInt(daysParam, 10) : 0;
    if (Number.isFinite(parsedDays) && parsedDays > 1) {
      const range = await getAvailableSlotsRange({
        tenant,
        accountSlug,
        eventSlug,
        startDateStr: dateStr,
        days: parsedDays,
        visitorTimezone,
      });
      return NextResponse.json({
        slots: range.slotsByDate[dateStr] ?? [],
        slotsByDate: range.slotsByDate,
        hostTimezone: range.hostTimezone,
      });
    }

    const result = await getAvailableSlotsForDate({
      tenant,
      accountSlug,
      eventSlug,
      dateStr,
      visitorTimezone,
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PublicBookingError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Slots API error:", error);
    return NextResponse.json({ error: "Unable to load available slots." }, { status: 500 });
  }
}
