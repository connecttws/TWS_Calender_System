import { notFound } from "next/navigation";
import { PublicLightTheme } from "@/components/PublicLightTheme";
import { ManageBookingClient } from "@/components/public/ManageBookingClient";
import { PoweredByBadge } from "@/components/public/PoweredByBadge";
import { hashManageToken } from "@/lib/crypto";
import { prisma } from "@/lib/db";

export default async function ManageBookingPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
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

  const showPoweredBy = true;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-12 px-4 space-y-4 relative" style={{ colorScheme: "light" }}>
      <PublicLightTheme />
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
      {showPoweredBy ? <PoweredByBadge variant="standalone" /> : null}
    </div>
  );
}
