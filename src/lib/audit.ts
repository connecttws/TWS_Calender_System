import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

interface RecordAuditInput {
  actorUserId: string;
  impersonatedBy?: string | null;
  agencyId?: string | null;
  accountId?: string | null;
  action: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: RecordAuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      impersonatedBy: input.impersonatedBy ?? null,
      agencyId: input.agencyId ?? null,
      accountId: input.accountId ?? null,
      action: input.action,
      metadataJson: (input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export function maskSecretValues(secrets: unknown): Record<string, string> {
  const obj = (secrets && typeof secrets === "object" ? secrets : {}) as Record<string, unknown>;
  const masked: Record<string, string> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string" && value.trim().length > 0) {
      const tail = value.length > 4 ? value.slice(-4) : "****";
      masked[key] = `••••••••${tail}`;
    } else {
      masked[key] = "";
    }
  }
  return masked;
}
