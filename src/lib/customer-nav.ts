import type { NavItem } from "@/components/DashboardShell";

export const CUSTOMER_NAV_ITEMS: NavItem[] = [
  { label: "Overview", href: "/dashboard" },
  { label: "Event Types", href: "/dashboard/event-types" },
  { label: "Availability", href: "/dashboard/availability" },
  { label: "Bookings", href: "/dashboard/bookings" },
  { label: "Analytics", href: "/dashboard/analytics" },
  { label: "Booking Pages & Embed", href: "/dashboard/booking-pages" },
  { label: "Notifications & Sync", href: "/dashboard/notifications" },
  { label: "Billing", href: "/dashboard/billing" },
];
