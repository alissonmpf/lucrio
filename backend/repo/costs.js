// Unit cost per product, by effective period.
//
// A period starts on a date and lasts until the day before the next one. A
// product missing from a period keeps the value it had in the previous one.
// Every change goes to an append-only log with the old value, the new value,
// who made it and why.
//
// In-memory store, reset on restart. Swap these functions for
// database queries when the data has to survive a deploy.

const dataset = require("./dataset");

// start (YYYY-MM-DD) -> { createdBy, createdAt, source, values: Map(product -> value) }
const periods = new Map(
  dataset.costPeriods.map((p) => [
    p.start,
    { createdBy: "Seed data", createdAt: `${p.start}T08:00:00.000Z`, source: "seed", values: new Map(p.values.map((v) => [v.product, v.value])) },
  ])
);
const valueLog = [];
const periodLog = [];

// local calendar date; toISOString() would roll over to tomorrow in the evening west of UTC
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => localDate(new Date());
const dayBefore = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

// Oldest first, each with the day it ends (null = still open).
function listPeriods() {
  const starts = [...periods.keys()].sort();
  return starts.map((start, i) => ({
    start,
    end: starts[i + 1] ? dayBefore(starts[i + 1]) : null,
    items: periods.get(start).values.size,
    createdBy: periods.get(start).createdBy,
    createdAt: periods.get(start).createdAt,
    source: periods.get(start).source,
  }));
}

// What the calculation reads: product -> [{ start, value }], newest first.
// Cached because every invoice listing needs it; any write clears it.
let historyCache = null;
function history() {
  if (historyCache) return historyCache;
  const map = new Map();
  for (const start of [...periods.keys()].sort().reverse()) {
    for (const [product, value] of periods.get(start).values) {
      if (!map.has(product)) map.set(product, []);
      map.get(product).push({ start, value });
    }
  }
  historyCache = map;
  return map;
}

// Value in force for each product on a date (for the log's "old value").
function valuesOn(productCodes, date) {
  const map = history();
  return new Map(productCodes.map((p) => [p, ((map.get(p) || []).find((h) => h.start <= date) || {}).value || 0]));
}

function logChanges(changes, { source, file, user, reason }) {
  const at = new Date().toISOString();
  const changed = changes.filter((c) => c.previous !== c.value);
  for (const c of changed) {
    valueLog.push({ ...c, source, file: file || null, user: user.name, reason: reason || null, at });
  }
  return changed.length;
}

// Writes values into a period, creating it when needed. Returns how many
// values actually changed.
function save({ start, rows, source, file, user, reason }) {
  const previous = valuesOn(rows.map((r) => r.product), start);
  if (!periods.has(start)) {
    periods.set(start, { createdBy: user.name, createdAt: new Date().toISOString(), source, values: new Map() });
  }
  const values = periods.get(start).values;
  for (const r of rows) values.set(r.product, r.value);
  historyCache = null;
  return logChanges(
    rows.map((r) => ({ product: r.product, start, previous: previous.get(r.product), value: r.value })),
    { source, file, user, reason }
  );
}

// Deleting a period changes the cost of invoices already issued, so each value
// it held goes to the log before it disappears.
function remove({ start, reason, user }) {
  const period = periods.get(start);
  const rows = [...period.values].map(([product, value]) => ({ product, start, previous: value, value: 0 }));
  periods.delete(start);
  historyCache = null;
  logChanges(rows, { source: "period deleted", user, reason });
  periodLog.push({ action: "deleted", start, items: rows.length, user: user.name, reason, at: new Date().toISOString() });
  return rows.length;
}

const productLog = (product) => valueLog.filter((l) => l.product === product).reverse();
const recentLog = (limit) => valueLog.slice(-limit).reverse();
const recentPeriodLog = (limit) => periodLog.slice(-limit).reverse();

module.exports = { listPeriods, history, valuesOn, save, remove, productLog, recentLog, recentPeriodLog, today, dayBefore, localDate };
