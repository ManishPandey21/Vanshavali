/** Old names some browsers still report for the zones we list. */
const RENAMED: Record<string, string> = { "Asia/Calcutta": "Asia/Kolkata", "Asia/Katmandu": "Asia/Kathmandu" };

/** The time zone this device is set to, or undefined when the browser does not say. */
export function deviceTimezone(): string | undefined {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz ? (RENAMED[tz] ?? tz) : undefined;
  } catch {
    return undefined;
  }
}
