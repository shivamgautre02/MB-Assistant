const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

export const bubbleTime = (iso: string) => time.format(new Date(iso));

export function dayLabel(iso: string) {
  const d = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === new Date().toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.format(d);
}

export function listTime(iso: string) {
  const day = dayLabel(iso);
  return day === "Today" ? bubbleTime(iso) : day;
}
