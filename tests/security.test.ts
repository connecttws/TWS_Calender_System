import assert from "node:assert/strict";
import test from "node:test";
import { buildWhiteLabeledNotificationContent, escapeHtml } from "../src/lib/notifications";
import {
  getJwtSecretBytes,
  getTokenEncryptionKeyBytes,
} from "../src/lib/secrets";
import { isValidIanaTimezone } from "../src/lib/timezone";

test("production runtime rejects missing or short JWT and encryption secrets", () => {
  const mutableEnv = process.env as Record<string, string | undefined>;
  const prevEnv = mutableEnv.NODE_ENV;
  const prevPhase = mutableEnv.NEXT_PHASE;
  const prevJwt = mutableEnv.JWT_SECRET;
  const prevKey = mutableEnv.TOKEN_ENCRYPTION_KEY;

  try {
    mutableEnv.NODE_ENV = "production";
    delete mutableEnv.NEXT_PHASE;
    mutableEnv.JWT_SECRET = "too-short";
    delete mutableEnv.TOKEN_ENCRYPTION_KEY;

    assert.throws(() => getJwtSecretBytes(), /JWT_SECRET/);
    assert.throws(() => getTokenEncryptionKeyBytes(), /TOKEN_ENCRYPTION_KEY/);

    mutableEnv.JWT_SECRET = "a-very-strong-production-secret-key-at-least-32-chars";
    assert.equal(getJwtSecretBytes().byteLength >= 32, true);
    assert.equal(getTokenEncryptionKeyBytes().byteLength, 32);
  } finally {
    mutableEnv.NODE_ENV = prevEnv;
    mutableEnv.NEXT_PHASE = prevPhase;
    if (prevJwt === undefined) delete mutableEnv.JWT_SECRET;
    else mutableEnv.JWT_SECRET = prevJwt;
    if (prevKey === undefined) delete mutableEnv.TOKEN_ENCRYPTION_KEY;
    else mutableEnv.TOKEN_ENCRYPTION_KEY = prevKey;
  }
});

test("notification email HTML escapes XSS payloads and blocks unsafe meeting URLs", () => {
  assert.equal(escapeHtml('<script>alert("x")</script>'), "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");

  const rendered = buildWhiteLabeledNotificationContent({
    bookingId: "bk-xss",
    type: "CANCELLED",
    eventTitle: "Consult <b>Now</b>",
    hostName: "Dr. Anand",
    hostEmail: "anand@clinic.com",
    visitorName: '<img src=x onerror="alert(1)">',
    visitorEmail: "visitor@example.com",
    visitorTimezone: "Asia/Kolkata",
    startUtc: new Date("2026-12-10T04:30:00.000Z"),
    endUtc: new Date("2026-12-10T05:00:00.000Z"),
    meetingUrl: "javascript:alert(1)",
    cancelReason: '<script>steal()</script>',
    branding: {
      brandName: "ABC <Clinic>",
      senderName: "ABC",
      supportEmail: "support@abc.com",
      whitelabelMode: "FULL",
      primaryColor: "red;background:url(evil)",
    },
  });

  assert.equal(rendered.html.includes("<script>"), false);
  assert.equal(rendered.html.includes("<img"), false);
  assert.equal(rendered.html.includes("javascript:"), false);
  assert.equal(rendered.html.includes("url(evil)"), false);
  assert.ok(rendered.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
});

test("isValidIanaTimezone rejects malformed zones and accepts valid zones", () => {
  assert.equal(isValidIanaTimezone("Asia/Kolkata"), true);
  assert.equal(isValidIanaTimezone("America/New_York"), true);
  assert.equal(isValidIanaTimezone("UTC"), true);
  assert.equal(isValidIanaTimezone("Invalid/Timezone"), false);
  assert.equal(isValidIanaTimezone(""), false);
});
