// Checks the calculation engine: a hand-built invoice with known numbers, then
// consistency rules over the whole dataset. Exits with code 1 on any failure.
//   node tools/checkCalculation.js

const assert = require("assert");
const { calculateInvoice, costAt, averageTerm, round2 } = require("../core/calculation");
const invoices = require("../repo/invoices");

const refs = {
  channels: new Map([["01", "Retail"]]),
  customerGroups: new Map(),
  families: new Map([["VEG", "Vegetables"]]),
  products: new Map([["A", { description: "Product A", family: "VEG" }], ["B", { description: "Product B", family: "VEG" }]]),
  customers: new Map([["C1", { name: "Test customer", group: "000", state: "SP" }]]),
  salesReps: new Map([["R1", { name: "Rep", payrollFactor: 1.2 }], ["M1", { name: "Manager", payrollFactor: 1 }]]),
  warehouses: new Map([["W", { name: "Test DC", transferPerKg: { own: 0.1 } }]]),
  financingRates: [{ start: "2000-01-01", end: "9999-12-31", percent: 1.5 }],
  costHistory: new Map([
    ["A", [{ start: "2026-02-01", value: 6 }, { start: "2026-01-01", value: 5 }]],
    ["B", [{ start: "2026-01-01", value: 3 }]],
  ]),
};

const item = (over) => ({
  line: "01", product: "A", origin: "own", quantity: 100, unitPrice: 10, total: 1000, discount: 0, freeGoods: false,
  grossWeightPerKg: 1, returnedQty: 0, returnedToStockQty: 0, returnedTotal: 0, returnedGrossWeight: 0,
  icms: 180, returnedIcms: 0, pisCofins: 92.5, returnedPisCofins: 0, freight: 0, commission: { rep: 3, manager: 0 }, ...over,
});

const invoice = (over) => ({
  id: "T-1", branch: "01", number: "1", series: "1", issueDate: "2026-01-15", customer: "C1", channel: "01",
  salesRep: "R1", manager: "M1", quote: "", freightType: "CIF", warehouse: "W", paymentTerms: [30], receivableDays: null,
  deductions: {}, dealSheet: {}, items: [item()], ...over,
});

// Known numbers

// One item, 100 kg at 10/kg, cost 5/kg, 30 days at 1.5% a month, 3% commission
// with a 1.2 payroll factor, transfer freight 0.10/kg.
let r = calculateInvoice(invoice(), refs);
assert.strictEqual(r.revenue, 1000);
assert.strictEqual(r.cogs, 500);
assert.strictEqual(r.financing, 15); // 1000 x 1.5% / 30 x 30 days
assert.strictEqual(r.commission, 36); // 1000 x 3% x 1.2
assert.strictEqual(r.transferFreight, 10);
assert.strictEqual(r.cost, round2(500 + 10 + 36 + 15 + 180 + 92.5));
assert.strictEqual(r.margin, round2(1000 - r.cost));
assert.strictEqual(r.status, "CIF");

// the cost period follows the issue date
assert.strictEqual(calculateInvoice(invoice({ issueDate: "2026-02-10" }), refs).cogs, 600);
assert.strictEqual(costAt(refs.costHistory, "A", "2025-12-31"), null);
assert.strictEqual(averageTerm([30, 60, 90]), 60);
assert.strictEqual(averageTerm([21, 28, 35, 40]), 31); // 31.0, truncated

// A return of 40 kg, 30 of them back to stock: revenue drops by 40 kg, the
// cost of goods by 30 kg only, and transfer freight stays on the 100 kg shipped.
r = calculateInvoice(invoice({ items: [item({ returnedQty: 40, returnedToStockQty: 30, returnedTotal: 400, returnedIcms: 72, returnedPisCofins: 37 })] }), refs);
assert.strictEqual(r.revenue, 600);
assert.strictEqual(r.netWeight, 60);
assert.strictEqual(r.cogs, 350);
assert.strictEqual(r.transferFreight, 10);
assert.strictEqual(r.icms, 108);

