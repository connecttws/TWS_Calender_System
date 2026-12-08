import { DashboardShell } from "@/components/DashboardShell";
import {
  BillingLedgerClient,
  type InvoiceRow,
  type InvoiceTargetOption,
} from "@/components/billing/BillingLedgerClient";
import { AGENCY_NAV_ITEMS } from "@/lib/agency-nav";
import { requirePageSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function AgencyBillingPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.AGENCY),
    getRequestTenant(),
  ]);

  let invoices: InvoiceRow[] = [];
  let targets: InvoiceTargetOption[] = [];

  if (session.agencyId) {
    try {
      const [rawInvoices, accounts] = await Promise.all([
        prisma.billingInvoice.findMany({
          where: { agencyId: session.agencyId, scope: "AGENCY_CUSTOMER" },
          include: {
            agency: { select: { name: true, slug: true } },
            account: { select: { name: true, slug: true } },
            plan: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        }),
        prisma.account.findMany({
          where: { agencyId: session.agencyId },
          select: { id: true, name: true },
        }),
      ]);

      invoices = rawInvoices.map((inv) => ({
        ...inv,
        createdAt: inv.createdAt.toISOString(),
        paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
      }));
      targets = accounts.map((a) => ({
        targetType: "ACCOUNT" as const,
        targetId: a.id,
        label: a.name,
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Agency Admin — Customer Billing"
      portalSubtitle="Track retail customer subscriptions and record invoice payments"
      navItems={AGENCY_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BillingLedgerClient
        initialInvoices={invoices}
        targets={targets}
        canCreate
        canMutateStatus
        heading="Customer Billing Ledger"
        subheading="Invoices issued to your agency's customer accounts"
      />
    </DashboardShell>
  );
}
