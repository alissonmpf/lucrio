// Unit cost screen: the grid by period, spreadsheet import, single-value edit,
// period deletion and the template download.
//
// The spreadsheet has two columns, PRODUCT and COST (PRODUTO and CUSTO in the
// Portuguese template), with the cost per tonne. Values are stored per kg
// (divided by 1000). Text goes through `t` (lib/i18n.js), English by default.

const { openZip, sheetNames, readFirstSheet } = require("../lib/xlsxReader");
const xlsxWriter = require("../lib/xlsxWriter");
const costs = require("../repo/costs");
const dataset = require("../repo/dataset");
const UserError = require("./userError");
const { english } = require("../lib/i18n");

const text = (v) => (v == null ? "" : String(v).trim());
const fmt = (v, t) => Number(v).toLocaleString(t.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const productNames = new Map(dataset.products.map((p) => [p.code, p.description]));

// The oldest start date this project keeps.
const EARLIEST_START = "2020-01-01";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

// Rejects anything that is not a real calendar date. Future dates are fine: the
// period only counts once the day arrives.
function validDate(value) {
  const d = text(value);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
  if (!valid) throw new UserError('invalid date "{value}": use YYYY-MM-DD', { params: { value: d.slice(0, 20) } });
  if (d < EARLIEST_START) throw new UserError("the date {value} is before the history starts ({earliest})", { params: { value: d, earliest: EARLIEST_START } });
  return d;
}

// Spreadsheet

// What the file really is, from its first bytes. The extension lies: the usual
// case is an old .xls renamed to .xlsx.
function checkFormat(buffer) {
  if (buffer.length === 0) throw new UserError("the file is empty.", { kind: "format" });
  if (buffer.length > MAX_FILE_BYTES) throw new UserError("the file is larger than 10 MB.", { kind: "format" });
  const signature = buffer.subarray(0, 4).toString("hex");
  if (signature === "d0cf11e0") {
    throw new UserError("this is the old Excel format (.xls). Open it in Excel and save as .xlsx.", { kind: "format" });
  }
  if (signature === "25504446") throw new UserError("this is a PDF, not an .xlsx spreadsheet.", { kind: "format" });
  if (!signature.startsWith("504b")) {
    const looksLikeText = !/[\u0000-\u0008\u000e-\u001f]/.test(buffer.subarray(0, 400).toString("utf8"));
    if (looksLikeText) throw new UserError("this looks like a text or CSV file. Open it in Excel and save as .xlsx.", { kind: "format" });
    throw new UserError("this is not an .xlsx spreadsheet.", { kind: "format" });
  }
}

const PRODUCT_HEADERS = ["PRODUCT", "ITEM", "CODE", "SKU", "PRODUTO", "CODIGO", "CÓDIGO"];

// Finds the header row and the PRODUCT and COST columns, in any order and with
// extra columns in between.
function findColumns(rows) {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    let product = -1;
    let cost = -1;
    (rows[i] || []).forEach((cell, column) => {
      const header = text(cell).toUpperCase();
      if (product < 0 && PRODUCT_HEADERS.includes(header)) product = column;
      if (cost < 0 && (header.startsWith("COST") || header.startsWith("CUSTO"))) cost = column;
    });
    if (product >= 0 && cost >= 0) return { header: i, product, cost };
  }
  // Telling the user what the sheet does have is what gets it fixed.
  const first = rows.find((r) => (r || []).some((c) => text(c) !== "")) || [];
  throw new UserError('the sheet needs "PRODUCT" and "COST" headers on the same row.', {
    kind: "header",
    details: { found: [...new Set(first.map(text).filter(Boolean))].slice(0, 15) },
  });
}

// Accepts what spreadsheets and other systems send: 9500.50, "9,500.50",
// "9.500,50", "R$ 9500". With both separators, the last one is the decimal.
function cellNumber(raw) {
  if (typeof raw === "number") return raw;
  const digits = text(raw).replace(/[^\d,.-]/g, "");
  if (!digits) return NaN;
  const comma = digits.lastIndexOf(",");
  const dot = digits.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) return Number(comma > dot ? digits.replace(/\./g, "").replace(",", ".") : digits.replace(/,/g, ""));
  return Number(digits.replace(",", "."));
}

