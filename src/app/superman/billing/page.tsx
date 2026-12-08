import { DashboardShell } from "@/components/DashboardShell";
import {
  BillingLedgerClient,
  type InvoiceRow,
  type InvoiceTargetOption,
} from "@/components/billing/BillingLedgerClient";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { SUPERMAN_NAV_ITEMS } from "@/lib/superman-nav";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function SuperManBillingPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.SUPER_ADMIN),
    getRequestTenant(),
  ]);

  let invoices: InvoiceRow[] = [];
  let targets: InvoiceTargetOption[] = [];

  try {
    const [rawInvoices, agencies, directAccounts] = await Promise.all([
      prisma.billingInvoice.findMany({
        include: {
          agency: { select: { name: true, slug: true } },
          account: { select: { name: true, slug: true } },
          plan: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.agency.findMany({ select: { id: true, name: true } }),
      prisma.account.findMany({ where: { agencyId: null }, select: { id: true, name: true } }),
    ]);

    invoices = rawInvoices.map((inv) => ({
      ...inv,
      createdAt: inv.createdAt.toISOString(),
      paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
    }));

    targets = [
      ...agencies.map((a) => ({
        targetType: "AGENCY" as const,
        targetId: a.id,
        label: `Agency: ${a.name}`,
      })),
      ...directAccounts.map((d) => ({
        targetType: "ACCOUNT" as const,
        targetId: d.id,
        label: `Direct: ${d.name}`,
      })),
    ];
  } catch {
    // Graceful fallback
  }

  return (
    <DashboardShell
      portalTitle="SuperMan Admin — Billing & Invoices"
      portalSubtitle="Platform invoices across agencies, direct customers, and payment webhooks"
      navItems={SUPERMAN_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BillingLedgerClient
        initialInvoices={invoices}
        targets={targets}
        canCreate
        canMutateStatus
        heading="Platform Billing Ledger"
        subheading="TWS agency wholesale & direct B2B subscription invoices"
      />
    </DashboardShell>
  );
}
