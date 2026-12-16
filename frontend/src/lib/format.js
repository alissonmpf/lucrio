// Number and date formatting for the whole app. Screens never call toFixed().
import { lang, locale, t } from "./i18n";

const currency = new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" });
const decimals = (digits) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
// "Dec 3, 2026" in English, "03/12/2026" in Portuguese
const dateStyle = lang === "en" ? "medium" : "short";
const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle, timeZone: "UTC" });

export const money = (v) => currency.format(Number(v) || 0);
export const number = (v, digits = 2) => decimals(digits).format(Number(v) || 0);
export const percent = (v) => `${number(v)}%`;

// "2026-12-03" parsed as UTC, so the day never shifts.
export const date = (iso) => (iso ? dateFormat.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : "");
export const dateTime = (iso) => (iso ? new Date(iso).toLocaleString(locale, { dateStyle, timeStyle: "short" }) : "");

// YYYY-MM-DD in local time, the format of <input type="date">.
export const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function currentMonth() {
  const today = new Date();
  return { start: isoDate(new Date(today.getFullYear(), today.getMonth(), 1)), end: isoDate(today) };
}

export const STATUS_LABELS = { CIF: "CIF", FOB: "FOB", QUOTE: t("Quote"), RETURNED: t("Full return") };

// Formats one report cell by the column type the API sends.
export function byType(value, type) {
  if (value === null || value === undefined || value === "") return "";
  if (type === "money") return money(value);
  if (type === "number") return number(value);
  if (type === "integer") return number(value, 0);
  if (type === "percent") return percent(value);
  if (type === "date") return date(value);
  return String(value);
}

export const sign = (v) => (Number(v) < 0 ? "down" : "");
