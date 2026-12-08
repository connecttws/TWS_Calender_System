import assert from "node:assert/strict";
import test from "node:test";
import {
  bookingActionSchema,
  buildEmbedSnippets,
  createEventTypeSchema,
  formatBookingsCsv,
  hasOverlappingWindows,
  weeklyRulesSchema,
} from "../src/lib/customer-validators";

test("weekly availability rules detect overlaps and invalid time ranges", () => {
  assert.equal(
    hasOverlappingWindows([
      { start: "09:00", end: "12:00" },
      { start: "13:00", end: "17:00" },
    ]),
    false
  );
  assert.equal(
    hasOverlappingWindows([
      { start: "09:00", end: "13:00" },
      { start: "12:30", end: "16:00" },
    ]),
    true
  );

  const valid = weeklyRulesSchema.safeParse({
    mon: [
      { start: "09:00", end: "12:00" },
      { start: "14:00", end: "18:00" },
    ],
    tue: [{ start: "09:00", end: "17:00" }],
    wed: [],
    thu: [],
    fri: [],
    sat: [],
    sun: [],
  });
  assert.equal(valid.success, true);

  const overlapping = weeklyRulesSchema.safeParse({
    mon: [
      { start: "09:00", end: "14:00" },
      { start: "13:00", end: "17:00" },
    ],
  });
  assert.equal(overlapping.success, false);
});

test("event type and booking action schemas enforce required constraints", () => {
  const validEvent = createEventTypeSchema.safeParse({
    title: "Patient Consultation",
    slug: "consultation",
    durationMinutes: 30,
    bufferBeforeMin: 5,
    bufferAfterMin: 10,
    locationType: "GOOGLE_MEET",
    intakeQuestionsJson: [{ id: "q1", label: "Symptoms", type: "textarea", required: true }],
  });
  assert.equal(validEvent.success, true);

  const badReschedule = bookingActionSchema.safeParse({ action: "RESCHEDULE" });
  assert.equal(badReschedule.success, false);

  const goodReschedule = bookingActionSchema.safeParse({
    action: "RESCHEDULE",
    newStartUtc: "2026-12-10T10:00:00.000Z",
  });
  assert.equal(goodReschedule.success, true);
});

test("embed snippets and CSV export formatting", () => {
  const snippets = buildEmbedSnippets("https://cal.abcmarketing.com/", "dr-anand", "consultation");
  assert.equal(snippets.bookingUrl, "https://cal.abcmarketing.com/dr-anand/consultation");
  assert.ok(snippets.inlineIframe.includes("https://cal.abcmarketing.com/dr-anand/consultation?embed=inline"));
  assert.ok(snippets.floatingWidget.includes("https://cal.abcmarketing.com/dr-anand/consultation"));

  const csv = formatBookingsCsv([
    {
      id: "b-1",
      eventTitle: "Consultation, 30m",
      visitorName: "=SUM(A1:A2)",
      visitorEmail: "patient@example.com",
      visitorPhone: "+919999999999",
      visitorTimezone: "Asia/Kolkata",
      startUtc: "2026-12-10T10:00:00.000Z",
      endUtc: "2026-12-10T10:30:00.000Z",
      status: "CONFIRMED",
      cancelReason: null,
    },
  ]);

  assert.ok(csv.includes('"Consultation, 30m"'));
  assert.ok(csv.includes("'=SUM(A1:A2)"));
});
