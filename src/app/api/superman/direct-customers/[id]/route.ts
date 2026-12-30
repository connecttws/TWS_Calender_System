import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { recordAuditLog } from "@/lib/audit";
import { invalidateSessionActiveCaches } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { updateDirectCustomerSchema } from "@/lib/superman-validators";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateDirectCustomerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const existing = await prisma.account.findFirst({
      where: { id, agencyId: null },
    });
    if (!existing) {
      return NextResponse.json({ error: "Direct customer not found." }, { status: 404 });
    }

    const input = parsed.data;
    if (input.planId) {
      const plan = await prisma.plan.findUnique({ where: { id: input.planId } });
      if (!plan || plan.scope !== "PLATFORM_DIRECT") {
        return NextResponse.json({ error: "Invalid direct plan." }, { status: 400 });
      }
    }

    const updated = await prisma.account.update({
      where: { id },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        ...(input.timezone ? { timezone: input.timezone } : {}),
        ...(input.status ? { status: input.status } : {}),
        ...(input.planId !== undefined ? { planId: input.planId } : {}),
        ...(input.subscriptionStatus ? { subscriptionStatus: input.subscriptionStatus } : {}),
      },
    });

    if (input.status) {
      await invalidateSessionActiveCaches({ accountId: updated.id });
    }

    await recordAuditLog({
      actorUserId: session.userId,
      accountId: updated.id,
      action: "DIRECT_CUSTOMER_UPDATED",
      metadata: {
        status: updated.status,
        subscriptionStatus: updated.subscriptionStatus,
        planId: updated.planId,
      },
    });

    return NextResponse.json({ account: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
