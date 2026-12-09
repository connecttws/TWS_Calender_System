import crypto from "node:crypto";
import { cacheDelete, cacheGet, cacheSet } from "@/lib/cache";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import type { BusyInterval } from "@/lib/slot-engine";

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  isConfigured: boolean;
}

export async function getGoogleOAuthConfig(fallbackOrigin?: string): Promise<GoogleOAuthConfig> {
  let clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  let clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  let redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() ?? "";

  try {
    const rec = await prisma.platformIntegration.findUnique({
      where: { provider: "GOOGLE_CALENDAR" },
    });
    if (rec && rec.isEnabled) {
      const cfg = (rec.configJson ?? {}) as Record<string, unknown>;
      const sec = (rec.secretsJson ?? {}) as Record<string, unknown>;
      if (typeof cfg.clientId === "string" && cfg.clientId.trim()) clientId = cfg.clientId.trim();
      if (typeof cfg.redirectUri === "string" && cfg.redirectUri.trim()) {
        redirectUri = cfg.redirectUri.trim();
      }
      if (typeof sec.clientSecret === "string" && sec.clientSecret.trim()) {
        clientSecret = sec.clientSecret.trim();
      }
    }
  } catch {
    // Fall back to environment variables
  }

  if (!redirectUri && fallbackOrigin) {
    redirectUri = `${fallbackOrigin}/api/integrations/google/callback`;
  }

  return {
    clientId,
    clientSecret,
    redirectUri,
    isConfigured: Boolean(clientId && clientSecret && redirectUri),
  };
}

async function getValidAccessToken(connectionId: string): Promise<{
  accessToken: string;
  externalEmail: string;
} | null> {
  const conn = await prisma.calendarConnection.findUnique({ where: { id: connectionId } });
  if (!conn) return null;

  let accessToken = decryptSecret(conn.encryptedAccessToken);
  const refreshToken = decryptSecret(conn.encryptedRefreshToken);

  if (conn.tokenExpiresAt.getTime() > Date.now() + 60_000) {
    return { accessToken, externalEmail: conn.externalEmail };
  }

  const oauth = await getGoogleOAuthConfig();
  if (!oauth.isConfigured || !refreshToken) {
    return null;
  }

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  accessToken = data.access_token;
  await prisma.calendarConnection.update({
    where: { id: conn.id },
    data: {
      encryptedAccessToken: encryptSecret(accessToken),
      tokenExpiresAt: new Date(Date.now() + (data.expires_in ?? 3600) * 1000),
    },
  });

  return { accessToken, externalEmail: conn.externalEmail };
}

async function getGoogleBusyVersion(accountId: string): Promise<string> {
  return (await cacheGet<string>(`gcal:ver:${accountId}`)) ?? "0";
}

export async function invalidateGoogleBusyCache(accountId: string): Promise<void> {
  await Promise.all([
    cacheSet(`gcal:ver:${accountId}`, `${Date.now()}`, 86400),
    cacheDelete(`gcal:busy:${accountId}`),
  ]);
}

export async function getGoogleBusyIntervals(
  accountId: string,
  timeMin: Date,
  timeMax: Date
): Promise<BusyInterval[]> {
  const ver = await getGoogleBusyVersion(accountId);
  const minDay = timeMin.toISOString().slice(0, 10);
  const maxDay = timeMax.toISOString().slice(0, 10);
  const cacheKey = `gcal:busy:${accountId}:${minDay}:${maxDay}:v${ver}`;
  const cached = await cacheGet<Array<{ start: string; end: string }>>(cacheKey);
  if (cached) {
    return cached.map((item) => ({
      startUtc: new Date(item.start),
      endUtc: new Date(item.end),
    }));
  }

  const conn = await prisma.calendarConnection.findFirst({
    where: { accountId, provider: "GOOGLE", isPrimary: true },
  });
  if (!conn) {
    // Cache empty busy list briefly when Google Calendar is not connected to avoid repeated DB lookups
    await cacheSet(cacheKey, [], 120);
    return [];
  }

  try {
    const auth = await getValidAccessToken(conn.id);
    if (!auth) return [];

    const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        items: [{ id: "primary" }],
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) return [];
    const json = (await res.json()) as {
      calendars?: { primary?: { busy?: Array<{ start: string; end: string }> } };
    };
    const busyList = json.calendars?.primary?.busy ?? [];
    await cacheSet(cacheKey, busyList, 60);

    return busyList.map((b) => ({
      startUtc: new Date(b.start),
      endUtc: new Date(b.end),
    }));
  } catch {
    return [];
  }
}

export async function createGoogleCalendarEvent(params: {
  accountId: string;
  summary: string;
  description: string;
  startUtc: Date;
  endUtc: Date;
  attendeeEmail: string;
  attendeeName: string;
  createMeetLink: boolean;
}): Promise<{ googleEventId: string | null; meetingUrl: string | null }> {
  const conn = await prisma.calendarConnection.findFirst({
    where: { accountId: params.accountId, provider: "GOOGLE", isPrimary: true },
  });
  if (!conn) return { googleEventId: null, meetingUrl: null };

  try {
    const auth = await getValidAccessToken(conn.id);
    if (!auth) return { googleEventId: null, meetingUrl: null };

    const conferenceParam = params.createMeetLink ? "?conferenceDataVersion=1" : "";
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events${conferenceParam}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          summary: params.summary,
          description: params.description,
          start: { dateTime: params.startUtc.toISOString() },
          end: { dateTime: params.endUtc.toISOString() },
          attendees: [{ email: params.attendeeEmail, displayName: params.attendeeName }],
          ...(params.createMeetLink
            ? {
                conferenceData: {
                  createRequest: {
                    requestId: crypto.randomUUID(),
                    conferenceSolutionKey: { type: "hangoutsMeet" },
                  },
                },
              }
            : {}),
        }),
      }
    );

    if (!res.ok) return { googleEventId: null, meetingUrl: null };
    const created = (await res.json()) as {
      id?: string;
      hangoutLink?: string;
    };

    await invalidateGoogleBusyCache(params.accountId);
    return {
      googleEventId: created.id ?? null,
      meetingUrl: created.hangoutLink ?? null,
    };
  } catch {
    return { googleEventId: null, meetingUrl: null };
  }
}

export async function updateGoogleCalendarEvent(params: {
  accountId: string;
  googleEventId: string;
  startUtc: Date;
  endUtc: Date;
}): Promise<void> {
  const conn = await prisma.calendarConnection.findFirst({
    where: { accountId: params.accountId, provider: "GOOGLE", isPrimary: true },
  });
  if (!conn) return;

  try {
    const auth = await getValidAccessToken(conn.id);
    if (!auth) return;

    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        params.googleEventId
      )}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          start: { dateTime: params.startUtc.toISOString() },
          end: { dateTime: params.endUtc.toISOString() },
        }),
      }
    );
    await invalidateGoogleBusyCache(params.accountId);
  } catch {
    // Non-blocking sync
  }
}

export async function deleteGoogleCalendarEvent(
  accountId: string,
  googleEventId: string
): Promise<void> {
  const conn = await prisma.calendarConnection.findFirst({
    where: { accountId, provider: "GOOGLE", isPrimary: true },
  });
  if (!conn) return;

  try {
    const auth = await getValidAccessToken(conn.id);
    if (!auth) return;

    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        googleEventId
      )}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${auth.accessToken}` },
      }
    );
    await invalidateGoogleBusyCache(accountId);
  } catch {
    // Non-blocking sync
  }
}
