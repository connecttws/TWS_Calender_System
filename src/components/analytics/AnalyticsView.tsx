import type { BookingMetricsSummary } from "@/lib/analytics";

interface BreakdownItem {
  label: string;
  sublabel: string;
  count: number;
}

export function AnalyticsView({
  metrics,
  breakdown,
  breakdownTitle,
  channelSplit,
}: {
  metrics: BookingMetricsSummary;
  breakdown: BreakdownItem[];
  breakdownTitle: string;
  channelSplit?: { agencyBookings: number; directBookings: number };
}) {
  const maxDayCount = Math.max(1, ...metrics.dailyTrend.map((d) => d.count));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Total Bookings</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{metrics.total}</p>
          <p className="mt-1 text-xs text-slate-500">
            Confirmed {metrics.confirmed} · Rescheduled {metrics.rescheduled}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{metrics.completed}</p>
          <p className="mt-1 text-xs text-slate-500">Fulfilled appointments</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">Cancellation Rate</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {metrics.cancellationRatePercent}%
          </p>
          <p className="mt-1 text-xs text-slate-500">{metrics.cancelled} cancelled</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 tws-card-interactive">
          <p className="text-xs font-medium text-slate-500">
            {channelSplit ? "Distribution Split" : "Peak Booking Hour"}
          </p>
          {channelSplit ? (
            <>
              <p className="mt-2 text-lg font-bold text-slate-900">
                {channelSplit.agencyBookings} B2B2B · {channelSplit.directBookings} B2B
              </p>
              <p className="mt-1 text-xs text-slate-500">Agency vs. Direct bookings</p>
            </>
          ) : (
            <>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.peakHours[0]?.hourLabel ?? "—"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {metrics.peakHours[0] ? `${metrics.peakHours[0].count} bookings` : "No data yet"}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">14-Day Booking Volume</h2>
            <p className="text-xs text-slate-500">Scheduled appointments by day</p>
          </div>
          <div className="h-44 flex items-end gap-2 pt-4">
            {metrics.dailyTrend.map((day) => {
              const pct = Math.round((day.count / maxDayCount) * 100);
              return (
                <div key={day.date} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-medium text-slate-500">{day.count}</span>
                  <div className="w-full h-28 bg-slate-100 rounded-md flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-md transition-all"
                      style={{
                        height: `${Math.max(pct, day.count > 0 ? 10 : 0)}%`,
                        backgroundColor: "var(--brand-primary)",
                      }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">
                    {day.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">{breakdownTitle}</h2>
          {breakdown.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No activity recorded yet.</p>
          ) : (
            <ul className="space-y-2.5">
              {breakdown.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{item.label}</p>
                    <p className="text-slate-400">{item.sublabel}</p>
                  </div>
                  <span className="font-bold text-slate-800">{item.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