// The sheet is per tonne and gets divided by 1000. A sheet already per kg
// makes every cost a thousand times smaller and every margin look great: the
// most expensive mistake possible here, and a silent one. Hence the check on
// the order of magnitude.
function unitWarnings(raw, t) {
  if (raw.length === 0) return [];
  const median = [...raw].sort((a, b) => a - b)[Math.floor(raw.length / 2)];
  if (median < 500) {
    return [t("values look like cost per kg, not per tonne: the median is {median}. Imported as is, costs would be 1000 times too small.", { median: fmt(median, t) })];
  }
  if (median > 100000) return [t("values are unusually high: the median is {median} per tonne. Check the unit before confirming.", { median: fmt(median, t) })];
  const outside = raw.filter((v) => v < 500 || v > 100000).length;
  return outside ? [t("{n} row(s) outside the usual range (0.50 to 100.00 per kg).", { n: outside })] : [];
}

// { values, rejected, warnings } with costs already per kg.
function readSpreadsheet(buffer, t = english) {
  checkFormat(buffer);
  let archive;
  try {
    archive = openZip(buffer);
  } catch {
    throw new UserError("the file is damaged or incomplete. Export it again.", { kind: "format" });
  }
  if (!archive.has("xl/workbook.xml")) throw new UserError("this is a .zip, not an .xlsx spreadsheet.", { kind: "format" });

  const [sheet] = sheetNames(archive);
  const rows = readFirstSheet(archive);
  if (rows.length === 0) throw new UserError('the first sheet ("{sheet}") is empty.', { kind: "content", params: { sheet } });

  const { header, product: productColumn, cost: costColumn } = findColumns(rows);
  const values = [];
  const raw = [];
  const rejected = [];
  const seen = new Set();
  let filled = 0;

  for (let i = header + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const product = text(row[productColumn]).replace(/\s/g, "").toUpperCase();
    const cell = row[costColumn];
    const hasCost = text(cell) !== "";
    if (!product && !hasCost) continue; // blank rows are not a problem
    filled++;

    const reject = (reason) => rejected.push({ row: i + 1, product, reason });
    const n = cellNumber(cell);
    if (!product) reject(t("missing product code"));
    else if (!hasCost) reject(t("cost is blank"));
    else if (!Number.isFinite(n)) reject(t('cost is not a number: "{value}"', { value: text(cell).slice(0, 20) }));
    else if (n === 0) reject(t("cost is zero"));
    else if (n < 0) reject(t("negative cost: {value}", { value: fmt(n, t) }));
    else if (seen.has(product)) reject(t("product repeated in the sheet"));
    else {
      seen.add(product);
      raw.push(n);
      values.push({ product, value: Number((n / 1000).toFixed(4)) });
    }
  }

  if (filled === 0) throw new UserError('sheet "{sheet}" has the headers but no rows below them.', { kind: "content", params: { sheet } });
  if (values.length === 0) {
    throw new UserError("none of the {n} filled rows has a valid PRODUCT and COST.", {
      kind: "content",
      params: { n: filled },
      details: { rejected: rejected.slice(0, 20), total: rejected.length },
    });
  }
  return { sheet, values, rejected, warnings: unitWarnings(raw, t) };
}

// Import

// Where a date falls: the period that already starts on it (importing again
// replaces its values), the previous one (which will end the day before) and
// the next one (which gives this one its end).
function placement(start) {
  const list = costs.listPeriods();
  return {
    existing: list.find((p) => p.start === start) || null,
    previous: [...list].reverse().find((p) => p.start < start) || null,
    next: list.find((p) => p.start > start) || null,
  };
}

// Without `confirmed`, only reports what would happen; the screen shows that
// before anything is saved.
function importSpreadsheet({ content, file, start, confirmed, user, t = english }) {
  const target = validDate(start);
  const { sheet, values, rejected, warnings } = readSpreadsheet(content, t);
  const known = values.filter((v) => productNames.has(v.product));
  const unknown = values.filter((v) => !productNames.has(v.product)).map((v) => v.product);
  const { existing, previous, next } = placement(target);

  // A few unknown codes is normal; a third of them usually means the wrong sheet.
  const allWarnings = [...warnings];
  if (unknown.length > values.length / 3) {
    allWarnings.push(t("{unknown} of {total} products are not in the catalog. Is this the right sheet?", { unknown: unknown.length, total: values.length }));
  }

  const summary = {
    file,
    sheet,
    period: {
      start: target,
      end: next ? costs.dayBefore(next.start) : null,
      replacesItems: existing ? existing.items : 0,
      endsPrevious: !existing && previous ? previous.start : null,
      future: target > costs.today(),
    },
    read: values.length,
    applicable: known.length,
    unknown,
    rejected,
    warnings: allWarnings,
  };
  if (!confirmed) return { preview: true, ...summary, sample: known.slice(0, 10) };

  if (known.length === 0) throw new UserError("none of the products in the sheet is in the catalog.", { kind: "content" });
  const changed = costs.save({ start: target, rows: known, source: "spreadsheet", file, user });
  return { preview: false, ...summary, saved: known.length, changed };
}

