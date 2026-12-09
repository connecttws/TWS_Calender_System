import assert from "node:assert/strict";
import test from "node:test";
import { maskSecretValues } from "../src/lib/audit";
import {
  createAgencySchema,
  createDirectCustomerSchema,
  createPlanSchema,
  validateAgencyPlanEntitlement,
} from "../src/lib/superman-validators";

test("agency plan white-label entitlement enforcement", () => {
  assert.deepEqual(
    validateAgencyPlanEntitlement("POWERED_BY_TWS", { allowsFullWhitelabel: false }),
    { ok: true }
  );
  assert.deepEqual(
    validateAgencyPlanEntitlement("FULL", { allowsFullWhitelabel: true }),
    { ok: true }
  );

  const denied = validateAgencyPlanEntitlement("FULL", { allowsFullWhitelabel: false });
  assert.equal(denied.ok, false);
});

test("superman agency, direct customer, and plan zod validators", () => {
  const validAgency = createAgencySchema.safeParse({
    name: "ABC Marketing Agency",
    slug: "abc-marketing",
    whitelabelMode: "FULL",
    adminName: "Rajesh",
    adminEmail: "admin@abc.com",
    adminPassword: "StrongPassword123",
    commercialRules: {
      minCustomerMonthlyPriceCents: 49900,
      maxDiscountPercent: 25,
      maxCustomers: 50,
    },
  });
  assert.equal(validAgency.success, true);

  const badSlugAgency = createAgencySchema.safeParse({
    name: "Bad Slug",
    slug: "Bad_Slug!",
    adminName: "Rajesh",
    adminEmail: "admin@abc.com",
    adminPassword: "StrongPassword123",
  });
  assert.equal(badSlugAgency.success, false);

  const validDirect = createDirectCustomerSchema.safeParse({
    name: "Consultant Vimal",
    slug: " team-with-someone ",
    ownerName: "Vimal Mehta",
    ownerEmail: "vimal@consulting.com",
    password: "StrongPassword123",
    timezone: "Asia/Kolkata",
  });
  assert.equal(validDirect.success, true);
  if (validDirect.success) {
    assert.equal(validDirect.data.slug, "team-with-someone");
  }

  const validPlan = createPlanSchema.safeParse({
    name: "Agency Pro",
    slug: "agency-pro",
    scope: "PLATFORM_AGENCY",
    priceMonthlyCents: 990000,
    currency: "INR",
    allowsFullWhitelabel: true,
    limitsJson: { maxCustomers: 50 },
  });
  assert.equal(validPlan.success, true);
});

test("integration secret masking hides raw credentials", () => {
  const masked = maskSecretValues({
    apiKey: "re_1234567890abcdef",
    shortKey: "abc",
    emptyKey: "",
  });

  assert.equal(masked.apiKey, "••••••••cdef");
  assert.equal(masked.shortKey, "••••••••****");
  assert.equal(masked.emptyKey, "");
  assert.equal(masked.apiKey.includes("123456"), false);
});
