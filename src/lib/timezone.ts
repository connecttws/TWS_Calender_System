const TIMEZONE_ALIASES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "US/Eastern": "America/New_York",
  "US/Pacific": "America/Los_Angeles",
  "US/Central": "America/Chicago",
  "Europe/Kiev": "Europe/Kyiv",
};

export function normalizeIanaTimezone(timeZone: string | null | undefined, fallback = "Asia/Kolkata"): string {
  const trimmed = timeZone?.trim();
  if (!trimmed) return fallback;
  const normalized = TIMEZONE_ALIASES[trimmed] ?? trimmed;
  return isValidIanaTimezone(normalized) ? normalized : fallback;
}

export function isValidIanaTimezone(timeZone: string): boolean {
  if (!timeZone || timeZone.length > 60) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
