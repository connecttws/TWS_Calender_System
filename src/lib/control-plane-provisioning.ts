import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { SessionPayload, UserRole } from "@/types/tenant";

export interface ControlPlaneProvisionInput {
  organizationId: string;
  organizationName: string;
  organizationSlug?: string | null;
  accountType?: string | null;
  parentOrganizationId?: string | null;
  isEnabled?: boolean;
  owner: {
    authUserId?: string | null;
    email: string;
    name?: string | null;
    role?: string | null;
    isGlobalAdmin?: boolean;
    passwordHash?: string | null;
  };
  branding?: {
    brandName?: string | null;
    logoUrl?: string | null;
    faviconUrl?: string | null;
    primaryColor?: string | null;
    accentColor?: string | null;
    whitelabelMode?: string | null;
    customDomain?: string | null;
  } | null;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "") || `org-${crypto.randomBytes(3).toString("hex")}`
  );
}

export async function provisionCalendarFromControlPlane(
  input: ControlPlaneProvisionInput
): Promise<SessionPayload> {
  const email = input.owner.email.trim().toLowerCase();
  const displayName = (input.owner.name || email.split("@")[0] || "TWS User").trim();
  const rawRole = (input.owner.role || "").toLowerCase().trim();
  const rawAccountType = (input.accountType || "direct_customer").toLowerCase().trim();
  const isEnabled = input.isEnabled ?? true;

  const isGlobalPlatformAdmin =
    Boolean(input.owner.isGlobalAdmin) ||
    rawRole === "superman_admin" ||
    rawRole === "super_admin" ||
    rawRole === "product_super_admin";

  // 1. Platform Superman / Super Admin SSO Login
  if (isGlobalPlatformAdmin) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      const updated = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: displayName,
          role: "SUPER_ADMIN",
          isActive: true,
          externalAuthUserId: input.owner.authUserId || existing.externalAuthUserId,
          lastLoginAt: new Date(),
        },
      });
      return {
        userId: updated.id,
        email: updated.email,
        name: updated.name,
        role: updated.role,
        agencyId: null,
        accountId: null,
        impersonatedBy: null,
      };
    }

    const dummyHash = await hashPassword(crypto.randomUUID());
    const created = await prisma.user.create({
      data: {
        email,
        name: displayName,
        passwordHash: dummyHash,
        role: "SUPER_ADMIN",
        isActive: true,
        externalAuthUserId: input.owner.authUserId || null,
        lastLoginAt: new Date(),
      },
    });
    return {
      userId: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
      agencyId: null,
      accountId: null,
      impersonatedBy: null,
    };
  }

  // 2. Agency Account Types (white_label_agency / non_white_label_agency)
  const isAgencyAccount =
    rawAccountType === "white_label_agency" || rawAccountType === "non_white_label_agency";

  if (isAgencyAccount) {
    const baseSlug = slugify(input.organizationSlug || input.organizationName);
    const existingAgency = await prisma.agency.findFirst({
      where: {
        OR: [{ externalOrganizationId: input.organizationId }, { slug: baseSlug }],
      },
    });

    if (!isEnabled && !existingAgency) {
      return {
        userId: "",
        email,
        name: displayName,
        role: "AGENCY_ADMIN",
        agencyId: null,
        accountId: null,
        impersonatedBy: null,
      };
    }

    const prevBrand =
      (existingAgency?.brandingJson && typeof existingAgency.brandingJson === "object"
        ? (existingAgency.brandingJson as Record<string, unknown>)
        : {}) || {};

    const brandingJson: Prisma.InputJsonValue = {
      brandName: input.branding?.brandName || (prevBrand.brandName as string) || input.organizationName,
      logoUrl: input.branding?.logoUrl ?? (prevBrand.logoUrl as string | null) ?? null,
      faviconUrl: input.branding?.faviconUrl ?? (prevBrand.faviconUrl as string | null) ?? null,
      primaryColor: input.branding?.primaryColor || (prevBrand.primaryColor as string) || "#2563EB",
      accentColor: input.branding?.accentColor || (prevBrand.accentColor as string) || "#0F172A",
      supportEmail: (prevBrand.supportEmail as string) || "support@twscalendar.com",
      emailSenderName:
        input.branding?.brandName || (prevBrand.emailSenderName as string) || input.organizationName,
    };

    const whitelabelMode =
      rawAccountType === "white_label_agency" &&
      (input.branding?.whitelabelMode === "FULL" || existingAgency?.whitelabelMode === "FULL")
        ? "FULL"
        : "POWERED_BY_TWS";

    const agency = existingAgency
      ? await prisma.agency.update({
          where: { id: existingAgency.id },
          data: {
            externalOrganizationId: input.organizationId,
            accountType: rawAccountType,
            name: input.organizationName.trim(),
            status: isEnabled ? "ACTIVE" : "SUSPENDED",
            whitelabelMode,
            customDomain: input.branding?.customDomain || existingAgency.customDomain,
            domainVerified: Boolean(input.branding?.customDomain || existingAgency.domainVerified),
            brandingJson,
          },
        })
      : await prisma.agency.create({
          data: {
            externalOrganizationId: input.organizationId,
            accountType: rawAccountType,
            name: input.organizationName.trim(),
            slug: `${baseSlug}-${input.organizationId.slice(0, 6)}`,
            status: isEnabled ? "ACTIVE" : "SUSPENDED",
            whitelabelMode,
            customDomain: input.branding?.customDomain || null,
            domainVerified: Boolean(input.branding?.customDomain),
            brandingJson,
          },
        });

    const role: UserRole = rawRole === "staff" || rawRole === "agency_staff" ? "AGENCY_STAFF" : "AGENCY_ADMIN";
    if (!isEnabled) {
      await prisma.user.updateMany({
        where: { agencyId: agency.id },
        data: { isActive: false },
      });
    } else if (existingAgency && existingAgency.status !== "ACTIVE") {
      await prisma.user.updateMany({
        where: { agencyId: agency.id },
        data: { isActive: true },
      });
    }
    const existingUser = await prisma.user.findUnique({ where: { email } });
    const passwordHashToStore =
      input.owner.passwordHash ||
      (existingUser ? existingUser.passwordHash : await hashPassword(crypto.randomUUID()));

    const user = existingUser
      ? await prisma.user.update({
          where: { id: existingUser.id },
          data: {
            name: displayName,
            role,
            agencyId: agency.id,
            accountId: null,
            passwordHash: input.owner.passwordHash || existingUser.passwordHash,
            isActive: isEnabled,
            externalAuthUserId: input.owner.authUserId || existingUser.externalAuthUserId,
            lastLoginAt: new Date(),
          },
        })
      : await prisma.user.create({
          data: {
            email,
            name: displayName,
            passwordHash: passwordHashToStore,
            role,
            agencyId: agency.id,
            accountId: null,
            isActive: isEnabled,
            externalAuthUserId: input.owner.authUserId || null,
            lastLoginAt: new Date(),
          },
        });

    return {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      agencyId: user.agencyId,
      accountId: null,
      impersonatedBy: null,
    };
  }

  // 3. Direct Customer / Org Admin / Agency Client
  let parentAgencyId: string | null = null;
  if (input.parentOrganizationId) {
    const parentAgency = await prisma.agency.findUnique({
      where: { externalOrganizationId: input.parentOrganizationId },
      select: { id: true },
    });
    parentAgencyId = parentAgency?.id || null;
  }

  const baseSlug = slugify(input.organizationSlug || input.organizationName);
  const existingAccount = await prisma.account.findUnique({
    where: { externalOrganizationId: input.organizationId },
  });

  if (!isEnabled && !existingAccount) {
    return {
      userId: "",
      email,
      name: displayName,
      role: "CUSTOMER_ADMIN",
      agencyId: parentAgencyId,
      accountId: null,
      impersonatedBy: null,
    };
  }

  const resolvedAccountName =
    input.branding?.brandName?.trim() || input.organizationName.trim();

  const account = existingAccount
    ? await prisma.account.update({
        where: { id: existingAccount.id },
        data: {
          name: resolvedAccountName,
          accountType: rawAccountType,
          agencyId: parentAgencyId ?? existingAccount.agencyId,
          ownerEmail: email,
          status: isEnabled ? "ACTIVE" : "SUSPENDED",
          subscriptionStatus: isEnabled ? "ACTIVE" : "SUSPENDED",
        },
      })
    : await prisma.account.create({
        data: {
          externalOrganizationId: input.organizationId,
          accountType: rawAccountType,
          agencyId: parentAgencyId,
          name: resolvedAccountName,
          slug: `${baseSlug}-${input.organizationId.slice(0, 6)}`,
          ownerEmail: email,
          status: isEnabled ? "ACTIVE" : "SUSPENDED",
          subscriptionStatus: isEnabled ? "ACTIVE" : "SUSPENDED",
        },
      });

  const customerRole: UserRole =
    rawRole === "staff" || rawRole === "employee" || rawRole === "customer_staff"
      ? "CUSTOMER_STAFF"
      : "CUSTOMER_ADMIN";

  if (!isEnabled) {
    await prisma.user.updateMany({
      where: { accountId: account.id },
      data: { isActive: false },
    });
  } else if (existingAccount && existingAccount.status !== "ACTIVE") {
    await prisma.user.updateMany({
      where: { accountId: account.id },
      data: { isActive: true },
    });
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });
  const customerHashToStore =
    input.owner.passwordHash ||
    (existingUser ? existingUser.passwordHash : await hashPassword(crypto.randomUUID()));

  const user = existingUser
    ? await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name: displayName,
          role: customerRole,
          agencyId: account.agencyId,
          accountId: account.id,
          passwordHash: input.owner.passwordHash || existingUser.passwordHash,
          isActive: isEnabled,
          externalAuthUserId: input.owner.authUserId || existingUser.externalAuthUserId,
          lastLoginAt: new Date(),
        },
      })
    : await prisma.user.create({
        data: {
          email,
          name: displayName,
          passwordHash: customerHashToStore,
          role: customerRole,
          agencyId: account.agencyId,
          accountId: account.id,
          isActive: isEnabled,
          externalAuthUserId: input.owner.authUserId || null,
          lastLoginAt: new Date(),
        },
      });

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    agencyId: user.agencyId,
    accountId: user.accountId,
    impersonatedBy: null,
  };
}
