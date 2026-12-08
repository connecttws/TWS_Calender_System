import { NextRequest, NextResponse } from "next/server";
import {
  billingWebhookSchema,
  processBillingWebhookEvent,
  verifyBillingWebhookSignature,
} from "@/lib/billing";
import { prisma } from "@/lib/db";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature =
      request.headers.get("x-tws-signature") ?? request.headers.get("x-razorpay-signature");

    const gateway = await prisma.platformIntegration.findUnique({
      where: { provider: "BILLING_GATEWAY" },
    });
    const secrets = (gateway?.secretsJson ?? {}) as Record<string, unknown>;
    const webhookSecret =
      (typeof secrets.webhookSecret === "string" && secrets.webhookSecret) ||
      process.env.BILLING_WEBHOOK_SECRET ||
      "";

    if (!verifyBillingWebhookSignature(rawBody, signature, webhookSecret)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }

    const parsed = billingWebhookSchema.safeParse(JSON.parse(rawBody));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
    }

    const cfg = (gateway?.configJson ?? {}) as Record<string, unknown>;
    const providerName = typeof cfg.gateway === "string" ? cfg.gateway : "BILLING_GATEWAY";
    const result = await processBillingWebhookEvent(parsed.data, providerName);

    return NextResponse.json({ ok: true, invoiceId: result.invoice.id });
  } catch (error) {
    console.error("Billing webhook error:", error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
