import { NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency user is not linked to an agency.", 403);
    }

    const [agency, accounts, totalBookings, activeEventTypes] = await Promise.all([
      prisma.agency.findUnique({
        where: { id: session.agencyId },
        include: {
          plan: { select: { name: true, limitsJson: true, allowsFullWhitelabel: true } },
        },
      }),
      prisma.account.findMany({
        where: { agencyId: session.agencyId },
        include: {
          plan: { select: { id: true, name: true, priceMonthlyCents: true, currency: true } },
          _count: { select: { bookings: true, eventTypes: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.booking.count({ where: { agencyId: session.agencyId } }),
      prisma.eventType.count({
        where: { account: { agencyId: session.agencyId }, isActive: true },
      }),
    ]);

    if (!agency) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const activeCustomers = accounts.filter((a) => a.status === "ACTIVE").length;
    const customerMrrCents = accounts
      .filter((a) => a.status === "ACTIVE" && a.plan)
      .reduce((sum, a) => sum + (a.plan?.priceMonthlyCents ?? 0), 0);

    return NextResponse.json({
      agency,
      kpis: {
        totalCustomers: accounts.length,
        activeCustomers,
        totalBookings,
        activeEventTypes,
        customerMrrCents,
      },
      accounts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
