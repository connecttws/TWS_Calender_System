import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import {
  invalidateAccountPublicLookup,
  invalidateAccountSlotCache,
} from "@/lib/booking-service";
import { updateAccountSettingsSchema } from "@/lib/customer-validators";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const account = await prisma.account.findUnique({
      where: { id: session.accountId },
      include: {
        agency: { select: { slug: true, customDomain: true, domainVerified: true } },
        calendarConnections: {
          select: { id: true, provider: true, externalEmail: true, isPrimary: true, createdAt: true },
        },
      },
    });

    if (!account) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    return NextResponse.json({ account });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.CUSTOMER);
    if (!session.accountId) {
      throw new TenantAuthorizationError("Customer account binding missing.", 403);
    }

    const body = await request.json();
    const parsed = updateAccountSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid settings payload" },
        { status: 400 }
      );
    }

    const existing = await prisma.account.findUnique({
      where: { id: session.accountId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const input = parsed.data;
    if (input.slug && input.slug !== existing.slug) {
      const conflict = await prisma.account.findFirst({
        where: {
          agencyId: existing.agencyId,
          slug: input.slug,
          id: { not: existing.id },
        },
      });
      if (conflict) {
        return NextResponse.json(
          { error: "This booking page slug is already taken." },
          { status: 409 }
        );
      }
    }

    const currentPrefs =
      existing.notificationPrefsJson && typeof existing.notificationPrefsJson === "object"
        ? (existing.notificationPrefsJson as Record<string, unknown>)
        : {};

    const updated = await prisma.account.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined ? { slug: input.slug } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.notificationPrefsJson !== undefined
          ? {
              notificationPrefsJson: {
                ...currentPrefs,
                ...input.notificationPrefsJson,
              } as Prisma.InputJsonValue,
            }
          : {}),
      },
    });

    await invalidateAccountSlotCache(existing.id);
    if (input.slug && input.slug !== existing.slug) {
      await invalidateAccountPublicLookup(existing.agencyId, existing.slug);
    }

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: session.agencyId,
      accountId: existing.id,
      action: "ACCOUNT_SETTINGS_UPDATED",
      metadata: { slug: updated.slug, timezone: updated.timezone },
    });

    return NextResponse.json({ account: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
