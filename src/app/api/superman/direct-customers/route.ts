import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { hashPassword } from "@/lib/auth";
import { createDefaultScheduleForAccount } from "@/lib/default-schedule";
import { prisma } from "@/lib/db";
import { createDirectCustomerSchema } from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function GET() {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);

    const accounts = await prisma.account.findMany({
      where: { agencyId: null },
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
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const body = await request.json();
    const parsed = createDirectCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid direct customer payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const normalizedEmail = input.ownerEmail.trim().toLowerCase();

    const [existingAccountSlug, existingEmail, selectedPlan] = await Promise.all([
      prisma.account.findFirst({ where: { agencyId: null, slug: input.slug } }),
      prisma.user.findUnique({ where: { email: normalizedEmail } }),
      input.planId ? prisma.plan.findUnique({ where: { id: input.planId } }) : Promise.resolve(null),
    ]);

    if (existingAccountSlug) {
      return NextResponse.json({ error: "Direct customer slug is already taken." }, { status: 409 });
    }
    if (existingEmail) {
      return NextResponse.json({ error: "Owner email is already registered." }, { status: 409 });
    }
    if (input.planId && (!selectedPlan || selectedPlan.scope !== "PLATFORM_DIRECT")) {
      return NextResponse.json({ error: "Invalid direct subscription plan." }, { status: 400 });
    }

    const passwordHash = await hashPassword(input.password);

    const created = await prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          agencyId: null,
          name: input.name.trim(),
          slug: input.slug.trim(),
          ownerEmail: normalizedEmail,
          timezone: input.timezone,
          status: "ACTIVE",
          planId: input.planId ?? null,
          subscriptionStatus: "ACTIVE",
        },
      });

      const user = await tx.user.create({
        data: {
          name: input.ownerName.trim(),
          email: normalizedEmail,
          passwordHash,
          role: "CUSTOMER_ADMIN",
          agencyId: null,
          accountId: account.id,
        },
      });

      await createDefaultScheduleForAccount(tx, account.id, account.timezone);

      return { account, user };
    });

    await recordAuditLog({
      actorUserId: session.userId,
      accountId: created.account.id,
      action: "DIRECT_CUSTOMER_CREATED",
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