// The contract discount goes back into revenue (it is charged as a deduction).
r = calculateInvoice(invoice({ items: [item({ total: 960, discount: 40 })] }), refs);
assert.strictEqual(r.revenue, 1000);
assert.strictEqual(r.contractDiscount, 40);

// Free goods have no revenue but still cost.
r = calculateInvoice(invoice({ items: [item(), item({ line: "02", product: "B", freeGoods: true })] }), refs);
assert.strictEqual(r.revenue, 1000);
assert.strictEqual(r.items[1].revenue, 0);
assert.strictEqual(r.items[1].cogs, 300);
assert.strictEqual(r.items[1].marginPercent, -100);

// Deductions: percent of revenue, fixed amount, a manual override that wins
// over the deal sheet, and the commercial adjustment added to "other".
r = calculateInvoice(
  invoice({ quote: "Q1", deductions: { merchandising: { mode: "percent", percent: 2 }, loyalty: { mode: "fixed", fixed: 50 }, other: { mode: "fixed", fixed: 10 } } }),
  refs,
  { loyalty: 70, commercialAdjustment: -5 }
);
assert.strictEqual(r.deductions.merchandising.value, 20);
assert.strictEqual(r.deductions.loyalty.value, 70);
assert.strictEqual(r.deductions.loyalty.fromDeal, 50);
assert.strictEqual(r.deductions.other.value, 5);
assert.strictEqual(r.totalDeductions, 95);

// Quote without freight on the items: freight comes from the deal sheet, split
// by shipped weight, plus the signed freight adjustment.
r = calculateInvoice(
  invoice({ quote: "Q1", dealSheet: { customerFreight: 90, unloading: 30 }, items: [item(), item({ line: "02", product: "B", quantity: 50, total: 500 })] }),
  refs,
  { freightAdjustment: -15 }
);
assert.strictEqual(r.status, "QUOTE");
assert.strictEqual(r.items[0].freight, 50); // 2/3 of (90 - 15)
assert.strictEqual(r.items[1].freight, 25);
assert.strictEqual(r.otherLogistics, 30);

// Status precedence: FOB first; a full return beats everything.
assert.strictEqual(calculateInvoice(invoice({ freightType: "FOB", quote: "Q1" }), refs).status, "FOB");
r = calculateInvoice(invoice({ items: [item({ returnedQty: 100, returnedToStockQty: 100, returnedTotal: 1000 })] }), refs);
assert.strictEqual(r.status, "RETURNED");
assert.strictEqual(r.marginPercent, -100);

// Consistency, whole dataset

// Every invoice total must equal the sum of its items. Each item is rounded
// to the cent, so the allowed gap grows with the item count.
const dataset = require("../repo/dataset");
const realRefs = invoices.references();
const failures = [];
for (const input of dataset.invoices) {
  const inv = calculateInvoice(input, realRefs);
  const slack = 0.01 * inv.items.length + 0.001;
  const sum = (f) => inv.items.reduce((t, i) => t + i[f], 0);
  for (const [total, field] of [["revenue", "revenue"], ["cost", "cost"], ["cogs", "cogs"], ["freight", "freight"], ["commission", "commission"], ["financing", "financing"], ["totalDeductions", "deductions"]]) {
    if (Math.abs(inv[total] - sum(field)) > slack) failures.push(`${inv.number}: ${total} ${inv[total]} vs items ${round2(sum(field))}`);
  }
  const parts = inv.cogs + inv.logistics + inv.commission + inv.financing + inv.icms + inv.pisCofins + inv.totalDeductions;
  if (Math.abs(inv.cost - parts) > slack) failures.push(`${inv.number}: cost ${inv.cost} vs parts ${round2(parts)}`);
  if (Math.abs(inv.margin - (inv.revenue - inv.cost)) > 0.005) failures.push(`${inv.number}: margin does not close`);
}

if (failures.length) {
  console.error(`${failures.length} consistency failure(s), worst first:\n  ${failures.slice(0, 10).join("\n  ")}`);
  process.exit(1);
}
console.log(`calculation: known cases ok, ${dataset.invoices.length} invoices consistent`);
