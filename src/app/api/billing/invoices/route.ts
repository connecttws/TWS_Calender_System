import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  assertCanAccessAccount,
  isAgencyRole,
  isSuperAdmin,
  ROLE_GROUPS,
  TenantAuthorizationError,
} from "@/lib/tenant-scope";

const createInvoiceSchema = z.object({
  targetType: z.enum(["AGENCY", "ACCOUNT"]),
  targetId: z.string().uuid(),
  amountCents: z.number().int().min(0),
  currency: z.string().min(3).max(5).default("INR"),
  status: z.enum(["OPEN", "PAID"]).default("OPEN"),
  externalRef: z.string().max(120).optional(),
});

export async function GET() {
  try {
    const session = await requireApiSession([
      ...ROLE_GROUPS.SUPER_ADMIN,
      ...ROLE_GROUPS.AGENCY,
      ...ROLE_GROUPS.CUSTOMER,
    ]);

    const where = isSuperAdmin(session)
      ? {}
      : isAgencyRole(session.role)
        ? { agencyId: session.agencyId! }
        : { accountId: session.accountId! };

    const invoices = await prisma.billingInvoice.findMany({
      where,
      include: {
        agency: { select: { name: true, slug: true } },
        account: { select: { name: true, slug: true } },
        plan: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ invoices });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession([...ROLE_GROUPS.SUPER_ADMIN, ...ROLE_GROUPS.AGENCY]);
    const body = await request.json();
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid invoice payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (isAgencyRole(session.role) && input.targetType !== "ACCOUNT") {
      throw new TenantAuthorizationError("Agencies can only invoice their own customers.", 403);
    }

    if (input.targetType === "AGENCY") {
      const agency = await prisma.agency.findUnique({ where: { id: input.targetId } });
      if (!agency) {
        return NextResponse.json({ error: "Agency not found." }, { status: 404 });
      }
      const invoice = await prisma.billingInvoice.create({
        data: {
          scope: "PLATFORM_AGENCY",
          agencyId: agency.id,
          planId: agency.planId,
          amountCents: input.amountCents,
          currency: input.currency.toUpperCase(),
          status: input.status,
          provider: "MANUAL",
          externalRef: input.externalRef ?? null,
          paidAt: input.status === "PAID" ? new Date() : null,
        },
      });
      await recordAuditLog({
        actorUserId: session.userId,
        agencyId: agency.id,
        action: "INVOICE_CREATED",
        metadata: { invoiceId: invoice.id, amountCents: invoice.amountCents },
      });
      return NextResponse.json({ invoice }, { status: 201 });
    }

    const account = await prisma.account.findUnique({ where: { id: input.targetId } });
    if (!account) {
      return NextResponse.json({ error: "Customer account not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, account);

    const invoice = await prisma.billingInvoice.create({
      data: {
        scope: account.agencyId ? "AGENCY_CUSTOMER" : "PLATFORM_DIRECT",
        agencyId: account.agencyId,
        accountId: account.id,
        planId: account.planId,
        amountCents: input.amountCents,
        currency: input.currency.toUpperCase(),
        status: input.status,
        provider: "MANUAL",
        externalRef: input.externalRef ?? null,
        paidAt: input.status === "PAID" ? new Date() : null,
      },
    });

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: account.agencyId,
      accountId: account.id,
      action: "INVOICE_CREATED",
      metadata: { invoiceId: invoice.id, amountCents: invoice.amountCents },
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
