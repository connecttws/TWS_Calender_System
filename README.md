# TWS Calendar System ...

Multi-tenant scheduling, availability, and booking platform built with Next.js, TypeScript, Prisma, PostgreSQL, and Redis.

## Key Features

- **Multi-Tenant & White-Label Support**: Role-based access across Super Admin (`/superman`), Agency (`/agency`), and Customer (`/dashboard`) portals, with `FULL` and `POWERED_BY_TWS` white-label modes and scoped plans (`PLATFORM_AGENCY`, `PLATFORM_DIRECT`, `AGENCY_CUSTOMER`).
- **Scheduling & Availability Engine**: Configurable `EventType` meetings (`GOOGLE_MEET`, `PHONE`, `IN_PERSON`, `CUSTOM`), recurring `AvailabilitySchedule` rules, date-specific `AvailabilityOverride` entries, and timezone-aware slot generation.
- **Public Booking & Self-Service**: Public booking pages (`/[accountSlug]` and `/[accountSlug]/[eventSlug]`) plus token-based attendee management (`/manage/[token]`) for `CONFIRMED`, `CANCELLED`, `RESCHEDULED`, and `COMPLETED` bookings.
- **Calendar Sync & Notifications**: `CalendarConnection` support (`GOOGLE`, `OUTLOOK`), `NotificationJob` processing (`EMAIL`, `WHATSAPP`) via a background worker (`workers/notification-worker.ts`), and scheduled cron routes (`/api/cron/notifications`, `/api/cron/renew-watches`).
- **Billing & Platform Integrations**: `BillingInvoice` tracking, `AuditLog` trails, and `PlatformIntegration` configuration (`GOOGLE_CALENDAR`, `EMAIL_SMTP_RESEND`, `TWS_WHATSAPP_CONNECT`, `BILLING_GATEWAY`).

## Tech Stack

- **Framework**: Next.js 16 (App Router), React 19, TypeScript 5
- **Styling**: Tailwind CSS v4
- **Database & ORM**: PostgreSQL (`pg`), Prisma 7 (`@prisma/adapter-pg`)
- **Cache & Rate Limiting**: Redis (`ioredis` / Upstash REST)
- **Auth & Validation**: `jose` (JWT sessions), `bcryptjs`, `zod`

## Environment Variables

Copy `.env.example` to `.env` and configure the values for your environment:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/tws_calendar?schema=public"

# Optional Upstash Redis REST or standard REDIS_URL
UPSTASH_REDIS_REST_URL=""
UPSTASH_REDIS_REST_TOKEN=""
REDIS_URL=""

# Auth & Token Signing
JWT_SECRET="dev-super-secret-change-in-production-min-32-chars"
SESSION_COOKIE_NAME="tws_cal_session"

# Primary Platform Domains
NEXT_PUBLIC_APP_DOMAIN="localhost:3005"
PLATFORM_ROOT_DOMAIN="twscalendar.com"
```

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Generate Prisma client and set up the database**:
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

3. **Start the development server** (runs on `http://localhost:3005`):
   ```bash
   npm run dev
   ```

4. **Run the notification worker** (optional, in a separate terminal):
   ```bash
   npm run worker:notifications
   ```

## Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server on port `3005` |
| `npm run build` | Build production application |
| `npm run start` | Start production server on port `3005` |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run test suites via `tsx --test` |
| `npm run worker:notifications` | Run the notification background worker |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Run Prisma migrations (`prisma migrate dev`) |
| `npm run db:push` | Push Prisma schema to database |
| `npm run db:seed` | Seed initial database records |
