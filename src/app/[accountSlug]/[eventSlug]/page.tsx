import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BookingWidget } from "@/components/public/BookingWidget";
import { findPublicAccountAndEvent } from "@/lib/booking-service";
import type { IntakeQuestion } from "@/lib/customer-validators";
import { getRequestTenant } from "@/lib/request-tenant";

export default async function PublicEventBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ accountSlug: string; eventSlug: string }>;
  searchParams: Promise<{ embed?: string; name?: string; email?: string; phone?: string }>;
}) {
  const [{ accountSlug, eventSlug }, sp, tenant] = await Promise.all([
    params,
    searchParams,
    getRequestTenant(),
  ]);

  const resolved = await findPublicAccountAndEvent(tenant, accountSlug, eventSlug);
  if (!resolved) {
    notFound();
  }

  const isEmbedded = sp.embed === "inline";
  const showPoweredBy =
    tenant.scopeType === "PLATFORM" || tenant.whitelabelMode === "POWERED_BY_TWS";

  const intakeQuestions = Array.isArray(resolved.eventType.intakeQuestionsJson)
    ? (resolved.eventType.intakeQuestionsJson as IntakeQuestion[])
    : [];

  return (
    <div
      className={
        isEmbedded
          ? "min-h-screen bg-white dark:bg-slate-950 p-1 sm:p-2"
          : "min-h-screen bg-slate-50 py-10 px-4 relative"
      }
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
