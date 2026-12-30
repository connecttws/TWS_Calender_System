import type { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateSessionActiveCaches } from "@/lib/auth";
import { cacheDelete, invalidateShellBrandingCache } from "@/lib/cache";
import { prisma } from "@/lib/db";
import {
  updateAgencySchema,
  validateAgencyPlanEntitlement,
} from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateAgencySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const existing = await prisma.agency.findUnique({
      where: { id },
      include: { plan: { select: { allowsFullWhitelabel: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const input = parsed.data;
    const targetPlan =
      input.planId !== undefined
        ? input.planId
          ? await prisma.plan.findUnique({ where: { id: input.planId } })
          : null
        : existing.plan;

    if (input.planId && (!targetPlan || ("scope" in targetPlan && targetPlan.scope !== "PLATFORM_AGENCY"))) {
      return NextResponse.json({ error: "Invalid agency plan." }, { status: 400 });
    }

    const nextMode = input.whitelabelMode ?? existing.whitelabelMode;
    const entitlement = validateAgencyPlanEntitlement(nextMode, targetPlan);
    if (!entitlement.ok) {
      return NextResponse.json({ error: entitlement.error }, { status: 400 });
    }

    const normalizedDomain =
      input.customDomain === undefined
        ? undefined
        : input.customDomain
          ? input.customDomain.trim().toLowerCase()
          : null;

    if (normalizedDomain && normalizedDomain !== existing.customDomain) {
      const conflict = await prisma.agency.findUnique({
        where: { customDomain: normalizedDomain },
      });
      if (conflict) {
        return NextResponse.json({ error: "Custom domain already in use." }, { status: 409 });
      }
    }

    const currentBranding =
      existing.brandingJson && typeof existing.brandingJson === "object"
        ? (existing.brandingJson as Record<string, unknown>)
        : {};
    const currentRules =
      existing.commercialRulesJson && typeof existing.commercialRulesJson === "object"
        ? (existing.commercialRulesJson as Record<string, unknown>)
        : {};

    const updated = await prisma.agency.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.whitelabelMode ? { whitelabelMode: input.whitelabelMode } : {}),
        ...(normalizedDomain !== undefined ? { customDomain: normalizedDomain } : {}),
        ...(input.domainVerified !== undefined ? { domainVerified: input.domainVerified } : {}),
        ...(input.planId !== undefined ? { planId: input.planId } : {}),
        ...(input.branding
          ? { brandingJson: { ...currentBranding, ...input.branding } as Prisma.InputJsonValue }
          : {}),
        ...(input.commercialRules
          ? {
              commercialRulesJson: {
                ...currentRules,
                ...input.commercialRules,
              } as Prisma.InputJsonValue,
            }
          : {}),
      },
    });

    // Invalidate host cache entries so white-label changes take effect immediately
    const rootDomain = process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com";
    await Promise.all([
      cacheDelete(`tenant:host:${existing.slug}.${rootDomain}`),
      cacheDelete(`tenant:host:${existing.slug}.localhost`),
      existing.customDomain ? cacheDelete(`tenant:host:${existing.customDomain}`) : Promise.resolve(),
      updated.customDomain ? cacheDelete(`tenant:host:${updated.customDomain}`) : Promise.resolve(),
      invalidateShellBrandingCache(`ag:${updated.id}`),
      input.status ? invalidateSessionActiveCaches({ agencyId: updated.id }) : Promise.resolve(),
    ]);

    await recordAuditLog({
      actorUserId: session.userId,
      agencyId: updated.id,
      action: "AGENCY_UPDATED",
      metadata: {
        status: updated.status,
        whitelabelMode: updated.whitelabelMode,
        customDomain: updated.customDomain,
        domainVerified: updated.domainVerified,
      },
    });

    return NextResponse.json({ agency: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
