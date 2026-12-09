import { z } from "zod";
import { isValidIanaTimezone } from "@/lib/timezone";
import { slugRegex } from "@/lib/superman-validators";

export interface AgencyCommercialRules {
  minCustomerMonthlyPriceCents?: number;
  maxDiscountPercent?: number;
  maxCustomers?: number;
}

const optionalUrlOrPathSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) =>
      val === "" ||
      val.startsWith("https://") ||
      val.startsWith("http://") ||
      val.startsWith("/") ||
      val.startsWith("data:image/"),
    "Must be a valid http(s) URL, relative path, or image data URI"
  )
  .nullable()
  .optional();

export const updateAgencyBrandingSchema = z.object({
  brandName: z.string().trim().min(2).max(80),
  logoUrl: optionalUrlOrPathSchema,
  faviconUrl: optionalUrlOrPathSchema,
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "Invalid hex color"),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{3,8}$/, "Invalid hex color"),
  supportEmail: z.string().trim().email(),
  emailSenderName: z.string().trim().min(2).max(80),
});

export const hostnameRegex =
  /^(?=.{3,120}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export const updateAgencyDomainSchema = z.object({
  customDomain: z
    .string()
    .trim()
    .toLowerCase()
    .refine((val) => val === "" || hostnameRegex.test(val), "Enter a valid domain like cal.youragency.com")
    .nullable(),
});

export const createAgencyCustomerPlanSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().toLowerCase().min(2).max(50).regex(slugRegex, "Slug must be lowercase alphanumeric with hyphens"),
  priceMonthlyCents: z.number().int().min(0),
  currency: z.string().trim().min(3).max(5).default("INR"),
  limitsJson: z
    .object({
      maxEvents: z.number().int().min(1).optional(),
      maxBookingsPerMonth: z.number().int().min(1).optional(),
    })
    .default({}),
  isActive: z.boolean().default(true),
});

export const updateAgencyCustomerPlanSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  priceMonthlyCents: z.number().int().min(0).optional(),
  currency: z.string().trim().min(3).max(5).optional(),
  limitsJson: z
    .object({
      maxEvents: z.number().int().min(1).optional(),
      maxBookingsPerMonth: z.number().int().min(1).optional(),
    })
    .optional(),
  isActive: z.boolean().optional(),
});

export const createAgencyCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().toLowerCase().min(2).max(50).regex(slugRegex, "Slug must be lowercase alphanumeric with hyphens"),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: z.string().trim().email(),
  password: z.string().min(8).max(100),
  timezone: z.string().trim().min(2).max(60).default("Asia/Kolkata").refine(isValidIanaTimezone, "Invalid timezone"),
  planId: z.string().uuid().nullable().optional(),
});

export const updateAgencyCustomerSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  timezone: z.string().trim().min(2).max(60).refine(isValidIanaTimezone, "Invalid timezone").optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "PENDING"]).optional(),
  planId: z.string().uuid().nullable().optional(),
  subscriptionStatus: z.enum(["ACTIVE", "PAST_DUE", "CANCELLED", "TRIALING"]).optional(),
});

export function validateCustomerPriceAgainstCommercialRules(
  priceMonthlyCents: number,
  rules: AgencyCommercialRules | null | undefined
): { ok: true } | { ok: false; error: string } {
  const floorCents = rules?.minCustomerMonthlyPriceCents ?? 0;
  if (priceMonthlyCents < floorCents) {
    return {
      ok: false,
      error: `Customer price cannot be below TWS minimum floor of ${floorCents / 100}.`,
    };
  }
  return { ok: true };
}

export function validateCustomerCapAgainstCommercialRules(
  currentCustomerCount: number,
  rules: AgencyCommercialRules | null | undefined,
  agencyPlanLimits?: { maxCustomers?: number } | null
): { ok: true } | { ok: false; error: string } {
  const ruleCap = rules?.maxCustomers;
  const planCap = agencyPlanLimits?.maxCustomers;
  const effectiveCap =
    ruleCap !== undefined && planCap !== undefined
      ? Math.min(ruleCap, planCap)
      : ruleCap ?? planCap;

  if (effectiveCap !== undefined && currentCustomerCount >= effectiveCap) {
    return {
      ok: false,
      error: `Customer limit reached (${effectiveCap}). Upgrade your agency plan or request a higher cap from TWS.`,
    };
  }
  return { ok: true };
}
