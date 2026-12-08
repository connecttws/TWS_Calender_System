import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { createPlanSchema } from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function GET() {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);

    const plans = await prisma.plan.findMany({
      where: {
        scope: { in: ["PLATFORM_AGENCY", "PLATFORM_DIRECT"] },
      },
      include: {
        _count: { select: { agencies: true, accounts: true } },
      },
      orderBy: [{ scope: "asc" }, { priceMonthlyCents: "asc" }],
    });

    return NextResponse.json({ plans });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const body = await request.json();
    const parsed = createPlanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid plan payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const duplicate = await prisma.plan.findFirst({
      where: { scope: input.scope, slug: input.slug, agencyId: null },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "A plan with this slug already exists for that scope." },
        { status: 409 }
      );
    }

    const plan = await prisma.plan.create({
      data: {
        name: input.name.trim(),
        slug: input.slug.trim(),
        scope: input.scope,
        agencyId: null,
        priceMonthlyCents: input.priceMonthlyCents,
        currency: input.currency.toUpperCase(),
        allowsFullWhitelabel: input.scope === "PLATFORM_AGENCY" ? input.allowsFullWhitelabel : false,
        limitsJson: input.limitsJson as Prisma.InputJsonValue,
        isActive: input.isActive,
      },
    });

    await recordAuditLog({
      actorUserId: session.userId,
      action: "PLATFORM_PLAN_CREATED",
      metadata: {
        planId: plan.id,
        name: plan.name,
        scope: plan.scope,
        priceMonthlyCents: plan.priceMonthlyCents,
      },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
