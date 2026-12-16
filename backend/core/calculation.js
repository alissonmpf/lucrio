// Profitability engine: pure functions, no I/O.
//
// This is the only place where the business rules live. The API, the reports
// and the checks in tools/ all call calculateInvoice().
//
// Items are walked twice: the invoice totals are the sum of the items (returns
// taken out, free goods zeroed), and several costs are then allocated back to
// each item in proportion to those totals.

const round2 = (n) => Number((Number(n) || 0).toFixed(2));
const text = (v) => String(v ?? "").trim();

// Sales deductions agreed in the deal sheet. Each one is either a percentage of
// the invoice revenue or a fixed amount.
const DEDUCTIONS = [
  { key: "merchandising", label: "Merchandising" },
  { key: "anniversary", label: "Store anniversary" },
  { key: "contract", label: "Contract" },
  { key: "logistics", label: "Logistics" },
  { key: "loyalty", label: "Loyalty" },
  { key: "extraDiscount", label: "Extra discount" },
  { key: "productSwap", label: "Product swap" },
  { key: "sellOut", label: "Sell-out" },
  { key: "growthFee", label: "Growth fee" },
  { key: "marketing", label: "Marketing" },
  { key: "other", label: "Other" },
];

// Signed adjustments. They add to an existing line instead of replacing it, so
// the cost per kg of each department stays right.
const ADJUSTMENTS = { freightAdjustment: "Freight adjustment", commercialAdjustment: "Commercial adjustment" };

const SOURCES = { own: "Own production", imported: "Imported", thirdParty: "Third party" };

// Average of the payment terms, truncated: [30, 60, 90] -> 60.
function averageTerm(terms = []) {
  const days = terms.map(Number).filter(Number.isFinite);
  return days.length ? Math.trunc(days.reduce((a, b) => a + b, 0) / days.length) : 0;
}

// Unit cost on a given date. `history` maps product -> [{ start, value }],
// newest first. The newest period that had already started wins, so a product
// missing from a period keeps the previous value.
function costAt(history, product, date) {
  const periods = history.get(text(product));
  return (periods && periods.find((p) => p.start <= date)) || null;
}

// Monthly financing rate on the issue date. Outside every period, the latest
// one applies.
function financingRate(rates, date) {
  const current = rates.find((r) => r.start <= date && r.end >= date);
  return Number((current || rates[rates.length - 1] || {}).percent) || 0;
}

// The order matters: FOB first, then CIF with freight, and only then quote. A
// CIF invoice that also has a quote is treated as CIF.
function invoiceStatus({ freightType, hasFreight, quote, revenue, netWeight }) {
  if (revenue === 0 && netWeight === 0) return "RETURNED";
  if (freightType === "FOB") return "FOB";
  if (hasFreight) return "CIF";
  return quote ? "QUOTE" : "CIF";
}

