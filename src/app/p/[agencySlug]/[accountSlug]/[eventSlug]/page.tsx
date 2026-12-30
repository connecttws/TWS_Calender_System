import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { PublicLightTheme } from "@/components/PublicLightTheme";
import { BookingWidget } from "@/components/public/BookingWidget";
import { getPublicBookingPageData } from "@/lib/booking-service";
import type { IntakeQuestion } from "@/lib/customer-validators";
import { getRequestTenant } from "@/lib/request-tenant";
import { resolveTenantByAgencySlug } from "@/lib/tenant-resolver";

export default async function PathAgencyEventBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ agencySlug: string; accountSlug: string; eventSlug: string }>;
  searchParams: Promise<{
    embed?: string;
    name?: string;
    email?: string;
    phone?: string;
    tz?: string;
    lead_id?: string;
    leadId?: string;
    crm_lead_id?: string;
  }>;
}) {
  const [{ agencySlug, accountSlug, eventSlug }, sp, hostTenant] = await Promise.all([
    params,
    searchParams,
    getRequestTenant(),
  ]);

  const tenant = await resolveTenantByAgencySlug(agencySlug, hostTenant.resolvedHost);
  if (!tenant) {
    notFound();
  }

  const pageData = await getPublicBookingPageData({
    tenant,
    accountSlug,
    eventSlug,
    requestedTimezone: sp.tz,
  });
  if (!pageData) {
    notFound();
  }

  const { bundle, slotsByDate, initialTimezone, defaultDateStr } = pageData;
  const isEmbedded = sp.embed === "inline";
  const intakeQuestions = Array.isArray(bundle.eventType.intakeQuestionsJson)
    ? (bundle.eventType.intakeQuestionsJson as IntakeQuestion[])
    : [];

  const themeVars = {
    "--brand-primary": tenant.branding.primaryColor,
    "--brand-accent": tenant.branding.accentColor,
    colorScheme: "light",
  } as CSSProperties;

  return (
    <div
      className={
        isEmbedded
          ? "min-h-screen bg-white text-slate-900 p-1 sm:p-2"
          : "min-h-screen bg-slate-50 text-slate-900 py-10 px-4 relative"
      }
      style={themeVars}
    >
      <PublicLightTheme />
      <BookingWidget
        brandName={tenant.branding.brandName}
        logoUrl={tenant.branding.logoUrl}
        whitelabelMode={tenant.whitelabelMode}
        showPoweredBy={true}
        isEmbedded={isEmbedded}
        agencySlug={agencySlug}
        accountSlug={bundle.account.slug}
        accountName={bundle.account.name}
        accountBio={bundle.account.bio}
        eventSlug={bundle.eventType.slug}
        eventTitle={bundle.eventType.title}
        eventDescription={bundle.eventType.description}
        durationMinutes={bundle.eventType.durationMinutes}
        locationType={bundle.eventType.locationType}
        locationValue={bundle.eventType.locationValue}
        intakeQuestions={intakeQuestions}
        initialVisitorName={sp.name ?? ""}
        initialVisitorEmail={sp.email ?? ""}
        initialVisitorPhone={sp.phone ?? ""}
        initialExternalLeadId={sp.lead_id ?? sp.leadId ?? sp.crm_lead_id ?? ""}
        initialTimezone={initialTimezone}
        initialDateStr={defaultDateStr}
        initialSlotsByDate={slotsByDate}
      />
    </div>
  );
}
