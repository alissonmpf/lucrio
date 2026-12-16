// Service layer: invoices + manual adjustments + calculation + visibility.
// The routes and the reports go through here, never straight to repo/.

const invoices = require("../repo/invoices");
const adjustments = require("../repo/adjustments");
const { calculateInvoice, round2 } = require("./calculation");

// What each profile can see:
//   admin, analyst  everything
//   rep             invoices where they are the sales rep, under any of their codes
//   channel         invoices of their channel
// A rep without a code sees nothing: when in doubt, closed.
function scopeFor(user) {
  if (user.role === "rep") return { repCodes: user.repCodes.length ? user.repCodes : ["-"] };
  if (user.role === "channel") return { channel: user.channel };
  return {};
}

const canAdjust = (user) => user.role === "admin";

// Options of a list filter, with how many invoices each one has. They come out
// of the result itself, so a filter never offers a value that does not exist in
// the period. `pairsOf` returns the [code, name] pairs of an invoice: one for
// customer or channel, one per item for family and product.
function filterOptions(list, pairsOf) {
  const map = new Map();
  for (const invoice of list) {
    const seen = new Set();
    for (const [code, name] of pairsOf(invoice)) {
      if (!code || seen.has(code)) continue;
      seen.add(code);
      if (!map.has(code)) map.set(code, { code, name: name || code, count: 0 });
      map.get(code).count++;
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Empty list = no filter.
const matches = (selected, value) => !selected || selected.length === 0 || selected.includes(value);

const LIST_FILTERS = {
  customer: (i) => i.customer.code,
  salesRep: (i) => i.salesRep.code,
  channel: (i) => i.channel,
  status: (i) => i.status,
  quote: (i) => (i.quote ? "yes" : "no"),
};

// `skip` leaves one filter out, so each filter's options are built from the
// set narrowed by all the others.
const applyFilters = (list, filters, skip) =>
  list.filter((i) => Object.entries(LIST_FILTERS).every(([name, get]) => name === skip || matches(filters[name], get(i))));

function calculateAll(found) {
  const refs = invoices.references();
  const manual = adjustments.current();
  return found.map((input) => calculateInvoice(input, refs, manual.get(input.id)));
}

// Calculated invoices of a period, already limited to what the user can see.
function forPeriod({ start, end, number }, user) {
  return calculateAll(invoices.find({ start, end, number, ...scopeFor(user) }));
}

function list(filters, user) {
  const inPeriod = forPeriod(filters, user);
  const result = applyFilters(inPeriod, filters).sort(
    (a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number)
  );
  const options = (skip, pairsOf) => filterOptions(applyFilters(inPeriod, filters, skip), pairsOf);
  return {
    invoices: result,
    options: {
      customer: options("customer", (i) => [[i.customer.code, i.customer.name]]),
      salesRep: options("salesRep", (i) => [[i.salesRep.code, i.salesRep.name]]),
      channel: options("channel", (i) => [[i.channel, i.channelName]]),
      status: options("status", (i) => [[i.status, i.status]]),
    },
  };
}

// One invoice with its adjustment history. Same visibility as the list: an
// invoice outside the user's scope does not exist for them (the route answers 404).
function detail(id, user) {
  const [found] = invoices.find({ id, ...scopeFor(user) });
  if (!found) return null;
  return { ...calculateAll([found])[0], audit: adjustments.history(id) };
}

function totals(list) {
  const sum = (field) => round2(list.reduce((t, i) => t + i[field], 0));
  const revenue = sum("revenue");
  const cost = sum("cost");
  return {
    invoices: list.length,
    revenue,
    cost,
    netWeight: sum("netWeight"),
    margin: round2(revenue - cost),
    marginPercent: revenue ? round2(((revenue - cost) / revenue) * 100) : 0,
  };
}

module.exports = { list, detail, totals, forPeriod, filterOptions, scopeFor, canAdjust };
