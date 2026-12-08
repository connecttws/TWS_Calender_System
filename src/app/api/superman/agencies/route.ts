import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { cacheDelete } from "@/lib/cache";
import { prisma } from "@/lib/db";
import {
  createAgencySchema,
  validateAgencyPlanEntitlement,
} from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function GET() {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);

    const agencies = await prisma.agency.findMany({
      include: {
        plan: {
          select: {
            id: true,
            name: true,
            priceMonthlyCents: true,
            currency: true,
            allowsFullWhitelabel: true,
          },
        },
        users: {
          where: { role: "AGENCY_ADMIN" },
          select: { id: true, name: true, email: true },
          take: 1,
        },
        _count: { select: { accounts: true, bookings: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ agencies });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const body = await request.json();
    const parsed = createAgencySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid agency payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const normalizedEmail = input.adminEmail.trim().toLowerCase();
    const normalizedDomain = input.customDomain ? input.customDomain.trim().toLowerCase() : null;

    const [existingSlug, existingEmail, selectedPlan] = await Promise.all([
      prisma.agency.findUnique({ where: { slug: input.slug } }),
      prisma.user.findUnique({ where: { email: normalizedEmail } }),
      input.planId ? prisma.plan.findUnique({ where: { id: input.planId } }) : Promise.resolve(null),
    ]);

    if (existingSlug) {
      return NextResponse.json({ error: "Agency slug is already in use." }, { status: 409 });
    }
    if (existingEmail) {
      return NextResponse.json({ error: "Admin email is already registered." }, { status: 409 });
    }
    if (input.planId && (!selectedPlan || selectedPlan.scope !== "PLATFORM_AGENCY")) {
      return NextResponse.json({ error: "Invalid agency subscription plan." }, { status: 400 });
    }

    const entitlement = validateAgencyPlanEntitlement(input.whitelabelMode, selectedPlan);
    if (!entitlement.ok) {
      return NextResponse.json({ error: entitlement.error }, { status: 400 });
    }

    if (normalizedDomain) {
      const domainConflict = await prisma.agency.findUnique({
        where: { customDomain: normalizedDomain },
      });
      if (domainConflict) {
        return NextResponse.json({ error: "Custom domain is already assigned." }, { status: 409 });
      }
    }

    const passwordHash = await hashPassword(input.adminPassword);

    const created = await prisma.$transaction(async (tx) => {
      const agency = await tx.agency.create({
        data: {
          name: input.name.trim(),
          slug: input.slug.trim(),
          status: "ACTIVE",
          whitelabelMode: input.whitelabelMode,
          customDomain: normalizedDomain,
          domainVerified: Boolean(normalizedDomain && input.domainVerified),
          planId: input.planId ?? null,
          brandingJson: {
            brandName: input.branding?.brandName ?? input.name.trim(),
            primaryColor: input.branding?.primaryColor ?? "#2563EB",
            accentColor: input.branding?.accentColor ?? "#0F172A",
            supportEmail: input.branding?.supportEmail ?? normalizedEmail,
            emailSenderName: input.branding?.emailSenderName ?? input.name.trim(),
            logoUrl: input.branding?.logoUrl ?? null,
            faviconUrl: input.branding?.faviconUrl ?? null,
          } as Prisma.InputJsonValue,
          commercialRulesJson: (input.commercialRules ?? {
            minCustomerMonthlyPriceCents: 0,
            maxDiscountPercent: 20,
            maxCustomers: 50,
          }) as Prisma.InputJsonValue,
        },
      });

      const adminUser = await tx.user.create({
        data: {
          name: input.adminName.trim(),
          email: normalizedEmail,
          passwordHash,
          role: "AGENCY_ADMIN",
          agencyId: agency.id,
        },
      });

      return { agency, adminUser };
    });

    await recordAuditLog({
      actorUserId: session.userId,
      agencyId: created.agency.id,
      action: "AGENCY_CREATED",
      metadata: {
        agencyName: created.agency.name,
        slug: created.agency.slug,
        whitelabelMode: created.agency.whitelabelMode,
      },
    });

    if (normalizedDomain) {
      await cacheDelete(`tenant:host:${normalizedDomain}`);
    }

    return NextResponse.json({ agency: created.agency }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
