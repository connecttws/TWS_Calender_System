import assert from "node:assert/strict";
import test from "node:test";
import { signSessionToken, verifySessionToken } from "../src/lib/auth";
import {
  extractAgencySubdomainSlug,
  normalizeHost,
} from "../src/lib/tenant-resolver";
import {
  assertCanAccessAccount,
  assertCanAccessAgency,
  assertRole,
  assertUserAllowedOnHost,
  buildAccountScopeFilter,
  getDashboardPathForRole,
  TenantAuthorizationError,
} from "../src/lib/tenant-scope";
import type { SessionPayload } from "../src/types/tenant";

const superAdmin: SessionPayload = {
  userId: "u-super",
  email: "superman@twscalendar.com",
  name: "SuperMan",
  role: "SUPER_ADMIN",
  agencyId: null,
  accountId: null,
  impersonatedBy: null,
};

const agencyAdminA: SessionPayload = {
  userId: "u-agency-a",
  email: "admin@abc.com",
  name: "ABC Admin",
  role: "AGENCY_ADMIN",
  agencyId: "agency-a",
  accountId: null,
  impersonatedBy: null,
};

const customerDrAnand: SessionPayload = {
  userId: "u-anand",
  email: "anand@clinic.com",
  name: "Dr. Anand",
  role: "CUSTOMER_ADMIN",
  agencyId: "agency-a",
  accountId: "acc-anand",
  impersonatedBy: null,
};

const directCustomerVimal: SessionPayload = {
  userId: "u-vimal",
  email: "vimal@consulting.com",
  name: "Vimal",
  role: "CUSTOMER_ADMIN",
  agencyId: null,
  accountId: "acc-vimal",
  impersonatedBy: null,
};

test("host normalization and agency subdomain extraction", () => {
  assert.equal(normalizeHost("ABC.TWSCalendar.com:443"), "abc.twscalendar.com");
  assert.equal(normalizeHost("cal.abcmarketing.com, proxy.internal"), "cal.abcmarketing.com");

  assert.equal(extractAgencySubdomainSlug("abc.twscalendar.com", "twscalendar.com"), "abc");
  assert.equal(extractAgencySubdomainSlug("abc.localhost", "twscalendar.com"), "abc");
  assert.equal(extractAgencySubdomainSlug("app.twscalendar.com", "twscalendar.com"), null);
  assert.equal(extractAgencySubdomainSlug("book.twscalendar.com", "twscalendar.com"), null);
  assert.equal(extractAgencySubdomainSlug("cal.abcmarketing.com", "twscalendar.com"), null);
});

test("host-level sign-in boundary enforcement", () => {
  // Primary platform host allows all roles
  assert.doesNotThrow(() =>
    assertUserAllowedOnHost({ role: "SUPER_ADMIN", agencyId: null }, null)
  );
  assert.doesNotThrow(() =>
    assertUserAllowedOnHost({ role: "CUSTOMER_ADMIN", agencyId: null }, null)
  );

  // Agency host allows that agency's admin and customers
  assert.doesNotThrow(() =>
    assertUserAllowedOnHost({ role: "AGENCY_ADMIN", agencyId: "agency-a" }, "agency-a")
  );
  assert.doesNotThrow(() =>
    assertUserAllowedOnHost({ role: "CUSTOMER_ADMIN", agencyId: "agency-a" }, "agency-a")
  );

  // Agency host blocks SuperMan, Direct customers, and other agencies
  assert.throws(
    () => assertUserAllowedOnHost({ role: "SUPER_ADMIN", agencyId: null }, "agency-a"),
    TenantAuthorizationError
  );
  assert.throws(
    () => assertUserAllowedOnHost({ role: "CUSTOMER_ADMIN", agencyId: null }, "agency-a"),
    TenantAuthorizationError
  );
  assert.throws(
    () => assertUserAllowedOnHost({ role: "CUSTOMER_ADMIN", agencyId: "agency-b" }, "agency-a"),
    TenantAuthorizationError
  );
});

test("strict account and agency tenant isolation", () => {
  // Query scope filters
  assert.deepEqual(buildAccountScopeFilter(superAdmin), {});
  assert.deepEqual(buildAccountScopeFilter(superAdmin, "agency-a"), { agencyId: "agency-a" });
  assert.deepEqual(buildAccountScopeFilter(agencyAdminA), { agencyId: "agency-a" });
  assert.deepEqual(buildAccountScopeFilter(customerDrAnand), { id: "acc-anand" });
  assert.deepEqual(buildAccountScopeFilter(directCustomerVimal), { id: "acc-vimal" });

  // Cross-agency filter attempt blocked
  assert.throws(
    () => buildAccountScopeFilter(agencyAdminA, "agency-b"),
    TenantAuthorizationError
  );

  // Account access checks
  assert.doesNotThrow(() =>
    assertCanAccessAccount(agencyAdminA, { id: "acc-anand", agencyId: "agency-a" })
  );
  assert.throws(
    () => assertCanAccessAccount(agencyAdminA, { id: "acc-vimal", agencyId: null }),
    TenantAuthorizationError
  );
  assert.throws(
    () => assertCanAccessAccount(customerDrAnand, { id: "acc-rahul", agencyId: "agency-a" }),
    TenantAuthorizationError
  );
  assert.throws(
    () => assertCanAccessAccount(directCustomerVimal, { id: "acc-anand", agencyId: "agency-a" }),
    TenantAuthorizationError
  );

  // Agency access checks
  assert.doesNotThrow(() => assertCanAccessAgency(superAdmin, "agency-b"));
  assert.doesNotThrow(() => assertCanAccessAgency(agencyAdminA, "agency-a"));
  assert.throws(() => assertCanAccessAgency(agencyAdminA, "agency-b"), TenantAuthorizationError);
  assert.throws(() => assertCanAccessAgency(customerDrAnand, "agency-a"), TenantAuthorizationError);
});

test("role routing and session JWT roundtrip", async () => {
  assert.equal(getDashboardPathForRole("SUPER_ADMIN"), "/superman");
  assert.equal(getDashboardPathForRole("AGENCY_ADMIN"), "/agency");
  assert.equal(getDashboardPathForRole("CUSTOMER_ADMIN"), "/dashboard");

  assert.throws(() => assertRole(null, ["SUPER_ADMIN"]), TenantAuthorizationError);
  assert.throws(() => assertRole(customerDrAnand, ["AGENCY_ADMIN"]), TenantAuthorizationError);

  const token = await signSessionToken(customerDrAnand);
  const decoded = await verifySessionToken(token);
  assert.deepEqual(decoded, customerDrAnand);

  const tampered = `${token.slice(0, -4)}xxxx`;
  assert.equal(await verifySessionToken(tampered), null);
});
