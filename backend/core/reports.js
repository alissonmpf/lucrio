// Profitability reports, built on top of the live calculation.
//
// Styles:
//   grouped       one line per channel, sales rep, customer, product...
//   detailed      one line per invoice
//   consolidated  the whole filter summed into a single sheet: the expense
//                 boxes on top and the items summed per product below
//
// Reports go through profitability.forPeriod() on purpose: that is where the
// visibility rules live, so a report never shows more than the screen does.
//
// Text goes through `t` (lib/i18n.js), English when the caller passes none.
// Names that come from the data (customers, products, channels) stay as they are.

const { DEDUCTIONS, SOURCES, round2 } = require("./calculation");
const profitability = require("./profitability");
const xlsxWriter = require("../lib/xlsxWriter");
const { english } = require("../lib/i18n");

const STATUS_LABELS = { CIF: "CIF", FOB: "FOB", QUOTE: "Quote", RETURNED: "Full return" };

// Report filters accept several values; an empty list means all.
const asList = (v) => [].concat(v ?? []).map((x) => String(x).trim()).filter(Boolean);

// Groupings

// `byItem` groupings split each invoice into its items.
const GROUPINGS = {
  channel: { label: "Channel", byItem: false, key: (i) => i.channel, name: (i) => i.channelName },
  salesRep: { label: "Sales rep", byItem: false, key: (i) => i.salesRep.code, name: (i) => i.salesRep.name || i.salesRep.code },
  customer: { label: "Customer", byItem: false, key: (i) => i.customer.code, name: (i) => i.customer.name },
  customerGroup: { label: "Customer group", byItem: false, key: (i) => i.customer.group, name: (i, it, t) => i.customer.groupName || t("(no group)") },
  product: { label: "Product", byItem: true, key: (i, it) => it.product, name: (i, it) => `${it.product} · ${it.description}` },
  family: { label: "Family", byItem: true, key: (i, it) => it.family, name: (i, it, t) => it.familyName || t("(no family)") },
  origin: { label: "Origin", byItem: true, key: (i, it) => it.origin, name: (i, it, t) => t(SOURCES[it.origin] || "(no origin)") },
};

// Columns

const MONEY_COLUMNS = [
  { title: "Revenue", field: "revenue", type: "money", width: 16 },
  { title: "COGS", field: "cogs", type: "money", width: 15 },
  { title: "Logistics", field: "logistics", type: "money", width: 15 },
  { title: "Commission", field: "commission", type: "money", width: 15 },
  { title: "Deductions", field: "deductions", type: "money", width: 15 },
  { title: "Financing", field: "financing", type: "money", width: 15 },
  { title: "Taxes", field: "taxes", type: "money", width: 15 },
  { title: "Total cost", field: "cost", type: "money", width: 16 },
  { title: "Margin", field: "margin", type: "money", width: 15 },
  { title: "Margin %", field: "marginPercent", type: "percent", width: 11 },
];

const DETAILED_COLUMNS = [
  { title: "Invoice", field: "number", type: "text", width: 12 },
  { title: "Date", field: "issueDate", type: "date", width: 12 },
  { title: "Customer", field: "customer", type: "text", width: 34 },
  { title: "Sales rep", field: "salesRep", type: "text", width: 22 },
  { title: "Channel", field: "channel", type: "text", width: 16 },
  { title: "Weight (kg)", field: "weight", type: "number", width: 14 },
  ...MONEY_COLUMNS,
];

const groupedColumns = (label) => [
  { title: label, field: "name", type: "text", width: 40 },
  { title: "Invoices", field: "invoices", type: "integer", width: 10 },
  { title: "Weight (kg)", field: "weight", type: "number", width: 14 },
  ...MONEY_COLUMNS,
];

const CONSOLIDATED_COLUMNS = [
  { title: "Product", field: "product", type: "text", width: 10 },
  { title: "Description", field: "description", type: "text", width: 34 },
  { title: "Quantity (kg)", field: "quantity", type: "number", width: 14 },
  { title: "Price / kg", field: "pricePerKg", type: "money", width: 12 },
  ...MONEY_COLUMNS,
];

// Sums

const ZERO = () => ({ invoices: 0, weight: 0, revenue: 0, cogs: 0, logistics: 0, commission: 0, deductions: 0, financing: 0, taxes: 0, cost: 0, margin: 0 });

