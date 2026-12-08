import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { dispatchPendingNotificationJobs } from "@/lib/notifications";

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

  const summary = await dispatchPendingNotificationJobs(100);
  return NextResponse.json({ ok: true, ...summary });
}
