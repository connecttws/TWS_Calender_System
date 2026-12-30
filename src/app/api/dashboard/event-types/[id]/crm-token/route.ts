import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import {
  ensureCalendarCrmIntegrationSchema,
  generateCalendarCrmToken,
} from "@/lib/crm-tokens";
import { prisma, withDbRetry } from "@/lib/db";
import { assertCanAccessAccount, ROLE_GROUPS } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    const { id } = await context.params;
    await ensureCalendarCrmIntegrationSchema();

    const eventType = await withDbRetry((client) =>
      client.eventType.findUnique({
        where: { id },
        include: {
          account: {
            select: {
              id: true,
              externalOrganizationId: true,
              agencyId: true,
              name: true,
              slug: true,
            },
          },
        },
      })
    );
    if (!eventType) {
      return NextResponse.json({ error: "Event type not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, eventType.account);

    const activeToken = await withDbRetry((client) =>
      client.calendarCrmToken.findFirst({
        where: { eventTypeId: eventType.id, accountId: eventType.accountId, isActive: true },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          tokenPrefix: true,
          lastUsedAt: true,
          createdAt: true,
        },
      })
    );

    const baseUrl = request.nextUrl.origin.replace(/\/+$/, "");

    return NextResponse.json({
      eventType: {
        id: eventType.id,
        title: eventType.title,
        slug: eventType.slug,
        isActive: eventType.isActive,
      },
      account: {
        id: eventType.account.id,
        externalOrganizationId: eventType.account.externalOrganizationId,
        name: eventType.account.name,
        slug: eventType.account.slug,
      },
      connection: {
        baseUrl,
        bookingsEndpoint: `${baseUrl}/api/integrations/crm/bookings`,
        publicBookingUrl: `${baseUrl}/${eventType.account.slug}/${eventType.slug}`,
      },
      activeToken,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    const { id } = await context.params;
    await ensureCalendarCrmIntegrationSchema();

    const eventType = await withDbRetry((client) =>
      client.eventType.findUnique({
        where: { id },
        include: {
          account: {
            select: {
              id: true,
              externalOrganizationId: true,
              agencyId: true,
              name: true,
              slug: true,
            },
          },
        },
      })
    );
    if (!eventType) {
      return NextResponse.json({ error: "Event type not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, eventType.account);

    const body = (await request.json().catch(() => ({}))) as { name?: string };
    const tokenName =
      typeof body.name === "string" && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : `TWS CRM · ${eventType.title}`;

    const { rawToken, tokenPrefix, tokenHash } = generateCalendarCrmToken();

    const created = await prisma.$transaction(async (tx) => {
      await tx.calendarCrmToken.updateMany({
        where: { eventTypeId: eventType.id, accountId: eventType.accountId, isActive: true },
        data: { isActive: false, revokedAt: new Date() },
      });

      return tx.calendarCrmToken.create({
        data: {
          accountId: eventType.accountId,
          eventTypeId: eventType.id,
          name: tokenName,
          tokenPrefix,
          tokenHash,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          tokenPrefix: true,
          lastUsedAt: true,
          createdAt: true,
        },
      });
    });

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: eventType.account.agencyId,
      accountId: eventType.accountId,
      action: "event_type.crm_token_generated",
      metadata: {
        eventTypeId: eventType.id,
        eventTypeSlug: eventType.slug,
        tokenPrefix,
      },
    }).catch(() => {});

    const baseUrl = request.nextUrl.origin.replace(/\/+$/, "");

    return NextResponse.json({
      rawToken,
      activeToken: created,
      connection: {
        baseUrl,
        bookingsEndpoint: `${baseUrl}/api/integrations/crm/bookings`,
        publicBookingUrl: `${baseUrl}/${eventType.account.slug}/${eventType.slug}`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    const { id } = await context.params;
    await ensureCalendarCrmIntegrationSchema();

    const eventType = await withDbRetry((client) =>
      client.eventType.findUnique({
        where: { id },
        include: {
          account: { select: { id: true, agencyId: true } },
        },
      })
    );
    if (!eventType) {
      return NextResponse.json({ error: "Event type not found." }, { status: 404 });
    }
    assertCanAccessAccount(session, eventType.account);

    await prisma.calendarCrmToken.updateMany({
      where: { eventTypeId: eventType.id, accountId: eventType.accountId, isActive: true },
      data: { isActive: false, revokedAt: new Date() },
    });

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: eventType.account.agencyId,
      accountId: eventType.accountId,
      action: "event_type.crm_token_revoked",
      metadata: { eventTypeId: eventType.id, eventTypeSlug: eventType.slug },
    }).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
