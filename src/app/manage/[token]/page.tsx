import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ManageBookingClient } from "@/components/public/ManageBookingClient";
import { hashManageToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";

export default async function ManageBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const [{ token }, tenant] = await Promise.all([params, getRequestTenant()]);
  const tokenHash = hashManageToken(token);

  const booking = await prisma.booking.findUnique({
    where: { manageTokenHash: tokenHash },
    include: {
      account: { select: { name: true, slug: true } },
      eventType: { select: { title: true, slug: true, durationMinutes: true } },
    },
  });

  if (!booking) {
    notFound();
  }

  const showPoweredBy =
    tenant.scopeType === "PLATFORM" || tenant.whitelabelMode === "POWERED_BY_TWS";

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 space-y-4 relative">
      <div className="fixed top-4 right-4">
        <ThemeToggle />
      </div>
      <ManageBookingClient
        token={token}
        initialBooking={{
          id: booking.id,
          visitorName: booking.visitorName,
          visitorEmail: booking.visitorEmail,
          visitorTimezone: booking.visitorTimezone,
          startUtc: booking.startUtc.toISOString(),
          endUtc: booking.endUtc.toISOString(),
          status: booking.status,
          meetingUrl: booking.meetingUrl,
          cancelReason: booking.cancelReason,
          account: booking.account,
          eventType: booking.eventType,
        }}
      />
      {showPoweredBy ? (
        <p className="text-center text-xs text-slate-400">Powered by TWS Calendar</p>
      ) : null}
    </div>
  );
}
