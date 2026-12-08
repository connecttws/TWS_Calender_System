import { headers } from "next/headers";
import { DashboardShell } from "@/components/DashboardShell";
import { BookingPagesManager } from "@/components/dashboard/BookingPagesManager";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardBookingPagesPage() {
  const [session, tenant, headerStore] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
    headers(),
  ]);

  let name = session.name;
  let slug = "workspace";
  let timezone = "Asia/Kolkata";
  let bio = "";
  let events: Array<{ id: string; title: string; slug: string }> = [];

  const rawHost =
    headerStore.get("x-tws-host") ??
    headerStore.get("x-forwarded-host") ??
    headerStore.get("host") ??
    "localhost:3005";
  const proto = headerStore.get("x-forwarded-proto") ?? (rawHost.includes("localhost") ? "http" : "https");
  const isLocalHost = rawHost.includes("localhost") || rawHost.startsWith("127.0.0.1");
  const portMatch = rawHost.match(/:(\d+)$/);
  const portSuffix = portMatch ? `:${portMatch[1]}` : "";
  const rootDomain = process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com";

  let publicBaseUrl = isLocalHost
    ? `${proto}://localhost${portSuffix}`
    : `https://book.${rootDomain}`;

  if (session.accountId) {
    try {
      const [account, eventTypes] = await Promise.all([
        prisma.account.findUnique({
          where: { id: session.accountId },
          include: {
            agency: { select: { slug: true, customDomain: true, domainVerified: true } },
          },
        }),
        prisma.eventType.findMany({
          where: { accountId: session.accountId, isActive: true },
          select: { id: true, title: true, slug: true },
          orderBy: { createdAt: "desc" },
        }),
      ]);

      if (account) {
        name = account.name;
        slug = account.slug;
        timezone = account.timezone;
        bio = account.bio ?? "";
        if (account.agency) {
          if (isLocalHost) {
            publicBaseUrl = `${proto}://${account.agency.slug}.localhost${portSuffix}`;
          } else {
            publicBaseUrl =
              account.agency.customDomain && account.agency.domainVerified
                ? `https://${account.agency.customDomain}`
                : `https://${account.agency.slug}.${rootDomain}`;
          }
        }
      }
      events = eventTypes;
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Booking Pages & Embed"
      portalSubtitle="Customize your booking page profile and generate website embed snippets"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BookingPagesManager
        initialName={name}
        initialSlug={slug}
        initialTimezone={timezone}
        initialBio={bio}
        publicBaseUrl={publicBaseUrl}
        events={events}
      />
    </DashboardShell>
  );
}
