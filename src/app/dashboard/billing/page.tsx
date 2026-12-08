import { DashboardShell } from "@/components/DashboardShell";
import {
  BillingLedgerClient,
  type InvoiceRow,
} from "@/components/billing/BillingLedgerClient";
import { requirePageSession } from "@/lib/auth";
import { CUSTOMER_NAV_ITEMS } from "@/lib/customer-nav";
import { prisma } from "@/lib/db";
import { getRequestTenant } from "@/lib/request-tenant";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export default async function DashboardBillingPage() {
  const [session, tenant] = await Promise.all([
    requirePageSession(ROLE_GROUPS.CUSTOMER),
    getRequestTenant(),
  ]);

  let invoices: InvoiceRow[] = [];
  if (session.accountId) {
    try {
      const raw = await prisma.billingInvoice.findMany({
        where: { accountId: session.accountId },
        include: {
          agency: { select: { name: true, slug: true } },
          account: { select: { name: true, slug: true } },
          plan: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      });

      invoices = raw.map((inv) => ({
        ...inv,
        createdAt: inv.createdAt.toISOString(),
        paidAt: inv.paidAt ? inv.paidAt.toISOString() : null,
      }));
    } catch {
      // Graceful fallback
    }
  }

  return (
    <DashboardShell
      portalTitle="Individual Admin — Billing"
      portalSubtitle="View your subscription invoices and payment status"
      navItems={CUSTOMER_NAV_ITEMS}
      session={session}
      tenant={tenant}
    >
      <BillingLedgerClient
        initialInvoices={invoices}
        targets={[]}
        canCreate={false}
        canMutateStatus={false}
        heading="Your Invoices"
        subheading="Subscription billing history for your workspace"
      />
    </DashboardShell>
  );
}
