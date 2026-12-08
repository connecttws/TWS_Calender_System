import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { Pool } from "pg";

try {
  process.loadEnvFile?.(".env");
} catch {
  // Ignore if .env is missing
}

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/tws_calendar?schema=public";

function extractSchema(url: string): string {
  try {
    return new URL(url).searchParams.get("schema") || "public";
  } catch {
    return "public";
  }
}

const schema = extractSchema(connectionString);
const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });

async function main() {
  const passwordHash = await bcrypt.hash("ChangeMe123!", 12);

  // 1. Platform Plans
  const agencyProPlan = await prisma.plan.upsert({
    where: {
      scope_slug_agencyId: {
        scope: "PLATFORM_AGENCY",
        slug: "agency-pro",
        agencyId: "00000000-0000-0000-0000-000000000000",
      },
    },
    update: {},
    create: {
      name: "Agency Pro",
      slug: "agency-pro",
      scope: "PLATFORM_AGENCY",
      priceMonthlyCents: 990000,
      currency: "INR",
      limitsJson: { maxCustomers: 50, maxEventsPerCustomer: 20 },
      allowsFullWhitelabel: true,
    },
  }).catch(async () => {
    const existing = await prisma.plan.findFirst({
      where: { scope: "PLATFORM_AGENCY", slug: "agency-pro", agencyId: null },
    });
    if (existing) return existing;
    return prisma.plan.create({
      data: {
        name: "Agency Pro",
        slug: "agency-pro",
        scope: "PLATFORM_AGENCY",
        priceMonthlyCents: 990000,
        currency: "INR",
        limitsJson: { maxCustomers: 50, maxEventsPerCustomer: 20 },
        allowsFullWhitelabel: true,
      },
    });
  });

  const directPlan = await (async () => {
    const existing = await prisma.plan.findFirst({
      where: { scope: "PLATFORM_DIRECT", slug: "direct-growth", agencyId: null },
    });
    if (existing) return existing;
    return prisma.plan.create({
      data: {
        name: "Direct Growth",
        slug: "direct-growth",
        scope: "PLATFORM_DIRECT",
        priceMonthlyCents: 149900,
        currency: "INR",
        limitsJson: { maxEvents: 10 },
        allowsFullWhitelabel: false,
      },
    });
  })();

  // 2. SuperMan Admin (TWS)
  await prisma.user.upsert({
    where: { email: "superman@twscalendar.com" },
    update: {},
    create: {
      email: "superman@twscalendar.com",
      name: "TWS SuperMan Admin",
      passwordHash,
      role: "SUPER_ADMIN",
    },
  });

  // 3. White-Label Agency: ABC Marketing Agency
  const abcAgency = await prisma.agency.upsert({
    where: { slug: "abc" },
    update: {},
    create: {
      name: "ABC Marketing Agency",
      slug: "abc",
      status: "ACTIVE",
      whitelabelMode: "FULL",
      customDomain: "cal.abcmarketing.local",
      domainVerified: true,
      planId: agencyProPlan.id,
      brandingJson: {
        brandName: "ABC Booking Cloud",
        primaryColor: "#7C3AED",
        accentColor: "#1E1B4B",
        supportEmail: "support@abcmarketing.com",
        emailSenderName: "ABC Booking Cloud",
      },
      commercialRulesJson: {
        minCustomerMonthlyPriceCents: 49900,
        maxDiscountPercent: 25,
        maxCustomers: 50,
      },
    },
  });

  await prisma.user.upsert({
    where: { email: "agency@abcmarketing.com" },
    update: {},
    create: {
      email: "agency@abcmarketing.com",
      name: "ABC Agency Admin",
      passwordHash,
      role: "AGENCY_ADMIN",
      agencyId: abcAgency.id,
    },
  });

  // 4. Agency Customers: Dr. Anand & Fitness Coach Rahul
  const drAnandAccount = await prisma.account.upsert({
    where: { agencyId_slug: { agencyId: abcAgency.id, slug: "dr-anand" } },
    update: {},
    create: {
      agencyId: abcAgency.id,
      name: "Dr. Anand Clinic",
      slug: "dr-anand",
      ownerEmail: "anand@clinic.com",
      timezone: "Asia/Kolkata",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "anand@clinic.com" },
    update: {},
    create: {
      email: "anand@clinic.com",
      name: "Dr. Anand",
      passwordHash,
      role: "CUSTOMER_ADMIN",
      agencyId: abcAgency.id,
      accountId: drAnandAccount.id,
    },
  });

  const rahulAccount = await prisma.account.upsert({
    where: { agencyId_slug: { agencyId: abcAgency.id, slug: "coach-rahul" } },
    update: {},
    create: {
      agencyId: abcAgency.id,
      name: "Fitness Coach Rahul",
      slug: "coach-rahul",
      ownerEmail: "rahul@fitness.com",
      timezone: "Asia/Kolkata",
      status: "ACTIVE",
    },
  });

  await prisma.user.upsert({
    where: { email: "rahul@fitness.com" },
    update: {},
    create: {
      email: "rahul@fitness.com",
      name: "Fitness Coach Rahul",
      passwordHash,
      role: "CUSTOMER_ADMIN",
      agencyId: abcAgency.id,
      accountId: rahulAccount.id,
    },
  });

  // 5. Direct TWS Customer: Consultant Vimal (agencyId = null)
  const existingVimal = await prisma.account.findFirst({
    where: { agencyId: null, slug: "vimal" },
  });

  const vimalAccount =
    existingVimal ??
    (await prisma.account.create({
      data: {
        agencyId: null,
        name: "Consultant Vimal",
        slug: "vimal",
        ownerEmail: "vimal@consulting.com",
        timezone: "Asia/Kolkata",
        status: "ACTIVE",
        planId: directPlan.id,
      },
    }));

  await prisma.user.upsert({
    where: { email: "vimal@consulting.com" },
    update: {},
    create: {
      email: "vimal@consulting.com",
      name: "Consultant Vimal",
      passwordHash,
      role: "CUSTOMER_ADMIN",
      agencyId: null,
      accountId: vimalAccount.id,
    },
  });

  // 6. Seed default availability schedules, event types & sample booking for Dr. Anand and Vimal
  const defaultWeeklyRules = {
    mon: [{ start: "09:00", end: "17:00" }],
    tue: [{ start: "09:00", end: "17:00" }],
    wed: [{ start: "09:00", end: "17:00" }],
    thu: [{ start: "09:00", end: "17:00" }],
    fri: [{ start: "09:00", end: "17:00" }],
    sat: [],
    sun: [],
  };

  for (const acc of [
    { account: drAnandAccount, eventTitle: "Patient Consultation", eventSlug: "consultation", duration: 30 },
    { account: vimalAccount, eventTitle: "Strategy Discovery Call", eventSlug: "discovery-call", duration: 30 },
  ]) {
    let schedule = await prisma.availabilitySchedule.findFirst({
      where: { accountId: acc.account.id, isDefault: true },
    });
    if (!schedule) {
      schedule = await prisma.availabilitySchedule.create({
        data: {
          accountId: acc.account.id,
          name: "Working Hours",
          timezone: acc.account.timezone,
          weeklyRulesJson: defaultWeeklyRules,
          isDefault: true,
        },
      });
    }

    const eventType = await prisma.eventType.upsert({
      where: { accountId_slug: { accountId: acc.account.id, slug: acc.eventSlug } },
      update: {},
      create: {
        accountId: acc.account.id,
        scheduleId: schedule.id,
        title: acc.eventTitle,
        slug: acc.eventSlug,
        description: `Book a ${acc.duration}-minute ${acc.eventTitle.toLowerCase()} session.`,
        durationMinutes: acc.duration,
        bufferBeforeMin: 5,
        bufferAfterMin: 10,
        minNoticeMin: 120,
        maxAdvanceDays: 30,
        locationType: "GOOGLE_MEET",
        intakeQuestionsJson: [
          { id: "q-notes", label: "What would you like to discuss?", type: "textarea", required: false },
        ],
        isActive: true,
      },
    });

    const existingBooking = await prisma.booking.findFirst({
      where: { accountId: acc.account.id },
    });
    if (!existingBooking) {
      const start = new Date(Date.now() + 1000 * 60 * 60 * 24);
      start.setMinutes(0, 0, 0);
      const end = new Date(start.getTime() + acc.duration * 60 * 1000);
      await prisma.booking.create({
        data: {
          accountId: acc.account.id,
          agencyId: acc.account.agencyId,
          eventTypeId: eventType.id,
          visitorName: "Aarav Patel",
          visitorEmail: "aarav.patel@example.com",
          visitorPhone: "+91 98765 43210",
          visitorTimezone: "Asia/Kolkata",
          intakeAnswersJson: { "q-notes": "Looking forward to our session." },
          startUtc: start,
          endUtc: end,
          status: "CONFIRMED",
          manageTokenHash: `seed-token-${acc.account.slug}`,
        },
      });
    }
  }

  console.log("Seeded TWS Calendar accounts & sample schedules successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
