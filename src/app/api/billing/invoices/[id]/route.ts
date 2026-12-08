import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  assertCanAccessAgency,
  isAgencyRole,
  ROLE_GROUPS,
} from "@/lib/tenant-scope";

const patchInvoiceSchema = z.object({
  status: z.enum(["OPEN", "PAID", "PAST_DUE", "VOID"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession([...ROLE_GROUPS.SUPER_ADMIN, ...ROLE_GROUPS.AGENCY]);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = patchInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid invoice status" }, { status: 400 });
    }

    const existing = await prisma.billingInvoice.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    if (isAgencyRole(session.role)) {
      if (!existing.agencyId || existing.scope !== "AGENCY_CUSTOMER") {
        return NextResponse.json({ error: "Access denied to this invoice." }, { status: 403 });
      }
      assertCanAccessAgency(session, existing.agencyId);
    }

    const nextStatus = parsed.data.status;
    const updated = await prisma.billingInvoice.update({
      where: { id },
      data: {
        status: nextStatus,
        paidAt: nextStatus === "PAID" ? new Date() : existing.paidAt,
      },
    });

    if (nextStatus === "PAID") {
      if (existing.accountId) {
        await prisma.account.update({
          where: { id: existing.accountId },
          data: { status: "ACTIVE", subscriptionStatus: "ACTIVE" },
        });
      } else if (existing.agencyId && existing.scope === "PLATFORM_AGENCY") {
        await prisma.agency.update({
          where: { id: existing.agencyId },
          data: { status: "ACTIVE" },
        });
      }
    }

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: existing.agencyId,
      accountId: existing.accountId,
      action: "INVOICE_STATUS_UPDATED",
      metadata: { invoiceId: updated.id, status: updated.status },
    });

    return NextResponse.json({ invoice: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