function add(target, values) {
  for (const k of Object.keys(ZERO())) target[k] += Number(values[k]) || 0;
  return target;
}

// Rounds the sums and works out the ratios, which cannot be added line by line.
function close(line) {
  for (const k of Object.keys(ZERO())) line[k] = round2(line[k]);
  line.marginPercent = line.revenue ? round2((line.margin / line.revenue) * 100) : line.cost ? -100 : 0;
  return line;
}

const fromInvoice = (i) => ({
  invoices: 1,
  weight: i.netWeight,
  revenue: i.revenue,
  cogs: i.cogs,
  logistics: i.logistics,
  commission: i.commission,
  deductions: i.totalDeductions,
  financing: i.financing,
  taxes: i.icms + i.pisCofins,
  cost: i.cost,
  margin: i.margin,
});

// The calculation already allocates everything per item.
const fromItem = (it) => ({
  invoices: 0,
  weight: it.quantity,
  revenue: it.revenue,
  cogs: it.cogs,
  logistics: it.logistics,
  commission: it.commission,
  deductions: it.deductions,
  financing: it.financing,
  taxes: it.icms + it.pisCofins,
  cost: it.cost,
  margin: it.margin,
});

// Filters

// Family, product and origin narrow an invoice down to the chosen items:
// filtering "Seafood" shows what seafood sold and cost, not the whole invoice
// of everyone who bought shrimp. Totals become the sum of those items, and
// what only exists at invoice level (deduction breakdown, deal sheet) is
// scaled by the share that went to them.
function narrowToItems(invoice, items) {
  if (items.length === invoice.items.length) return invoice;

  const sum = (field) => round2(items.reduce((t, it) => t + (Number(it[field]) || 0), 0));
  const ratio = (part, whole) => (Number(whole) ? part / Number(whole) : 0);

  const revenue = sum("revenue");
  const cost = sum("cost");
  const commission = sum("commission");
  const totalDeductions = sum("deductions");
  const billedWeight = sum("billedQty");

  const commissionShare = ratio(commission, invoice.commission);
  const deductionShare = ratio(totalDeductions, invoice.totalDeductions);
  const deliveredShare = ratio(billedWeight, invoice.billedWeight);

  const deductions = {};
  for (const [key, d] of Object.entries(invoice.deductions)) deductions[key] = { ...d, value: round2(d.value * deductionShare) };
  const dealSheet = {};
  for (const [key, v] of Object.entries(invoice.dealSheet)) dealSheet[key] = round2(v * deliveredShare);

  return {
    ...invoice,
    items,
    netWeight: sum("quantity"),
    grossWeight: sum("grossWeight"),
    billedWeight,
    revenue,
    cogs: sum("cogs"),
    icms: sum("icms"),
    pisCofins: sum("pisCofins"),
    freight: sum("freight"),
    transferFreight: sum("transferFreight"),
    otherLogistics: sum("otherLogistics"),
    logistics: sum("logistics"),
    financing: sum("financing"),
    repCommission: round2(invoice.repCommission * commissionShare),
    managerCommission: round2(invoice.managerCommission * commissionShare),
    commission,
    deductions,
    totalDeductions,
    dealSheet,
    cost,
    margin: round2(revenue - cost),
    marginPercent: revenue ? round2(((revenue - cost) / revenue) * 100) : -100,
  };
}

// Invoice-level filters pick whole invoices; item-level ones pick items.
const INVOICE_FILTERS = {
  customer: (i) => i.customer.code,
  customerGroup: (i) => i.customer.group,
  state: (i) => i.customer.state,
  salesRep: (i) => i.salesRep.code,
  channel: (i) => i.channel,
  status: (i) => i.status,
  quote: (i) => (i.quote ? "yes" : "no"),
};
const ITEM_FILTERS = { origin: (it) => it.origin, family: (it) => it.family, product: (it) => it.product };

