const lagos = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23",
});

// Fixed Nigerian holidays. Add announced closures and observed days by local date.
const fixed = new Set(["01-01", "05-01", "06-12", "10-01", "12-25", "12-26"]);
const closures = new Set<string>();

export function availability(now = new Date(), extra = closures) {
  const parts = Object.fromEntries(lagos.formatToParts(now).map(p => [p.type, p.value]));
  const day = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
  const working = () => {
    const date = day.toISOString().slice(0, 10);
    return day.getUTCDay() % 6 !== 0 && !fixed.has(date.slice(5)) && !extra.has(date);
  };
  const hour = +parts.hour;
  if (working() && hour >= 9 && hour < 17) return { open: true, detail: "Human support is available until 5:00 PM WAT." };
  if (hour >= 9) day.setUTCDate(day.getUTCDate() + 1);
  while (!working()) day.setUTCDate(day.getUTCDate() + 1);
  const next = day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
  return { open: false, detail: "Human support returns " + next + " at 9:00 AM WAT. You can leave a message now." };
}
