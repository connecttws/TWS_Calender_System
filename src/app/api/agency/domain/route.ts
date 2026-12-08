import dns from "node:dns/promises";
import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { cacheDelete } from "@/lib/cache";
import { prisma } from "@/lib/db";
import { updateAgencyDomainSchema } from "@/lib/agency-validators";
import { ROLE_GROUPS, TenantAuthorizationError } from "@/lib/tenant-scope";

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const body = await request.json();
    const parsed = updateAgencyDomainSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid custom domain" },
        { status: 400 }
      );
    }

    const existing = await prisma.agency.findUnique({ where: { id: session.agencyId } });
    if (!existing) {
      return NextResponse.json({ error: "Agency not found." }, { status: 404 });
    }

    const nextDomain = parsed.data.customDomain?.trim() || null;
    if (nextDomain && nextDomain !== existing.customDomain) {
      const conflict = await prisma.agency.findUnique({ where: { customDomain: nextDomain } });
      if (conflict) {
        return NextResponse.json(
          { error: "This custom domain is already registered by another agency." },
          { status: 409 }
        );
      }
    }

    const domainChanged = nextDomain !== existing.customDomain;
    const updated = await prisma.agency.update({
      where: { id: existing.id },
      data: {
        customDomain: nextDomain,
        domainVerified: nextDomain ? (domainChanged ? false : existing.domainVerified) : false,
      },
    });

    await Promise.all([
      existing.customDomain ? cacheDelete(`tenant:host:${existing.customDomain}`) : Promise.resolve(),
      updated.customDomain ? cacheDelete(`tenant:host:${updated.customDomain}`) : Promise.resolve(),
    ]);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: existing.id,
      action: "AGENCY_DOMAIN_UPDATED",
      metadata: { customDomain: updated.customDomain, domainVerified: updated.domainVerified },
    });

    return NextResponse.json({ agency: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST() {
  try {
    const session = await requireApiSession(ROLE_GROUPS.AGENCY);
    if (!session.agencyId) {
      throw new TenantAuthorizationError("Agency binding missing.", 403);
    }

    const agency = await prisma.agency.findUnique({ where: { id: session.agencyId } });
    if (!agency || !agency.customDomain) {
      return NextResponse.json(
        { error: "Configure a custom domain before running DNS verification." },
        { status: 400 }
      );
    }

    const expectedTarget = (process.env.PLATFORM_ROOT_DOMAIN ?? "twscalendar.com").toLowerCase();
    let verified = false;
    let detail = "";

    // Allow .local domains in local development environments
    if (agency.customDomain.endsWith(".local")) {
      verified = true;
      detail = "Local development domain verified.";
    } else {
      try {
        const cnames = await dns.resolveCname(agency.customDomain);
        const matched = cnames.some((target) => {
          const clean = target.toLowerCase().replace(/\.$/, "");
          return clean === expectedTarget || clean.endsWith(`.${expectedTarget}`);
        });
        if (matched) {
          verified = true;
          detail = `CNAME verified (${cnames.join(", ")}).`;
        } else {
          detail = `Found CNAME (${cnames.join(", ")}), expected ${agency.slug}.${expectedTarget} or ${expectedTarget}.`;
        }
      } catch {
        detail = `No matching CNAME record found for ${agency.customDomain}. Point CNAME to ${agency.slug}.${expectedTarget}.`;
      }
    }

    const updated = await prisma.agency.update({
      where: { id: agency.id },
      data: { domainVerified: verified },
    });

    await cacheDelete(`tenant:host:${agency.customDomain}`);

    await recordAuditLog({
      actorUserId: session.userId,
      impersonatedBy: session.impersonatedBy,
      agencyId: agency.id,
      action: "AGENCY_DOMAIN_VERIFICATION_CHECK",
      metadata: { customDomain: agency.customDomain, verified, detail },
    });

    return NextResponse.json({ verified, detail, agency: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
