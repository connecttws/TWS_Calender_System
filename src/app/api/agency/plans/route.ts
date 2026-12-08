import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import {
  createAgencyCustomerPlanSchema,
  validateCustomerPriceAgainstCommercialRules,
  type AgencyCommercialRules,
} from "@/lib/agency-validators";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const [agency, plans] = await Promise.all([
      prisma.agency.findUnique({
        where: { id: session.agencyId },
        select: { commercialRulesJson: true },
      }),
      prisma.plan.findMany({
        where: { scope: "AGENCY_CUSTOMER", agencyId: session.agencyId },
        include: { _count: { select: { accounts: true } } },
        orderBy: { priceMonthlyCents: "asc" },
      }),
    ]);

    return NextResponse.json({
      plans,
      commercialRules: (agency?.commercialRulesJson ?? {}) as AgencyCommercialRules,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const body = await request.json();
    const parsed = createAgencyCustomerPlanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid customer plan payload" },
        { status: 400 }
      );
    }

    const agency = await prisma.agency.findUnique({
      where: { id: session.agencyId },
      select: { id: true, commercialRulesJson: true },
    });
    if (!agency) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const input = parsed.data;
    const priceCheck = validateCustomerPriceAgainstCommercialRules(
      input.priceMonthlyCents,
      agency.commercialRulesJson as AgencyCommercialRules
    );
    if (!priceCheck.ok) {
      return NextResponse.json({ error: priceCheck.error }, { status: 400 });
    }

    const duplicate = await prisma.plan.findFirst({
      where: { scope: "AGENCY_CUSTOMER", slug: input.slug, agencyId: agency.id },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "A customer plan with this slug already exists." },
        { status: 409 }
      );
    }

    const plan = await prisma.plan.create({
      data: {
        name: input.name,
        slug: input.slug,
        scope: "AGENCY_CUSTOMER",
        agencyId: agency.id,
        priceMonthlyCents: input.priceMonthlyCents,
        currency: input.currency.toUpperCase(),
        limitsJson: input.limitsJson as Prisma.InputJsonValue,
        allowsFullWhitelabel: false,
        isActive: input.isActive,
      },
    });

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: agency.id,
      action: "AGENCY_CUSTOMER_PLAN_CREATED",
      metadata: { planId: plan.id, name: plan.name, priceMonthlyCents: plan.priceMonthlyCents },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
