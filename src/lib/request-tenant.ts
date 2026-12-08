import { headers } from "next/headers";
import { resolveTenantByHost } from "@/lib/tenant-resolver";
import type { ResolvedTenantContext } from "@/types/tenant";

export async function getRequestTenant(): Promise<ResolvedTenantContext> {
  const headerStore = await headers();
  const host =
    headerStore.get("x-tws-host") ??
    headerStore.get("x-forwarded-host") ??
    headerStore.get("host");
  return resolveTenantByHost(host);
}
