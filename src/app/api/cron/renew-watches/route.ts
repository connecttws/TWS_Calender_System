import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  const hasCronAuth = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!hasCronAuth) {
    const session = await getCurrentSession();
    if (!session || session.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const threshold = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const expiring = await prisma.calendarConnection.findMany({
    where: {
      provider: "GOOGLE",
      watchExpiry: { lte: threshold },
    },
    select: { id: true, accountId: true, externalEmail: true, watchExpiry: true },
  });

  return NextResponse.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    expiringCount: expiring.length,
  });
}
