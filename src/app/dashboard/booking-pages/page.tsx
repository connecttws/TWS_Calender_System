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
  const cleanHost = rawHost.split(",")[0]?.trim() ?? "localhost:3005";
  const hostWithoutPort = cleanHost.replace(/:\d+$/, "").toLowerCase();
  const isLocalHost = hostWithoutPort === "localhost" || hostWithoutPort.endsWith(".localhost") || hostWithoutPort === "127.0.0.1";
  const proto = headerStore.get("x-forwarded-proto") ?? (isLocalHost ? "http" : "https");
  const portMatch = cleanHost.match(/:(\d+)$/);
  const portSuffix = portMatch ? `:${portMatch[1]}` : "";
  const rootDomain = (process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com").toLowerCase();
  const usingCustomRootDomain =
    hostWithoutPort === rootDomain || hostWithoutPort.endsWith(`.${rootDomain}`);

  // Default to the active request origin (e.g. https://twscalendersystem.vercel.app or http://localhost:3005)
  let publicBaseUrl = `${proto}://${cleanHost}`;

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
          if (account.agency.customDomain && account.agency.domainVerified) {
            publicBaseUrl = `https://${account.agency.customDomain}`;
          } else if (isLocalHost) {
            publicBaseUrl = `${proto}://${account.agency.slug}.localhost${portSuffix}`;
          } else if (usingCustomRootDomain) {
            publicBaseUrl = `https://${account.agency.slug}.${rootDomain}`;
          } else {
            // Single-domain deploy (e.g., https://twscalendersystem.vercel.app) uses /p/:agencySlug/:accountSlug
            publicBaseUrl = `${proto}://${cleanHost}/p/${account.agency.slug}`;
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
