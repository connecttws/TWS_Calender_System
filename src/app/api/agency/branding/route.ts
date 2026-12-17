import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { cacheDelete, invalidateShellBrandingCache } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { updateAgencyBrandingSchema } from "@/lib/agency-validators";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function GET() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const agency = await prisma.agency.findUnique({
      where: { id: session.agencyId },
      select: {
        id: true,
        name: true,
        slug: true,
        whitelabelMode: true,
        customDomain: true,
        domainVerified: true,
        brandingJson: true,
        commercialRulesJson: true,
      },
    });

    if (!agency) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    return NextResponse.json({ agency });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const body = await request.json();
    const parsed = updateAgencyBrandingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid branding payload" },
        { status: 400 }
      );
    }

    const existing = await prisma.agency.findUnique({
      where: { id: session.agencyId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const input = parsed.data;
    const nextBranding = {
      brandName: input.brandName,
      logoUrl: input.logoUrl || null,
      faviconUrl: input.faviconUrl || null,
      primaryColor: input.primaryColor,
      accentColor: input.accentColor,
      supportEmail: input.supportEmail,
      emailSenderName: input.emailSenderName,
    };

    const updated = await prisma.agency.update({
      where: { id: existing.id },
      data: {
        brandingJson: nextBranding as Prisma.InputJsonValue,
      },
    });

    const rootDomain = process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com";
    await Promise.all([
      cacheDelete(`tenant:host:${existing.slug}.${rootDomain}`),
      cacheDelete(`tenant:host:${existing.slug}.localhost`),
      existing.customDomain ? cacheDelete(`tenant:host:${existing.customDomain}`) : Promise.resolve(),
      invalidateShellBrandingCache(`ag:${existing.id}`),
    ]);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: existing.id,
      action: "AGENCY_BRANDING_UPDATED",
      metadata: { brandName: nextBranding.brandName, primaryColor: nextBranding.primaryColor },
    });

    return NextResponse.json({ agency: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
