/**
 * Every date the app shows or asks for reads dd/mm/yyyy, whatever the browser's language.
 * The API keeps ISO 8601 (yyyy-mm-dd and full timestamps); only what people see changes.
 */

const pad = (value: number) => String(value).padStart(2, "0");

function moment(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A moment (ISO timestamp) as dd/mm/yyyy in the viewer's time zone. */
export function dateLabel(iso: string): string {
  const date = moment(iso);
  return date
    ? `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
    : "";
}

/** A moment as HH:mm on the 24-hour clock, in the viewer's time zone. */
export function timeLabel(iso: string): string {
  const date = moment(iso);
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : "";
}

/** A moment as dd/mm/yyyy HH:mm. */
export function dateTimeLabel(iso: string): string {
  return moment(iso) ? `${dateLabel(iso)} ${timeLabel(iso)}` : "";
}

/**
 * A calendar day stored as yyyy-mm-dd (a birth date, a semester) as dd/mm/yyyy. It is read
 * as text, so no time zone can move it to the day before.
 */
export function formatDay(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Today in the viewer's time zone, as yyyy-mm-dd. */
export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** dd/mm/yyyy (or d/m/yyyy) as yyyy-mm-dd, or null when it is not a real day. */
export function parseDay(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso)
    ? iso
    : null;
}

/**
 * Keeps typing in the dd/mm/yyyy shape: digits alone get their slashes added (05092004 →
 * 05/09/2004), and text with slashes keeps the parts the student typed.
 */
export function maskDay(raw: string): string {
  if (raw.includes("/")) {
    const [day = "", month = "", year = ""] = raw.split("/");
    const digits = (part: string, length: number) =>
      part.replace(/\D/g, "").slice(0, length);
    const parts = [digits(day, 2), digits(month, 2), digits(year, 4)];
    return parts.slice(0, Math.min(raw.split("/").length, 3)).join("/");
  }
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
    .filter(Boolean)
    .join("/");
}
