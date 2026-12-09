import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptSecret,
  encryptSecret,
  generateManageToken,
  hashManageToken,
} from "../src/lib/crypto";
import type { WeeklyRules } from "../src/lib/customer-validators";
import { computeAvailableSlots, zonedWallTimeToUtc } from "../src/lib/slot-engine";
import { getAccountSlotCacheVersion, invalidateAccountSlotCache } from "../src/lib/booking-service";
import { normalizeIanaTimezone } from "../src/lib/timezone";

const BASE_WEEKLY: WeeklyRules = {
  mon: [{ start: "09:00", end: "12:00" }],
  tue: [{ start: "09:00", end: "12:00" }],
  wed: [{ start: "09:00", end: "12:00" }],
  thu: [{ start: "09:00", end: "12:00" }],
  fri: [{ start: "09:00", end: "12:00" }],
  sat: [],
  sun: [],
};

test("zonedWallTimeToUtc converts IST and DST New York times accurately", () => {
  const ist = zonedWallTimeToUtc("2026-12-07", "09:00", "Asia/Kolkata");
  assert.equal(ist.toISOString(), "2026-12-07T03:30:00.000Z");

  // Winter EST (-05:00) vs Summer EDT (-04:00)
  const est = zonedWallTimeToUtc("2026-12-07", "09:00", "America/New_York");
  assert.equal(est.toISOString(), "2026-12-07T14:00:00.000Z");

  const edt = zonedWallTimeToUtc("2026-07-07", "09:00", "America/New_York");
  assert.equal(edt.toISOString(), "2026-07-07T13:00:00.000Z");
});

test("computeAvailableSlots respects buffers, external busy, overrides, and daily limits", () => {
  // Monday 2026-12-07 09:00-12:00 IST -> 30m slots every 30m: 09:00, 09:30, 10:00, 10:30, 11:00, 11:30
  const now = new Date("2026-12-06T00:00:00.000Z");

  const baseSlots = computeAvailableSlots({
    targetDateVisitor: "2026-12-07",
    visitorTimezone: "Asia/Kolkata",
    hostTimezone: "Asia/Kolkata",
    weeklyRules: BASE_WEEKLY,
    overrides: [],
    durationMinutes: 30,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    dailyLimit: null,
    existingBookings: [],
    externalBusy: [],
    now,
  });
  assert.equal(baseSlots.length, 6);

  // Add an internal booking at 10:00-10:30 IST with 15m buffer before & after
  // Should block 09:30 (ends 10:00 + 15m > 10:00), 10:00, and 10:30 (starts 10:30 < 10:30 + 15m)
  const bookedStart = zonedWallTimeToUtc("2026-12-07", "10:00", "Asia/Kolkata");
  const bookedEnd = zonedWallTimeToUtc("2026-12-07", "10:30", "Asia/Kolkata");
  const gcalBusyStart = zonedWallTimeToUtc("2026-12-07", "11:30", "Asia/Kolkata");
  const gcalBusyEnd = zonedWallTimeToUtc("2026-12-07", "12:00", "Asia/Kolkata");

  const filteredSlots = computeAvailableSlots({
    targetDateVisitor: "2026-12-07",
    visitorTimezone: "Asia/Kolkata",
    hostTimezone: "Asia/Kolkata",
    weeklyRules: BASE_WEEKLY,
    overrides: [],
    durationMinutes: 30,
    bufferBeforeMin: 15,
    bufferAfterMin: 15,
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    dailyLimit: null,
    existingBookings: [{ startUtc: bookedStart, endUtc: bookedEnd }],
    externalBusy: [{ startUtc: gcalBusyStart, endUtc: gcalBusyEnd }],
    now,
  });

  // Remaining slots: 09:00 and 11:00
  assert.equal(filteredSlots.length, 2);

  // Holiday override blocks the entire day
  const holidaySlots = computeAvailableSlots({
    targetDateVisitor: "2026-12-07",
    visitorTimezone: "Asia/Kolkata",
    hostTimezone: "Asia/Kolkata",
    weeklyRules: BASE_WEEKLY,
    overrides: [{ dateStr: "2026-12-07", isUnavailable: true, customWindows: [] }],
    durationMinutes: 30,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    dailyLimit: null,
    existingBookings: [],
    externalBusy: [],
    now,
  });
  assert.equal(holidaySlots.length, 0);

  // Daily limit = 1 with 1 existing booking returns 0 slots
  const cappedSlots = computeAvailableSlots({
    targetDateVisitor: "2026-12-07",
    visitorTimezone: "Asia/Kolkata",
    hostTimezone: "Asia/Kolkata",
    weeklyRules: BASE_WEEKLY,
    overrides: [],
    durationMinutes: 30,
    bufferBeforeMin: 0,
    bufferAfterMin: 0,
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    dailyLimit: 1,
    existingBookings: [{ startUtc: bookedStart, endUtc: bookedEnd }],
    externalBusy: [],
    now,
  });
  assert.equal(cappedSlots.length, 0);
});

test("AES-256-GCM secret encryption and manage token hashing", () => {
  const secret = "ya29.a0AfH6SMC-sample-refresh-token";
  const encrypted = encryptSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptSecret(encrypted), secret);

  assert.throws(() => decryptSecret(`${encrypted}tamper`));

  const { rawToken, tokenHash } = generateManageToken();
  assert.equal(hashManageToken(rawToken), tokenHash);
});

test("normalizeIanaTimezone and slot cache version invalidation work cleanly", async () => {
  assert.equal(normalizeIanaTimezone("Asia/Calcutta"), "Asia/Kolkata");
  assert.equal(normalizeIanaTimezone("America/New_York"), "America/New_York");
  assert.equal(normalizeIanaTimezone("Invalid/Zone", "Asia/Kolkata"), "Asia/Kolkata");

  const accountId = `test-acc-${Date.now()}`;
  const initialVer = await getAccountSlotCacheVersion(accountId);
  assert.equal(initialVer, "0");

  await invalidateAccountSlotCache(accountId);
  const nextVer = await getAccountSlotCacheVersion(accountId);
  assert.notEqual(nextVer, "0");
});