function applyFilters(list, filters) {
  const accepts = (getters) =>
    Object.entries(getters).map(([name, get]) => {
      const chosen = asList(filters[name]);
      return (x) => chosen.length === 0 || chosen.includes(String(get(x)));
    });
  const invoiceTests = accepts(INVOICE_FILTERS);
  const itemTests = accepts(ITEM_FILTERS);

  const result = [];
  for (const invoice of list) {
    if (!invoiceTests.every((test) => test(invoice))) continue;
    const items = invoice.items.filter((it) => itemTests.every((test) => test(it)));
    if (items.length) result.push(narrowToItems(invoice, items));
  }
  return result;
}

// Options of each filter in the period, within what the user can see.
function options({ start, end }, user, t = english) {
  const list = profitability.forPeriod({ start, end }, user);
  const of = (pairsOf) => profitability.filterOptions(list, pairsOf);
  return {
    customer: of((i) => [[i.customer.code, i.customer.name]]),
    customerGroup: of((i) => [[i.customer.group, i.customer.groupName || t("(no group)")]]),
    state: of((i) => [[i.customer.state, i.customer.state]]),
    salesRep: of((i) => [[i.salesRep.code, i.salesRep.name]]),
    channel: of((i) => [[i.channel, i.channelName]]),
    family: of((i) => i.items.map((it) => [it.family, it.familyName])),
    product: of((i) => i.items.map((it) => [it.product, `${it.product} · ${it.description}`])),
    origin: of((i) => i.items.map((it) => [it.origin, t(SOURCES[it.origin])])),
    status: of((i) => [[i.status, t(STATUS_LABELS[i.status])]]),
  };
}

// Consolidated

function consolidated(list, t) {
  const summary = {
    repCommission: 0,
    managerCommission: 0,
    financing: 0,
    icms: 0,
    pisCofins: 0,
    deductions: Object.fromEntries(DEDUCTIONS.map((d) => [d.key, 0])),
    totalDeductions: 0,
    logistics: { freight: 0, transferFreight: 0, unloading: 0, palletizing: 0, returns: 0, dailyFee: 0, other: 0, redelivery: 0, total: 0 },
  };
  const byProduct = new Map();

  for (const i of list) {
    summary.repCommission += i.repCommission;
    summary.managerCommission += i.managerCommission;
    summary.financing += i.financing;
    summary.icms += i.icms;
    summary.pisCofins += i.pisCofins;
    summary.totalDeductions += i.totalDeductions;
    for (const d of DEDUCTIONS) summary.deductions[d.key] += i.deductions[d.key].value;

    const l = summary.logistics;
    l.freight += i.freight;
    l.transferFreight += i.transferFreight;
    for (const k of ["unloading", "palletizing", "returns", "dailyFee", "other", "redelivery"]) l[k] += Number(i.dealSheet[k]) || 0;
    // what went into the cost; matches the parts above up to the cents lost
    // when the deal sheet amounts are split across items
    l.total += i.logistics;

    for (const it of i.items) {
      if (!byProduct.has(it.product)) byProduct.set(it.product, { product: it.product, description: it.description, quantity: 0, ...ZERO() });
      const line = byProduct.get(it.product);
      line.quantity += it.quantity;
      add(line, fromItem(it));
    }
  }

  const roundAll = (o) => {
    for (const k of Object.keys(o)) if (typeof o[k] === "number") o[k] = round2(o[k]);
    return o;
  };
  roundAll(summary);
  roundAll(summary.logistics);
  // labelled here so the screen and the spreadsheet share one list of names
  summary.deductions = DEDUCTIONS.map((d) => ({ key: d.key, label: t(d.label), value: round2(summary.deductions[d.key]) }));

  const lines = [...byProduct.values()]
    .sort((a, b) => a.product.localeCompare(b.product))
    .map((line) => {
      close(line);
      line.quantity = round2(line.quantity);
      line.pricePerKg = line.quantity ? round2(line.revenue / line.quantity) : 0;
      return line;
    });
  return { summary, lines };
}

// Build

// filters: start, end, style, grouping, negativeOnly and the list filters above.
// Column titles go out translated, so the screen and the file show the same words.
const translated = (columns, t) => columns.map((c) => ({ ...c, title: t(c.title) }));

