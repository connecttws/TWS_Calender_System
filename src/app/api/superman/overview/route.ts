import { NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function GET() {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);

    const [
      agencies,
      directAccounts,
      agencyCustomerCount,
      totalUsers,
      totalBookings,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.agency.findMany({
        include: {
          plan: { select: { name: true, priceMonthlyCents: true, currency: true } },
          _count: { select: { accounts: true, bookings: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.account.findMany({
        where: { agencyId: null },
        include: {
          plan: { select: { name: true, priceMonthlyCents: true, currency: true } },
        },
      }),
      prisma.account.count({ where: { agencyId: { not: null } } }),
      prisma.user.count(),
      prisma.booking.count(),
      prisma.auditLog.findMany({
        take: 12,
        orderBy: { createdAt: "desc" },
        include: {
          actor: { select: { name: true, email: true, role: true } },
          impersonator: { select: { name: true, email: true } },
          agency: { select: { name: true } },
          account: { select: { name: true } },
        },
      }),
    ]);

    const activeAgencies = agencies.filter((a) => a.status === "ACTIVE").length;
    const activeDirect = directAccounts.filter((d) => d.status === "ACTIVE").length;

    const agencyMrrCents = agencies
      .filter((a) => a.status === "ACTIVE" && a.plan)
      .reduce((sum, a) => sum + (a.plan?.priceMonthlyCents ?? 0), 0);

    const directMrrCents = directAccounts
      .filter((d) => d.status === "ACTIVE" && d.plan)
      .reduce((sum, d) => sum + (d.plan?.priceMonthlyCents ?? 0), 0);

    return NextResponse.json({
      kpis: {
        totalAgencies: agencies.length,
        activeAgencies,
        agencyCustomerCount,
        totalDirectCustomers: directAccounts.length,
        activeDirectCustomers: activeDirect,
        totalUsers,
        totalBookings,
        estimatedMrrCents: agencyMrrCents + directMrrCents,
        agencyMrrCents,
        directMrrCents,
      },
      agencies,
      recentAuditLogs,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
