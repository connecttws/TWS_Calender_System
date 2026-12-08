import { NextRequest, NextResponse } from "next/server";
import { handleApiError, requireApiSession } from "@/lib/api-auth";
import { prisma } from "@/lib/db";
import { ROLE_GROUPS } from "@/lib/tenant-scope";

export async function GET(request: NextRequest) {
  try {
    await requireApiSession(ROLE_GROUPS.SUPER_ADMIN);
    const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? "50");
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 200) : 50;

    const logs = await prisma.auditLog.findMany({
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        actor: { select: { name: true, email: true, role: true } },
        impersonator: { select: { name: true, email: true } },
        agency: { select: { name: true, slug: true } },
        account: { select: { name: true, slug: true } },
      },
    });

    return NextResponse.json({ logs });
  } catch (error) {
    return handleApiError(error);
  }
}