// Edit

// A product the period does not list yet (the grid shows the inherited value)
// gets its own value in it.
function edit({ product, start, value, reason, user }) {
  const code = text(product).toUpperCase();
  const target = validDate(start);
  if (!productNames.has(code)) throw new UserError("product {code} is not in the catalog", { params: { code: code || "-" } });
  if (!text(reason)) throw new UserError("enter the reason for the change");
  // Zero is not a cost: the item would have no cost and an inflated margin.
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new UserError("enter a value greater than zero");
  if (!placement(target).existing) throw new UserError("no period starts on {date}", { params: { date: target } });

  const rounded = Number(n.toFixed(4));
  const changed = costs.save({ start: target, rows: [{ product: code, value: rounded }], source: "manual", user, reason: text(reason) });
  return { product: code, start: target, value: rounded, changed: changed > 0 };
}

// Deleting a period changes the cost of invoices already issued, since the
// calculation is live: it needs a reason and goes to the log.
function deletePeriod({ start, reason, user }) {
  const target = validDate(start);
  if (!text(reason)) throw new UserError("enter the reason for deleting the period");
  if (!placement(target).existing) throw new UserError("no period starts on {date}", { status: 404, params: { date: target } });
  return { start: target, items: costs.remove({ start: target, reason: text(reason), user }) };
}

function periods() {
  return { periods: costs.listPeriods().reverse(), events: costs.recentPeriodLog(20), today: costs.today() };
}

// Grid

const firstOfMonthsAgo = (months) => {
  const today = new Date();
  return costs.localDate(new Date(today.getFullYear(), today.getMonth() - months, 1));
};

// Products in rows, periods in columns. A cell without its own value shows the
// one in force there, inherited from an earlier period: the same rule the
// calculation uses.
function grid({ from, to, search } = {}, t = english) {
  const start = text(from) || firstOfMonthsAgo(2);
  const end = text(to);
  const all = costs.listPeriods();
  // periods that touch the range, at most the 12 newest
  const columns = all.filter((p) => (!end || p.start <= end) && (!p.end || p.end >= start)).slice(-12);

  const history = costs.history();
  const rows = new Map();
  for (const [product, entries] of history) {
    for (const column of columns) {
      const inForce = entries.find((e) => e.start <= column.start);
      if (!inForce) continue;
      if (!rows.has(product)) rows.set(product, { product, description: productNames.get(product) || t("(not in catalog)"), values: {} });
      rows.get(product).values[column.start] = { value: inForce.value, inheritedFrom: inForce.start === column.start ? null : inForce.start };
    }
  }

  const term = text(search).toUpperCase();
  const products = [...rows.values()]
    .filter((r) => !term || r.product.includes(term) || r.description.toUpperCase().includes(term))
    .sort((a, b) => a.product.localeCompare(b.product));

  return { periods: columns, products, recent: costs.recentLog(30), range: { from: start, to: end }, today: costs.today() };
}

const productLog = (product) => costs.productLog(text(product).toUpperCase());

// Template

// Most failed imports come from a different header, another unit or unknown
// codes. The template ships with the right columns and the current products.
// The cost column is blank on purpose: importing the template untouched saves
// nothing instead of rewriting old values.
function template(t = english) {
  const instructions = [
    t("The import reads the FIRST sheet only. Do not reorder the sheets."),
    t("PRODUCT and COST must be on the same header row: that is how the columns are found."),
    t("PRODUCT: the catalog code. Unknown codes are skipped and listed on screen."),
    t("COST: cost per TONNE. Example: 9500.50 here becomes 9.5005 per kg."),
    t("The start date is chosen on screen when importing. Values last until the day before the next period."),
    t("Leave COST blank for products that do not change: they keep the previous period's value."),
    t("Extra columns (like DESCRIPTION) are ignored."),
  ];
  const codes = [...productNames.keys()].sort();
  return xlsxWriter.write([
    {
      name: t("COST"),
      columns: [
        { title: t("PRODUCT"), field: "product", type: "text", width: 14 },
        { title: t("DESCRIPTION"), field: "description", type: "text", width: 40 },
        { title: t("COST"), field: "cost", type: "number", width: 14 },
      ],
      lines: codes.map((product) => ({ product, description: productNames.get(product), cost: null })),
    },
    {
      name: t("HOW TO FILL"),
      columns: [{ title: t("How to fill this sheet"), field: "text", type: "text", width: 110 }],
      lines: instructions.map((line) => ({ text: line })),
    },
  ]);
}

module.exports = { grid, periods, importSpreadsheet, edit, deletePeriod, productLog, template, readSpreadsheet, validDate };
