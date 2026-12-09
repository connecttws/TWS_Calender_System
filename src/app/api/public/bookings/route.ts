import { NextRequest, NextResponse } from "next/server";
import {
  createConcurrencySafeBooking,
  publicCreateBookingSchema,
  PublicBookingError,
} from "@/lib/booking-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { resolveTenantByAgencySlug, resolveTenantByHost } from "@/lib/tenant-resolver";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const limit = await checkRateLimit(`rl:book:${ip}`, 15, 60);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many booking attempts. Please wait a minute." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const parsed = publicCreateBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid booking details" },
        { status: 400 }
      );
    }

    const host =
      request.headers.get("x-tws-host") ??
      request.headers.get("x-forwarded-host") ??
      request.headers.get("host");
    let tenant = await resolveTenantByHost(host);
    if (tenant.agencyId === null && parsed.data.agencySlug) {
      const pathTenant = await resolveTenantByAgencySlug(parsed.data.agencySlug, host);
      if (!pathTenant) {
        return NextResponse.json({ error: "Booking page not found." }, { status: 404 });
      }
      tenant = pathTenant;
    }

    const result = await createConcurrencySafeBooking(tenant, parsed.data);

    return NextResponse.json(
      {
        ok: true,
        status: 200,
        booking: {
          id: result.booking.id,
          startUtc: result.booking.startUtc,
          endUtc: result.booking.endUtc,
          status: result.booking.status,
          meetingUrl: result.booking.meetingUrl,
          visitorName: result.booking.visitorName,
          visitorEmail: result.booking.visitorEmail,
          visitorTimezone: result.booking.visitorTimezone,
        },
        manageToken: result.manageToken,
        managePath: `/manage/${result.manageToken}`,
        eventTitle: result.eventTitle,
        accountName: result.accountName,
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof PublicBookingError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    console.error("Create booking error:", error);
    return NextResponse.json({ error: "Unable to complete booking." }, { status: 500 });
  }
}
