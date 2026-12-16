export function modifiedTime(timestamp: number | undefined, timeZone: string, locale: string) {
  if (!timestamp || !Number.isFinite(timestamp)) return ["—"];
  try {
    const date = new Intl.DateTimeFormat(locale, { timeZone, year: "numeric", month: "long", day: "numeric" }).format(timestamp);
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone, hour: "2-digit", minute: "2-digit", timeZoneName: "shortOffset", hourCycle: "h23",
    }).formatToParts(timestamp);
    const value = (key: string) => parts.find(part => part.type === key)?.value;
    return [date, value("timeZoneName") + " " + value("hour") + ":" + value("minute")];
  } catch {
    return ["—"];
  }
}
