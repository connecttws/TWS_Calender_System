import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { provisionCalendarFromControlPlane } from "@/lib/control-plane-provisioning";

export const dynamic = "force-dynamic";

const provisionSchema = z.object({
  event: z.enum(["tenant.provision", "tenant.revoke"]),
  organizationId: z.string().uuid(),
  organizationName: z.string().min(1),
  organizationSlug: z.string().optional(),
  accountType: z.string().optional(),
  parentOrganizationId: z.string().uuid().nullable().optional(),
  isEnabled: z.boolean().default(true),
  owner: z.object({
    authUserId: z.string().optional().nullable(),
    email: z.string().email(),
    name: z.string().optional().nullable(),
    role: z.string().optional().nullable(),
    passwordHash: z.string().nullable().optional(),
  }),
  branding: z
    .object({
      brandName: z.string().nullable().optional(),
      logoUrl: z.string().nullable().optional(),
      faviconUrl: z.string().nullable().optional(),
      primaryColor: z.string().nullable().optional(),
      accentColor: z.string().nullable().optional(),
      whitelabelMode: z.string().nullable().optional(),
      customDomain: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

function verifySignature(rawBody: string, ts: string | null, sig: string | null): boolean {
  const secret = process.env.TWS_PROVISION_SECRET || process.env.JWT_SECRET;
  if (!secret || !ts || !sig) return false;
  const num = Number(ts);
  if (!Number.isFinite(num) || Math.abs(Date.now() / 1000 - num) > 300) return false;

  const expected = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  try {
    const a = Buffer.from(sig, "hex");
    const b = Buffer.from(expected, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  if (
    !verifySignature(
      rawBody,
      request.headers.get("x-tws-timestamp"),
      request.headers.get("x-tws-signature")
    )
  ) {
    return NextResponse.json({ error: "Invalid provisioning signature." }, { status: 401 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = provisionSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid payload." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const session = await provisionCalendarFromControlPlane({
    organizationId: d.organizationId,
    organizationName: d.organizationName,
    organizationSlug: d.organizationSlug,
    accountType: d.accountType,
    parentOrganizationId: d.parentOrganizationId || null,
    isEnabled: d.event === "tenant.revoke" ? false : d.isEnabled,
    owner: {
      authUserId: d.owner.authUserId || null,
      email: d.owner.email,
      name: d.owner.name || null,
      role: d.owner.role || "org_admin",
      passwordHash: d.owner.passwordHash || null,
    },
    branding: d.branding || null,
  });

  return NextResponse.json({ success: true, session });
}
