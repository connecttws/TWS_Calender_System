import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/audit";
import { getCurrentSession, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST() {
  const session = await getCurrentSession();
  if (!session || !session.impersonatedBy) {
    return NextResponse.json({ error: "No active impersonation session." }, { status: 400 });
  }

  const superAdmin = await prisma.user.findUnique({
    where: { id: session.impersonatedBy },
  });

  if (!superAdmin || !superAdmin.isActive || superAdmin.role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Original SuperMan Admin account unavailable." }, { status: 403 });
  }

  await setSessionCookie({
    userId: superAdmin.id,
    email: superAdmin.email,
    name: superAdmin.name,
    role: "SUPER_ADMIN",
    agencyId: null,
    accountId: null,
    impersonatedBy: null,
  });

  await recordAuditLog({
    actorUserId: superAdmin.id,
    impersonatedBy: superAdmin.id,
    agencyId: session.agencyId,
    accountId: session.accountId,
    action: "IMPERSONATION_ENDED",
    metadata: { exitedEmail: session.email },
  });

  return NextResponse.json({ redirectTo: "/superman" });
}
