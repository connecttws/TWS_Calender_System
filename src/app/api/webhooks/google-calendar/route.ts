import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { invalidateGoogleBusyCache } from "@/lib/google-calendar";

export async function POST(request: NextRequest) {
  const channelId = request.headers.get("x-goog-channel-id");
  if (!channelId) {
    return NextResponse.json({ ok: true });
  }

  const conn = await prisma.calendarConnection.findFirst({
    where: { watchChannelId: channelId },
    select: { accountId: true },
  });

  if (conn) {
    await invalidateGoogleBusyCache(conn.accountId);
  }

  return NextResponse.json({ ok: true });
}
