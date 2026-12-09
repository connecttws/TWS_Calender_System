import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { createEventTypeSchema } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const eventTypes = await prisma.eventType.findMany({
      where: { accountId: session.accountId },
      include: {
        schedule: { select: { id: true, name: true, timezone: true } },
        _count: { select: { bookings: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ eventTypes });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const body = await request.json();
    const parsed = createEventTypeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid event type payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const [account, currentCount, duplicate] = await Promise.all([
      prisma.account.findUnique({
        where: { id: session.accountId },
        include: { plan: { select: { limitsJson: true } } },
      }),
      prisma.eventType.count({ where: { accountId: session.accountId } }),
      prisma.eventType.findUnique({
        where: { accountId_slug: { accountId: session.accountId, slug: input.slug } },
      }),
    ]);

    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const planLimits = (account.plan?.limitsJson ?? {}) as { maxEvents?: number };
    if (planLimits.maxEvents !== undefined && currentCount >= planLimits.maxEvents) {
      return NextResponse.json(
        { error: `Plan limit reached (${planLimits.maxEvents} event types max).` },
        { status: 403 }
      );
    }

    if (duplicate) {
      return NextResponse.json(
        { error: "An event type with this URL slug already exists." },
        { status: 409 }
      );
    }

    if (input.scheduleId) {
      const schedule = await prisma.availabilitySchedule.findFirst({
        where: { id: input.scheduleId, accountId: session.accountId },
      });
      if (!schedule) {
        return NextResponse.json({ error: "Selected schedule not found." }, { status: 400 });
      }
    }

    const eventType = await prisma.eventType.create({
      data: {
        accountId: session.accountId,
        scheduleId: input.scheduleId ?? null,
        title: input.title,
        slug: input.slug,
        description: input.description ?? null,
        durationMinutes: input.durationMinutes,
        bufferBeforeMin: input.bufferBeforeMin,
        bufferAfterMin: input.bufferAfterMin,
        minNoticeMin: input.minNoticeMin,
        maxAdvanceDays: input.maxAdvanceDays,
        dailyLimit: input.dailyLimit ?? null,
        locationType: input.locationType,
        locationValue: input.locationValue ?? null,
        intakeQuestionsJson: input.intakeQuestionsJson as Prisma.InputJsonValue,
        isActive: input.isActive,
      },
    });

    await invalidateAccountSlotCache(session.accountId);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: session.accountId,
      action: "EVENT_TYPE_CREATED",
      metadata: { eventTypeId: eventType.id, slug: eventType.slug },
    });

    return NextResponse.json({ eventType }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
