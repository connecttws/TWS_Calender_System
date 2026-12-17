import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { computeBookingMetrics } from "../src/lib/analytics";
import { verifyBillingWebhookSignature } from "../src/lib/billing";
import { buildWhiteLabeledNotificationContent, generateIcsContent } from "../src/lib/notifications";
import { checkRateLimit, clearInMemoryRateLimitsForTest } from "../src/lib/rate-limit";
import { hasRedisConfigured, isRedisEnabled, prefixRedisKey } from "../src/lib/redis";

test("white-labeled notification templates and .ics generation respect FULL vs POWERED_BY_TWS", () => {
  const baseInput = {
    bookingId: "bk-123",
    type: "CONFIRMATION" as const,
    eventTitle: "Patient Consultation",
    hostName: "Dr. Anand",
    hostEmail: "anand@clinic.com",
    visitorName: "Aarav Patel",
    visitorEmail: "aarav@example.com",
    visitorTimezone: "Asia/Kolkata",
    startUtc: new Date("2026-12-10T04:30:00.000Z"),
    endUtc: new Date("2026-12-10T05:00:00.000Z"),
    meetingUrl: "https://meet.google.com/abc-defg-hij",
    cancelReason: null,
  };

  const fullWhiteLabel = buildWhiteLabeledNotificationContent({
    ...baseInput,
    branding: {
      brandName: "ABC Booking Cloud",
      senderName: "ABC Booking Cloud",
      supportEmail: "support@abcmarketing.com",
      whitelabelMode: "FULL",
      primaryColor: "#7C3AED",
    },
  });

  assert.equal(fullWhiteLabel.html.includes("TWS Calendar"), false);
  assert.equal(fullWhiteLabel.ics.includes("TWS Calendar"), false);
  assert.ok(fullWhiteLabel.ics.includes("METHOD:REQUEST"));
  assert.ok(fullWhiteLabel.ics.includes("DTSTART:20261210T043000Z"));
  assert.ok(fullWhiteLabel.whatsappText.includes("ABC Booking Cloud"));

  const poweredBy = buildWhiteLabeledNotificationContent({
    ...baseInput,
    branding: {
      brandName: "XYZ Agency",
      senderName: "XYZ Agency",
      supportEmail: "help@xyz.com",
      whitelabelMode: "POWERED_BY_TWS",
      primaryColor: "#2563EB",
    },
  });
  assert.ok(poweredBy.html.includes("Powered by TWS Calendar"));

  const cancelIcs = generateIcsContent({
    ...baseInput,
    type: "CANCELLED",
    branding: {
      brandName: "ABC Booking Cloud",
      senderName: "ABC Booking Cloud",
      supportEmail: "support@abcmarketing.com",
      whitelabelMode: "FULL",
      primaryColor: "#7C3AED",
    },
  });
  assert.ok(cancelIcs.includes("METHOD:CANCEL"));
  assert.ok(cancelIcs.includes("STATUS:CANCELLED"));
});

test("billing webhook HMAC-SHA256 verification accepts valid signature and rejects tamper", () => {
  const secret = "whsec_test_secret_123";
  const body = JSON.stringify({ event: "invoice.paid", targetType: "AGENCY", targetId: "123" });
  const sig = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");

  assert.equal(verifyBillingWebhookSignature(body, sig, secret), true);
  assert.equal(verifyBillingWebhookSignature(body, "bad-signature", secret), false);
  assert.equal(verifyBillingWebhookSignature(`${body} `, sig, secret), false);
});

test("rate limiter enforces threshold within window", async () => {
  clearInMemoryRateLimitsForTest();
  const key = "rl:test:127.0.0.1";

  const r1 = await checkRateLimit(key, 2, 60);
  const r2 = await checkRateLimit(key, 2, 60);
  const r3 = await checkRateLimit(key, 2, 60);

  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 1);
});

test("redis key prefixing isolates calendar keys on shared Upstash", () => {
  assert.equal(prefixRedisKey("tenant:host:abc"), "tws_cal:tenant:host:abc");
  assert.equal(prefixRedisKey("tws_cal:already"), "tws_cal:already");

  const mutableEnv = process.env as Record<string, string | undefined>;
  const prevPrefix = mutableEnv.REDIS_KEY_PREFIX;
  const prevEnabled = mutableEnv.REDIS_ENABLED;
  const prevRedisUrl = mutableEnv.REDIS_URL;
  try {
    mutableEnv.REDIS_KEY_PREFIX = "tws_cal:dev";
    assert.equal(prefixRedisKey("tenant:host:abc"), "tws_cal:dev:tenant:host:abc");
    mutableEnv.REDIS_URL = "redis://localhost:6379";
    mutableEnv.REDIS_ENABLED = "false";
    assert.equal(isRedisEnabled(), false);
    assert.equal(hasRedisConfigured(), null);
  } finally {
    if (prevPrefix === undefined) delete mutableEnv.REDIS_KEY_PREFIX;
    else mutableEnv.REDIS_KEY_PREFIX = prevPrefix;
    if (prevEnabled === undefined) delete mutableEnv.REDIS_ENABLED;
    else mutableEnv.REDIS_ENABLED = prevEnabled;
    if (prevRedisUrl === undefined) delete mutableEnv.REDIS_URL;
    else mutableEnv.REDIS_URL = prevRedisUrl;
  }
});

test("analytics aggregator computes status breakdown, cancellation rate, and peak hours", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");
  const summary = computeBookingMetrics(
    [
      { startUtc: new Date("2026-12-10T04:30:00.000Z"), status: "CONFIRMED" }, // 10:00 IST
      { startUtc: new Date("2026-12-10T04:45:00.000Z"), status: "COMPLETED" }, // 10:15 IST
      { startUtc: new Date("2026-12-09T09:30:00.000Z"), status: "CANCELLED" }, // 15:00 IST
      { startUtc: new Date("2026-12-08T04:30:00.000Z"), status: "RESCHEDULED" }, // 10:00 IST
    ],
    "Asia/Kolkata",
    now
  );

  assert.equal(summary.total, 4);
  assert.equal(summary.confirmed, 1);
  assert.equal(summary.completed, 1);
  assert.equal(summary.cancelled, 1);
  assert.equal(summary.rescheduled, 1);
  assert.equal(summary.cancellationRatePercent, 25);
  assert.equal(summary.dailyTrend.length, 14);
  assert.equal(summary.peakHours[0]?.hourLabel, "10:00");
  assert.equal(summary.peakHours[0]?.count, 3);
});
