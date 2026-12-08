import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const billingWebhookSchema = z.object({
  event: z.enum([
    "invoice.paid",
    "payment.failed",
    "subscription.activated",
    "subscription.cancelled",
  ]),
  targetType: z.enum(["AGENCY", "ACCOUNT"]),
  targetId: z.string().uuid(),
  planId: z.string().uuid().optional(),
  amountCents: z.number().int().min(0).default(0),
  currency: z.string().min(3).max(5).default("INR"),
  externalRef: z.string().max(120).optional(),
});

export function verifyBillingWebhookSignature(
  rawBody: string,
  providedSignature: string | null,
  webhookSecret: string
): boolean {
  if (!providedSignature || !webhookSecret) return false;
  const expected = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const a = Buffer.from(providedSignature.trim(), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function processBillingWebhookEvent(
  payload: z.infer<typeof billingWebhookSchema>,
  providerName = "BILLING_GATEWAY"
) {
  const isPositive =
    payload.event === "invoice.paid" || payload.event === "subscription.activated";
  const nextAccountStatus = isPositive ? "ACTIVE" : "SUSPENDED";
  const nextSubscriptionStatus =
    payload.event === "subscription.cancelled"
      ? "CANCELLED"
      : payload.event === "payment.failed"
        ? "PAST_DUE"
        : "ACTIVE";

  if (payload.targetType === "AGENCY") {
    const agency = await prisma.agency.findUnique({ where: { id: payload.targetId } });
    if (!agency) throw new Error("Agency not found");

    const updatedAgency = await prisma.agency.update({
      where: { id: agency.id },
      data: {
        status: nextAccountStatus,
        ...(payload.planId ? { planId: payload.planId } : {}),
      },
    });

    const invoice = await prisma.billingInvoice.create({
      data: {
        scope: "PLATFORM_AGENCY",
        agencyId: agency.id,
        planId: payload.planId ?? agency.planId,
        amountCents: payload.amountCents,
        currency: payload.currency,
        status: isPositive ? "PAID" : "PAST_DUE",
        provider: providerName,
        externalRef: payload.externalRef ?? null,
        paidAt: isPositive ? new Date() : null,
      },
    });

    return { agency: updatedAgency, invoice };
  }

  const account = await prisma.account.findUnique({ where: { id: payload.targetId } });
  if (!account) throw new Error("Account not found");

  const updatedAccount = await prisma.account.update({
    where: { id: account.id },
    data: {
      status: nextAccountStatus,
      subscriptionStatus: nextSubscriptionStatus,
      ...(payload.planId ? { planId: payload.planId } : {}),
    },
  });

  const invoice = await prisma.billingInvoice.create({
    data: {
      scope: account.agencyId ? "AGENCY_CUSTOMER" : "PLATFORM_DIRECT",
      agencyId: account.agencyId,
      accountId: account.id,
      planId: payload.planId ?? account.planId,
      amountCents: payload.amountCents,
      currency: payload.currency,
      status: isPositive ? "PAID" : "PAST_DUE",
      provider: providerName,
      externalRef: payload.externalRef ?? null,
      paidAt: isPositive ? new Date() : null,
    },
  });

  return { account: updatedAccount, invoice };
}
