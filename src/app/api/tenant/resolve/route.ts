import { NextRequest, NextResponse } from "next/server";
import { resolveTenantByHost } from "@/lib/tenant-resolver";

export async function GET(request: NextRequest) {
  const host =
    request.headers.get("x-tws-host") ??
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host");

  const tenant = await resolveTenantByHost(host);
  return NextResponse.json({ tenant });
}
