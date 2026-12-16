// Manual adjustments to an invoice (a deduction value, freight, commercial).
//
// Append-only: every change is a new entry and the latest one per field wins,
// so the full history of who changed what stays available for the audit view.
//
// In memory, reset on restart. A table with an identity column and a
// ROW_NUMBER() per (invoice, field) replaces it one to one.

const entries = [];

// invoice id -> { field: value }, latest entry per field
function current() {
  const map = new Map();
  for (const e of entries) {
    if (!map.has(e.invoice)) map.set(e.invoice, {});
    map.get(e.invoice)[e.field] = e.value;
  }
  return map;
}

const history = (invoice) => entries.filter((e) => e.invoice === invoice).reverse();

function add({ invoice, field, value, reason, user }) {
  entries.push({ invoice, field, value: Number(value), reason: reason || null, user: user.name, at: new Date().toISOString() });
}

module.exports = { current, history, add };
