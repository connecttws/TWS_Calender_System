import { NextRequest, NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { resolveTenantByHost } from "@/lib/tenant-resolver";

export async function GET(request: NextRequest) {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const host =
    request.headers.get("x-tws-host") ??
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host");

  const tenant = await resolveTenantByHost(host);
  return NextResponse.json({ session, tenant });
}
