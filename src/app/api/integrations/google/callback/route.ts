import { jwtVerify } from "jose";
import { NextRequest, NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { invalidateAccountSlotCache } from "@/lib/booking-service";
import { encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { getGoogleOAuthConfig, invalidateGoogleBusyCache } from "@/lib/google-calendar";
import { getJwtSecretBytes } from "@/lib/secrets";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const stateToken = request.nextUrl.searchParams.get("state");
  const oauthError = request.nextUrl.searchParams.get("error");

  if (oauthError || !code || !stateToken) {
    return NextResponse.redirect(new URL("/dashboard/notifications?google=error", request.url));
  }

  try {
    const { payload } = await jwtVerify(stateToken, getJwtSecretBytes(), { algorithms: ["HS256"] });
    const accountId = typeof payload.accountId === "string" ? payload.accountId : null;
    const userId = typeof payload.userId === "string" ? payload.userId : null;
    if (!accountId || !userId) {
      return NextResponse.redirect(new URL("/dashboard/notifications?google=invalid_state", request.url));
    }

    const oauth = await getGoogleOAuthConfig(request.nextUrl.origin);
    if (!oauth.isConfigured) {
      return NextResponse.redirect(
        new URL("/dashboard/notifications?google=not_configured", request.url)
      );
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: oauth.clientId,
        client_secret: oauth.clientSecret,
        redirect_uri: oauth.redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL("/dashboard/notifications?google=token_failed", request.url));
    }

    const tokens = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };

    if (!tokens.access_token) {
      return NextResponse.redirect(new URL("/dashboard/notifications?google=token_failed", request.url));
    }

    const userInfoRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const userInfo = userInfoRes.ok
      ? ((await userInfoRes.json()) as { email?: string })
      : { email: "google-user@calendar" };

    const externalEmail = userInfo.email ?? "google-user@calendar";
    const expiresAt = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000);

    const existing = await prisma.calendarConnection.findFirst({
      where: { accountId, provider: "GOOGLE", externalEmail },
    });

    if (existing) {
      await prisma.calendarConnection.update({
        where: { id: existing.id },
        data: {
          encryptedAccessToken: encryptSecret(tokens.access_token),
          ...(tokens.refresh_token
            ? { encryptedRefreshToken: encryptSecret(tokens.refresh_token) }
            : {}),
          tokenExpiresAt: expiresAt,
          isPrimary: true,
        },
      });
    } else {
      await prisma.calendarConnection.create({
        data: {
          accountId,
          userId,
          provider: "GOOGLE",
          externalEmail,
          encryptedAccessToken: encryptSecret(tokens.access_token),
          encryptedRefreshToken: encryptSecret(tokens.refresh_token ?? ""),
          tokenExpiresAt: expiresAt,
          isPrimary: true,
        },
      });
    }

    await Promise.all([
      invalidateGoogleBusyCache(accountId),
      invalidateAccountSlotCache(accountId),
    ]);
    await recordAuditLog({
      actorUserId: userId,
      accountId,
      action: "GOOGLE_CALENDAR_CONNECTED",
      metadata: { externalEmail },
    });

    return NextResponse.redirect(new URL("/dashboard/notifications?google=connected", request.url));
  } catch {
    return NextResponse.redirect(new URL("/dashboard/notifications?google=error", request.url));
  }
}
