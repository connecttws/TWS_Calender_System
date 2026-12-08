import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { createDefaultScheduleForAccount } from "@/lib/default-schedule";
import { prisma } from "@/lib/db";
import {
  createAgencyCustomerSchema,
  validateCustomerCapAgainstCommercialRules,
  type AgencyCommercialRules,
} from "@/lib/agency-validators";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const accounts = await prisma.account.findMany({
      where: { agencyId: session.agencyId },
      include: {
        plan: {
          select: { id: true, name: true, priceMonthlyCents: true, currency: true },
        },
        users: {
          where: { role: "CUSTOMER_ADMIN" },
          select: { id: true, name: true, email: true, lastLoginAt: true },
          take: 1,
        },
        _count: { select: { eventTypes: true, bookings: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ accounts });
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
    const parsed = createAgencyCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid customer payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const normalizedEmail = input.ownerEmail.toLowerCase();

    const [agency, currentCustomerCount, existingSlug, existingEmail, selectedPlan] =
      await Promise.all([
        prisma.agency.findUnique({
          where: { id: session.agencyId },
          include: { plan: { select: { limitsJson: true } } },
        }),
        prisma.account.count({ where: { agencyId: session.agencyId } }),
        prisma.account.findUnique({
          where: { agencyId_slug: { agencyId: session.agencyId, slug: input.slug } },
        }),
        prisma.user.findUnique({ where: { email: normalizedEmail } }),
        input.planId
          ? prisma.plan.findFirst({
              where: {
                id: input.planId,
                scope: "AGENCY_CUSTOMER",
                agencyId: session.agencyId,
                isActive: true,
              },
            })
          : Promise.resolve(null),
      ]);

    if (!agency) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const capCheck = validateCustomerCapAgainstCommercialRules(
      currentCustomerCount,
      agency.commercialRulesJson as AgencyCommercialRules,
      (agency.plan?.limitsJson ?? {}) as { maxCustomers?: number }
    );
    if (!capCheck.ok) {
      return NextResponse.json({ error: capCheck.error }, { status: 403 });
    }

    if (existingSlug) {
      return NextResponse.json(
        { error: "Customer booking slug already exists in your agency." },
        { status: 409 }
      );
    }
    if (existingEmail) {
      return NextResponse.json({ error: "Owner email is already registered." }, { status: 409 });
    }
    if (input.planId && !selectedPlan) {
      return NextResponse.json(
        { error: "Selected customer plan does not belong to your agency." },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(input.password);

    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          agencyId: agency.id,
          name: input.name,
          slug: input.slug,
          ownerEmail: normalizedEmail,
          timezone: input.timezone,
          status: "ACTIVE",
          planId: input.planId ?? null,
          subscriptionStatus: "ACTIVE",
        },
      });

      const user = await tx.user.create({
        data: {
          name: input.ownerName,
          email: normalizedEmail,
          passwordHash,
          role: "CUSTOMER_ADMIN",
          agencyId: agency.id,
          accountId: account.id,
        },
      });

      await createDefaultScheduleForAccount(tx, account.id, account.timezone);

      return { account, user };
    });

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: agency.id,
      accountId: created.account.id,
      action: "AGENCY_CUSTOMER_CREATED",
      metadata: {
        name: created.account.name,
        slug: created.account.slug,
        ownerEmail: normalizedEmail,
      },
    });

    return NextResponse.json({ account: created.account }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