// input: one invoice from repo/invoices.js
// refs: reference tables from repo/invoices.js (references())
// overrides: manual values { merchandising: 120, freightAdjustment: -50, ... }
function calculateInvoice(input, refs, overrides = {}) {
  const warehouse = refs.warehouses.get(input.warehouse) || { transferPerKg: {} };
  const hasFreight = input.items.some((i) => Number(i.freight) > 0);
  // Without FOB or freight on the items, a quoted invoice takes its freight
  // from the deal sheet instead.
  const quoteMode = input.freightType === "CIF" && !hasFreight && Boolean(input.quote);

  // Pass 1: each item on its own
  //
  // A return happens after delivery, so each cost reacts differently:
  //   billedQty   what left the warehouse; base of costs already incurred
  //               (freight, transfer, logistics), which a return does not undo
  //   quantity    what is left as revenue; base of the selling expenses
  //   costedQty   base of the cost of goods. Only what went back to stock is
  //               taken out; damaged returns are still a cost.
  const base = input.items.map((item) => {
    const billedQty = round2(item.quantity);
    const quantity = round2(billedQty - (Number(item.returnedQty) || 0));
    const costedQty = round2(billedQty - (Number(item.returnedToStockQty) || 0));

    // The invoice leaves net of the contract discount, which is charged back
    // as a deduction. Adding it back keeps it from counting twice (lower
    // revenue plus an expense) and matches what the deal sheet negotiates.
    const revenue = item.freeGoods
      ? 0
      : round2(Number(item.total) + (Number(item.discount) || 0) - (Number(item.returnedTotal) || 0));

    const unitCost = costAt(refs.costHistory, item.product, input.issueDate);

    return {
      source: item,
      billedQty,
      quantity,
      costedQty,
      returnedQty: round2(item.returnedQty),
      discount: item.freeGoods ? 0 : round2(item.discount),
      grossWeight: round2(item.grossWeightPerKg * item.quantity - (Number(item.returnedGrossWeight) || 0)),
      revenue,
      icms: round2(item.icms - (Number(item.returnedIcms) || 0)),
      pisCofins: round2(item.pisCofins - (Number(item.returnedPisCofins) || 0)),
      cogs: round2((unitCost ? unitCost.value : 0) * costedQty),
      transferFreight: billedQty * (Number(warehouse.transferPerKg[item.origin]) || 0),
    };
  });

  const sum = (field) => round2(base.reduce((t, i) => t + i[field], 0));
  const revenue = sum("revenue");
  const netWeight = sum("quantity");
  const billedWeight = sum("billedQty");
  const icms = sum("icms");
  const pisCofins = sum("pisCofins");
  const cogs = sum("cogs");

  // Sales deductions
  const freightAdjustment = round2(overrides.freightAdjustment);
  const commercialAdjustment = round2(overrides.commercialAdjustment);
  const deductions = {};
  for (const { key, label } of DEDUCTIONS) {
    const term = (input.deductions || {})[key] || { mode: "fixed", percent: 0, fixed: 0 };
    const byPercent = term.mode === "percent";
    const fromDeal = byPercent ? round2((revenue * (Number(term.percent) || 0)) / 100) : round2(term.fixed);
    const manual = overrides[key] !== undefined;
    const adjustment = key === "other" ? commercialAdjustment : 0;
    deductions[key] = {
      label,
      value: round2((manual ? round2(overrides[key]) : fromDeal) + adjustment),
      // what the detail screen shows to explain the number
      manual,
      rule: byPercent ? "percent" : "fixed",
      percent: Number(term.percent) || 0,
      fixed: round2(term.fixed),
      fromDeal,
      adjustment,
    };
  }
  const totalDeductions = round2(Object.values(deductions).reduce((t, d) => t + d.value, 0));

  // Deal sheet logistics
  const deal = { unloading: 0, palletizing: 0, returns: 0, dailyFee: 0, other: 0, redelivery: 0, customerFreight: 0, ...input.dealSheet };
  const otherLogistics = deal.unloading + deal.palletizing + deal.returns + deal.dailyFee + deal.other + deal.redelivery;

  // Commission, per item
  // Item revenue x the item's own rate x the person's payroll factor. An item
  // that pays no commission to someone carries a zero rate for them.
  const rep = refs.salesReps.get(input.salesRep);
  const manager = refs.salesReps.get(input.manager);
  const share = (b, person, rate) => (person ? (b.revenue * (Number(rate) || 0)) / 100 * (Number(person.payrollFactor) || 1) : 0);
  const commissions = base.map((b) => ({
    rep: share(b, rep, b.source.commission.rep),
    manager: share(b, manager, b.source.commission.manager),
  }));
  const repCommission = commissions.reduce((t, c) => t + c.rep, 0);
  const managerCommission = commissions.reduce((t, c) => t + c.manager, 0);

  // Financing cost
  // Actual term of the receivables; without them (free goods only), the
  // average of the payment terms.
  const termDays = input.receivableDays != null ? round2(input.receivableDays) : averageTerm(input.paymentTerms);
  const monthlyRate = financingRate(refs.financingRates, input.issueDate);
  const financingCost = (revenue * ((monthlyRate / 30) * termDays)) / 100;

  // Pass 2: allocations, cost and margin per item
  let totalCost = 0;
  let totalFreight = 0;
  let totalTransfer = 0;
  let totalOtherLogistics = 0;

  const items = base.map((b, index) => {
    // Revenue share for selling expenses; delivered share for costs already
    // incurred. On a full return (net weight 0) whatever deduction is left (a
    // fixed amount) goes by the delivered share, or it would vanish.
    const deliveredShare = billedWeight > 0 ? b.billedQty / billedWeight : 0;
    const revenueShare = netWeight > 0 ? b.quantity / netWeight : deliveredShare;

    const itemFinancing = round2(revenueShare * financingCost);
    const itemCommission = round2(commissions[index].rep + commissions[index].manager);
    const itemDeductions = round2(revenueShare * totalDeductions);

    const freightBase = quoteMode ? round2(deliveredShare * deal.customerFreight) : round2(b.source.freight);
    const freight = round2(freightBase + deliveredShare * freightAdjustment);
    const itemOtherLogistics = round2(deliveredShare * otherLogistics);
    const logistics = round2(freight + itemOtherLogistics + b.transferFreight);

    const cost = round2(b.cogs + logistics + itemCommission + itemFinancing + b.icms + b.pisCofins + itemDeductions);
    const margin = round2(b.revenue - cost);

    totalCost += cost;
    totalFreight += freight;
    totalTransfer += b.transferFreight;
    totalOtherLogistics += itemOtherLogistics;

    const product = refs.products.get(b.source.product) || {};
    return {
      line: b.source.line,
      product: b.source.product,
      description: product.description || b.source.product,
      family: product.family || "",
      familyName: refs.families.get(product.family) || "",
      origin: b.source.origin,
      quantity: b.quantity,
      billedQty: b.billedQty,
      returnedQty: b.returnedQty,
      costedQty: b.costedQty,
      grossWeight: b.grossWeight,
      unitPrice: round2(b.source.unitPrice),
      revenue: b.revenue,
      cogs: b.cogs,
      freight,
      transferFreight: round2(b.transferFreight),
      otherLogistics: itemOtherLogistics,
      logistics,
      commission: itemCommission,
      financing: itemFinancing,
      icms: b.icms,
      pisCofins: b.pisCofins,
      deductions: itemDeductions,
      cost,
      margin,
      // capped so a near-zero sale (free goods, settlements) does not blow up the percentage
      marginPercent: b.revenue > 0 ? Math.max(round2((margin / b.revenue) * 100), -100) : -100,
      returned: b.returnedQty > 0,
      freeGoods: Boolean(b.source.freeGoods),
    };
  });

  const cost = round2(totalCost);
  const margin = round2(revenue - cost);
  const customer = refs.customers.get(input.customer) || {};

  return {
    id: input.id,
    branch: input.branch,
    number: input.number,
    series: input.series,
    issueDate: input.issueDate,
    status: invoiceStatus({ freightType: input.freightType, hasFreight, quote: input.quote, revenue, netWeight }),
    customer: {
      code: input.customer,
      name: customer.name || input.customer,
      group: customer.group || "",
      groupName: refs.customerGroups.get(customer.group) || "",
      state: customer.state || "",
    },
    salesRep: { code: input.salesRep, name: rep ? rep.name : "" },
    channel: input.channel,
    channelName: refs.channels.get(input.channel) || input.channel,
    quote: input.quote || "",
    freightType: input.freightType,
    warehouse: input.warehouse,
    warehouseName: warehouse.name || input.warehouse,

    netWeight,
    billedWeight,
    grossWeight: sum("grossWeight"),
    revenue,
    contractDiscount: sum("discount"),
    pricePerKg: netWeight ? round2(revenue / netWeight) : 0,
    termDays,

    cogs,
    icms,
    pisCofins,
    repCommission: round2(repCommission),
    managerCommission: round2(managerCommission),
    commission: round2(repCommission + managerCommission),
    financing: round2(financingCost),
    freight: round2(totalFreight),
    transferFreight: round2(totalTransfer),
    otherLogistics: round2(totalOtherLogistics),
    logistics: round2(totalFreight + totalTransfer + totalOtherLogistics),

    deductions,
    totalDeductions,
    freightAdjustment,
    commercialAdjustment,
    dealSheet: deal,

    cost,
    costPerKg: netWeight ? round2(cost / netWeight) : 0,
    margin,
    marginPercent: revenue ? round2((margin / revenue) * 100) : -100,

    items,
  };
}

module.exports = {
  calculateInvoice,
  round2,
  costAt,
  averageTerm,
  financingRate,
  invoiceStatus,
  DEDUCTIONS,
  ADJUSTMENTS,
  SOURCES,
};
