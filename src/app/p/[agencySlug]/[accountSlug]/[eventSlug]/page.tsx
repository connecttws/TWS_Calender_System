import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BookingWidget } from "@/components/public/BookingWidget";
import { findPublicAccountAndEvent } from "@/lib/booking-service";
import type { IntakeQuestion } from "@/lib/customer-validators";
import { getRequestTenant } from "@/lib/request-tenant";
import { resolveTenantByAgencySlug } from "@/lib/tenant-resolver";

export default async function PathAgencyEventBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ agencySlug: string; accountSlug: string; eventSlug: string }>;
  searchParams: Promise<{ embed?: string; name?: string; email?: string; phone?: string }>;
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

  const resolved = await findPublicAccountAndEvent(tenant, accountSlug, eventSlug);
  if (!resolved) {
    notFound();
  }

  const isEmbedded = sp.embed === "inline";
  const showPoweredBy = tenant.whitelabelMode === "POWERED_BY_TWS";
  const intakeQuestions = Array.isArray(resolved.eventType.intakeQuestionsJson)
    ? (resolved.eventType.intakeQuestionsJson as IntakeQuestion[])
    : [];

  const themeVars = {
    "--brand-primary": tenant.branding.primaryColor,
    "--brand-accent": tenant.branding.accentColor,
  } as CSSProperties;

  return (
    <div
      className={
        isEmbedded
          ? "min-h-screen bg-white dark:bg-slate-950 p-1 sm:p-2"
          : "min-h-screen bg-slate-50 py-10 px-4 relative"
      }
      style={themeVars}
    >
      {!isEmbedded ? (
        <div className="fixed top-4 right-4 z-20">
          <ThemeToggle />
        </div>
      ) : null}
      <BookingWidget
        brandName={tenant.branding.brandName}
        showPoweredBy={showPoweredBy}
        isEmbedded={isEmbedded}
        agencySlug={agencySlug}
        accountSlug={resolved.account.slug}
        accountName={resolved.account.name}
        accountBio={resolved.account.bio}
        eventSlug={resolved.eventType.slug}
        eventTitle={resolved.eventType.title}
        eventDescription={resolved.eventType.description}
        durationMinutes={resolved.eventType.durationMinutes}
        locationType={resolved.eventType.locationType}
        locationValue={resolved.eventType.locationValue}
        intakeQuestions={intakeQuestions}
        initialVisitorName={sp.name ?? ""}
        initialVisitorEmail={sp.email ?? ""}
        initialVisitorPhone={sp.phone ?? ""}
      />
    </div>
  );
}