function build(filters, user, t = english) {
  const style = ["grouped", "detailed", "consolidated"].includes(filters.style) ? filters.style : "detailed";
  const groupingKey = GROUPINGS[filters.grouping] ? filters.grouping : "channel";

  let list = applyFilters(profitability.forPeriod({ start: filters.start, end: filters.end }, user), filters);
  if (filters.negativeOnly) list = list.filter((i) => i.marginPercent < 0);
  list.sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.number.localeCompare(b.number));

  const totals = close(list.reduce((t, i) => add(t, fromInvoice(i)), ZERO()));
  const base = { style, period: { start: filters.start, end: filters.end }, invoiceCount: list.length };

  if (style === "consolidated") {
    const { summary, lines } = consolidated(list, t);
    return {
      ...base,
      title: t("Consolidated profitability"),
      columns: translated(CONSOLIDATED_COLUMNS, t),
      lines,
      summary,
      totals: { ...totals, product: t("TOTAL"), quantity: totals.weight, pricePerKg: totals.weight ? round2(totals.revenue / totals.weight) : 0 },
    };
  }

  if (style === "detailed") {
    const lines = list.map((i) =>
      close({
        ...fromInvoice(i),
        number: i.number,
        issueDate: i.issueDate,
        customer: i.customer.name,
        salesRep: i.salesRep.name,
        channel: i.channelName,
      })
    );
    return {
      ...base,
      title: t("Profitability by invoice"),
      columns: translated(DETAILED_COLUMNS, t),
      lines,
      totals: { ...totals, number: t("TOTAL") },
    };
  }

  const g = GROUPINGS[groupingKey];
  const groups = new Map();
  const groupFor = (key, name) => {
    if (!groups.has(key)) groups.set(key, { name, invoices: new Set(), sum: ZERO() });
    return groups.get(key);
  };
  for (const i of list) {
    if (g.byItem) {
      for (const it of i.items) {
        const group = groupFor(g.key(i, it), g.name(i, it, t));
        group.invoices.add(i.id);
        add(group.sum, fromItem(it));
      }
    } else {
      const group = groupFor(g.key(i), g.name(i, null, t));
      group.invoices.add(i.id);
      add(group.sum, fromInvoice(i));
    }
  }
  const lines = [...groups.values()]
    .map((group) => close({ ...group.sum, name: group.name, invoices: group.invoices.size }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    ...base,
    grouping: groupingKey,
    title: t("Profitability by {grouping}", { grouping: t(g.label).toLowerCase() }),
    columns: translated(groupedColumns(g.label), t),
    lines,
    totals: { ...totals, name: t("TOTAL") },
  };
}

// Excel

function workbook(report, t = english) {
  const sheets = [{ name: t("Report"), columns: report.columns, lines: report.lines, totals: report.totals }];
  if (report.summary) {
    const s = report.summary;
    const rows = [
      [t("Sales rep commission"), s.repCommission],
      [t("Manager commission"), s.managerCommission],
      [t("Financing"), s.financing],
      ["ICMS", s.icms],
      ["PIS/COFINS", s.pisCofins],
      // the labels arrive translated from build()
      ...s.deductions.map((d) => [t("Deduction: {name}", { name: d.label }), d.value]),
      [t("Total deductions"), s.totalDeductions],
      [t("Freight"), s.logistics.freight],
      [t("Transfer freight"), s.logistics.transferFreight],
      [t("Unloading"), s.logistics.unloading],
      [t("Palletizing"), s.logistics.palletizing],
      [t("Returns"), s.logistics.returns],
      [t("Daily fee"), s.logistics.dailyFee],
      [t("Other logistics"), s.logistics.other],
      [t("Redelivery"), s.logistics.redelivery],
      [t("Total logistics"), s.logistics.total],
    ];
    sheets.push({
      name: t("Summary"),
      columns: translated(
        [
          { title: "Item", field: "label", type: "text", width: 32 },
          { title: "Amount", field: "value", type: "money", width: 16 },
        ],
        t
      ),
      lines: rows.map(([label, value]) => ({ label, value })),
    });
  }
  return xlsxWriter.write(sheets);
}

// "Profitability by channel" -> profitability-by-channel-2026-12-01-2026-12-16.xlsx.
// Accents are dropped: the name travels in an HTTP header.
const slug = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const fileName = (report) => `${slug(report.title)}-${report.period.start}-${report.period.end}.xlsx`;

module.exports = { build, options, workbook, fileName, GROUPINGS, STATUS_LABELS };
