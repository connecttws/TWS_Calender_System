import assert from "node:assert/strict";
import test from "node:test";
import {
  createAgencyCustomerPlanSchema,
  updateAgencyBrandingSchema,
  updateAgencyDomainSchema,
  validateCustomerCapAgainstCommercialRules,
  validateCustomerPriceAgainstCommercialRules,
} from "../src/lib/agency-validators";

test("commercial rules enforce minimum customer price floor", () => {
  const rules = { minCustomerMonthlyPriceCents: 49900 };

  assert.equal(validateCustomerPriceAgainstCommercialRules(49900, rules).ok, true);
  assert.equal(validateCustomerPriceAgainstCommercialRules(99900, rules).ok, true);

  const belowFloor = validateCustomerPriceAgainstCommercialRules(29900, rules);
  assert.equal(belowFloor.ok, false);
});

test("commercial rules and plan limits enforce customer cap", () => {
  assert.equal(
    validateCustomerCapAgainstCommercialRules(10, { maxCustomers: 50 }, { maxCustomers: 25 }).ok,
    true
  );

  // Plan limit (25) is tighter than rule (50)
  const hitPlanCap = validateCustomerCapAgainstCommercialRules(
    25,
    { maxCustomers: 50 },
    { maxCustomers: 25 }
  );
  assert.equal(hitPlanCap.ok, false);

  // Rule cap (15) is tighter than plan limit (50)
  const hitRuleCap = validateCustomerCapAgainstCommercialRules(
    15,
    { maxCustomers: 15 },
    { maxCustomers: 50 }
  );
  assert.equal(hitRuleCap.ok, false);
});

test("agency branding, domain, and customer plan validators", () => {
  const validBranding = updateAgencyBrandingSchema.safeParse({
    brandName: "ABC Booking Cloud",
    logoUrl: "https://cdn.abcmarketing.com/logo.png",
    faviconUrl: null,
    primaryColor: "#7C3AED",
    accentColor: "#1E1B4B",
    supportEmail: "support@abcmarketing.com",
    emailSenderName: "ABC Booking Cloud",
  });
  assert.equal(validBranding.success, true);

  const badDomain = updateAgencyDomainSchema.safeParse({
    customDomain: "https://cal.abcmarketing.com/path",
  });
  assert.equal(badDomain.success, false);

  const validDomain = updateAgencyDomainSchema.safeParse({
    customDomain: "cal.abcmarketing.com",
  });
  assert.equal(validDomain.success, true);

  const validPlan = createAgencyCustomerPlanSchema.safeParse({
    name: "Clinic Pro",
    slug: "clinic-pro",
    priceMonthlyCents: 99900,
    currency: "INR",
    limitsJson: { maxEvents: 10, maxBookingsPerMonth: 300 },
  });
  assert.equal(validPlan.success, true);
});
