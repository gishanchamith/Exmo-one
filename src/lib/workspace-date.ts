export const workspaceTimezone = "Asia/Colombo";

export function workspaceDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: workspaceTimezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

export function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}
