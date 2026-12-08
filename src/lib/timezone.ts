export function isValidIanaTimezone(timeZone: string): boolean {
  if (!timeZone || timeZone.length > 60) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}
