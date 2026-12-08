import type { Prisma } from "@prisma/client";

export const DEFAULT_WEEKLY_RULES = {
  mon: [{ start: "09:00", end: "17:00" }],
  tue: [{ start: "09:00", end: "17:00" }],
  wed: [{ start: "09:00", end: "17:00" }],
  thu: [{ start: "09:00", end: "17:00" }],
  fri: [{ start: "09:00", end: "17:00" }],
  sat: [],
  sun: [],
};

export async function createDefaultScheduleForAccount(
  tx: Prisma.TransactionClient,
  accountId: string,
  timezone: string
) {
  return tx.availabilitySchedule.create({
    data: {
      accountId,
      name: "Working Hours",
      timezone,
      weeklyRulesJson: DEFAULT_WEEKLY_RULES as Prisma.InputJsonValue,
      isDefault: true,
    },
  });
}
