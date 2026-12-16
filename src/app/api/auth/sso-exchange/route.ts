import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";
import { setSessionCookie } from "@/lib/auth";
import { provisionCalendarFromControlPlane } from "@/lib/control-plane-provisioning";
import { getJwtSecretBytes } from "@/lib/secrets";
import { getDashboardPathForRole } from "@/lib/tenant-scope";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const ticket = searchParams.get("ticket");
    if (!ticket) {
      return NextResponse.redirect(new URL("/login?error=Missing+SSO+ticket", request.url));
    }

    const { payload } = await jwtVerify(ticket, getJwtSecretBytes(), {
      algorithms: ["HS256"],
    });

    if (payload.purpose !== "tws_sso_ticket") {
      return NextResponse.redirect(new URL("/login?error=Invalid+SSO+ticket", request.url));
    }

    const email = String(payload.email || "").trim().toLowerCase();
    const organizationId = payload.organizationId
      ? String(payload.organizationId)
      : payload.globalOrganizationId
        ? String(payload.globalOrganizationId)
        : "";

    if (!email || !organizationId) {
      return NextResponse.redirect(
        new URL("/login?error=SSO+ticket+missing+organization+context", request.url)
      );
    }

    const brandingPayload =
      payload.branding && typeof payload.branding === "object"
        ? (payload.branding as {
            brandName?: string | null;
            logoUrl?: string | null;
            faviconUrl?: string | null;
            primaryColor?: string | null;
            accentColor?: string | null;
            whitelabelMode?: string | null;
            customDomain?: string | null;
          })
        : null;

    const sessionPayload = await provisionCalendarFromControlPlane({
      organizationId,
      organizationName: String(
        payload.organizationName || brandingPayload?.brandName || "TWS Calendar Account"
      ),
      organizationSlug: payload.organizationSlug ? String(payload.organizationSlug) : null,
      accountType: payload.accountType ? String(payload.accountType) : "direct_customer",
      parentOrganizationId: payload.parentOrganizationId
        ? String(payload.parentOrganizationId)
        : null,
      isEnabled: true,
      owner: {
        authUserId: payload.authUserId ? String(payload.authUserId) : null,
        email,
        name: payload.name ? String(payload.name) : null,
        role: payload.role ? String(payload.role) : "org_admin",
        isGlobalAdmin: Boolean(payload.isGlobalAdmin),
      },
      branding: brandingPayload,
    });

    await setSessionCookie(sessionPayload);
    const dest = getDashboardPathForRole(sessionPayload.role);
    return NextResponse.redirect(new URL(dest, request.url));
  } catch (err) {
    console.error("[CALENDAR-SSO-EXCHANGE]", err);
    return NextResponse.redirect(new URL("/login?error=SSO+verification+failed", request.url));
  }
}
