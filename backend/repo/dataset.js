// Fictitious dataset, generated once when the API starts.
//
// Every company, person, product and amount here is made up. A seeded random
// generator keeps the data identical between restarts; dates are relative to
// today, so the default period (current month) always has invoices.

const SEED = 7741;
const MONTHS_OF_HISTORY = 5;

// mulberry32: small, fast and good enough for demo data
function generator(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = generator(SEED);
const between = (min, max) => min + random() * (max - min);
const integer = (min, max) => Math.floor(between(min, max + 1));
const pick = (list) => list[Math.floor(random() * list.length)];
const chance = (p) => random() < p;
const money = (n) => Math.round(n * 100) / 100;

const pad = (n, size = 2) => String(n).padStart(size, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Reference data

const channels = [
  ["01", "Retail"],
  ["02", "Wholesale"],
  ["03", "Food service"],
  ["04", "Key accounts"],
  ["05", "E-commerce"],
];

const customerGroups = [
  ["G01", "Sunrise Markets"],
  ["G02", "Harbor Wholesale Network"],
  ["G03", "Greenleaf Co-op"],
  ["G04", "Metro Food Partners"],
  ["000", "Independent"],
];

const families = [
  ["VEG", "Vegetables"],
  ["FRU", "Fruits"],
  ["POT", "Potatoes"],
  ["MEA", "Ready meals"],
  ["SEA", "Seafood"],
];

// payrollFactor: payroll charges on top of the commission (1 = none)
// Bruno Lima has two codes, one per portfolio; he must see the invoices of both.
const salesReps = [
  { code: "R01", name: "Helena Prado", email: "helena.prado@example.com", payrollFactor: 1.2 },
  { code: "R02", name: "Bruno Lima", email: "bruno.lima@example.com", payrollFactor: 1 },
  { code: "R03", name: "Rafael Couto", email: "rafael.couto@example.com", payrollFactor: 1.2 },
  { code: "R04", name: "Marina Alves", email: "marina.alves@example.com", payrollFactor: 1 },
  { code: "R05", name: "Tiago Fontes", email: "tiago.fontes@example.com", payrollFactor: 1.2 },
  { code: "R06", name: "Lucia Ramos", email: "lucia.ramos@example.com", payrollFactor: 1 },
  { code: "R07", name: "Bruno Lima", email: "bruno.lima@example.com", payrollFactor: 1 },
  { code: "M01", name: "Paulo Nery", email: "paulo.nery@example.com", payrollFactor: 1.35 },
  { code: "M02", name: "Sofia Castro", email: "sofia.castro@example.com", payrollFactor: 1.35 },
];

// which manager earns the override commission in each channel
const MANAGER_OF_CHANNEL = { "01": "M01", "02": "M01", "03": "M02", "04": "M02", "05": "M01" };

const warehouses = [
  { code: "W1", name: "Central DC", transferPerKg: { own: 0.12, imported: 0.31, thirdParty: 0.2 } },
  { code: "W2", name: "North DC", transferPerKg: { own: 0.18, imported: 0.27, thirdParty: 0.24 } },
  { code: "W3", name: "South cold store", transferPerKg: { own: 0.15, imported: 0.35, thirdParty: 0.22 } },
];

// [code, description, family, origin, kg per box, boxes per pallet, cost per kg]
const PRODUCTS = [
  ["P1001", "Broccoli florets 1 kg", "VEG", "own", 10, 80, 7.4],
  ["P1002", "Green peas 2 kg", "VEG", "own", 12, 70, 5.9],
  ["P1003", "Mixed vegetables 1 kg", "VEG", "own", 10, 80, 6.3],
  ["P1004", "Sweet corn 2 kg", "VEG", "thirdParty", 12, 70, 5.2],
  ["P1005", "Spinach leaves 500 g", "VEG", "own", 6, 120, 9.8],
  ["P1006", "Cauliflower florets 1 kg", "VEG", "imported", 10, 80, 8.1],
  ["P1007", "Green beans 2 kg", "VEG", "imported", 12, 70, 6.7],
  ["P2001", "Strawberries 1 kg", "FRU", "imported", 10, 80, 12.9],
  ["P2002", "Mango cubes 1 kg", "FRU", "thirdParty", 10, 80, 11.4],
  ["P2003", "Mixed berries 500 g", "FRU", "imported", 6, 120, 21.5],
  ["P2004", "Acerola pulp 1 kg", "FRU", "own", 12, 70, 6.1],
  ["P2005", "Passion fruit pulp 1 kg", "FRU", "own", 12, 70, 8.9],
  ["P3001", "Straight-cut fries 2.5 kg", "POT", "imported", 15, 60, 6.8],
  ["P3002", "Crinkle-cut fries 2.5 kg", "POT", "imported", 15, 60, 7.1],
  ["P3003", "Potato wedges 2 kg", "POT", "thirdParty", 12, 70, 7.9],
  ["P3004", "Hash browns 1.5 kg", "POT", "own", 12, 70, 8.6],
  ["P4001", "Vegetable lasagna 600 g", "MEA", "own", 6, 120, 15.2],
  ["P4002", "Chicken stroganoff 500 g", "MEA", "own", 6, 120, 17.8],
  ["P4003", "Cheese bread 1 kg", "MEA", "own", 10, 80, 13.5],
  ["P4004", "Spinach quiche 400 g", "MEA", "thirdParty", 4, 150, 19.4],
  ["P5001", "Shrimp, peeled 400 g", "SEA", "imported", 4, 150, 48.5],
  ["P5002", "Hake fillet 1 kg", "SEA", "imported", 10, 80, 22.3],
  ["P5003", "Breaded fish sticks 1 kg", "SEA", "thirdParty", 10, 80, 16.7],
];

const products = PRODUCTS.map(([code, description, family, origin, kgPerBox, boxesPerPallet, costPerKg]) => ({
  code,
  description,
  family,
  origin,
  kgPerBox,
  boxesPerPallet,
  costPerKg,
  // list price leaves room for taxes (~25%) and a mid-teens margin
  pricePerKg: money(costPerKg / between(0.5, 0.57)),
  grossWeightPerKg: money(between(1.03, 1.08)),
}));

const STATES = ["SP", "SP", "SP", "RJ", "MG", "PR", "SC", "RS", "BA", "PE", "GO", "DF", "CE", "ES"];
// state VAT (ICMS) by destination, simplified
const icmsRate = (state) => (state === "SP" ? 0.18 : ["RJ", "MG", "PR", "SC", "RS"].includes(state) ? 0.12 : 0.07);
const freightPerKg = (state) => (state === "SP" ? 0.22 : ["RJ", "MG", "PR"].includes(state) ? 0.38 : 0.61);

const CUSTOMER_NAMES = [
  "Bluebird Market", "Corner Basket", "Daily Fresh Grocers", "Elm Street Foods", "Fair Price Store",
  "Golden Harvest Deli", "Hilltop Supermarket", "Island Pantry", "Juniper Foods", "Kettle & Co",
  "Lakeside Provisions", "Maple Grove Market", "Northgate Grocers", "Oakwood Mart", "Pine Valley Foods",
  "Quayside Kitchen", "Riverbend Bistro", "Saffron Restaurant Group", "Tidewater Catering", "Union Square Cafe Supply",
  "Valley View Wholesale", "Westfield Distributors", "Yellowstone Traders", "Zenith Food Hall", "Amber Coast Hotels",
  "Birchwood School Meals", "Cedar Point Foods", "Driftwood Diner Chain", "Evergreen Online Grocer", "Foxglove Fresh Box",
  "Granite Street Market", "Harborview Hospitals Catering", "Ironbridge Cash & Carry", "Jasper Grocers", "Kingsway Foods",
  "Larkspur Pantry", "Meadowbrook Market", "Nimbus Delivery Kitchen",
];

const REPS_BY_CHANNEL = { "01": ["R01", "R02", "R06"], "02": ["R02", "R03", "R07"], "03": ["R04", "R05"], "04": ["R01", "R03"], "05": ["R06", "R07"] };

const customers = CUSTOMER_NAMES.map((name, i) => {
  const channel = pick(channels)[0];
  return {
    code: `C${pad(i + 1, 4)}`,
    name,
    channel,
    group: chance(0.55) ? pick(customerGroups.slice(0, 4))[0] : "000",
    state: pick(STATES),
    salesRep: pick(REPS_BY_CHANNEL[channel]),
    // bigger accounts order more often
    weight: chance(0.25) ? 4 : 1,
  };
});

// Unit costs

function firstOfMonth(offset) {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth() + offset, 1);
}

// One period at the start of every month, a mid-month correction and one that
// starts next month. Later periods carry only part of the products: the rest
// keep the previous value, which the cost screen shows as inherited.
function costPeriods() {
  const periods = [];
  const current = new Map(products.map((p) => [p.code, p.costPerKg]));

  const add = (date, share) => {
    const values = [];
    for (const p of products) {
      if (periods.length > 0 && !chance(share)) continue;
      const next = money(current.get(p.code) * between(0.96, 1.05));
      current.set(p.code, next);
      values.push({ product: p.code, value: next });
    }
    periods.push({ start: isoDate(date), values });
  };

  for (let m = -MONTHS_OF_HISTORY; m <= 0; m++) add(firstOfMonth(m), 0.6);
  add(new Date(firstOfMonth(-1).getFullYear(), firstOfMonth(-1).getMonth(), 16), 0.25);
  add(firstOfMonth(1), 0.3);
  return periods.sort((a, b) => a.start.localeCompare(b.start));
}

// Invoices

const PAYMENT_TERMS = [[0], [28], [30, 60], [30, 60, 90], [21, 28, 35]];

function deductionTerms() {
  const terms = {};
  const keys = ["merchandising", "anniversary", "contract", "logistics", "loyalty", "marketing", "growthFee", "sellOut"];
  for (let n = integer(1, 4); n > 0; n--) {
    terms[pick(keys)] = chance(0.65)
      ? { mode: "percent", percent: money(between(0.5, 3)), fixed: 0 }
      : { mode: "fixed", percent: 0, fixed: money(between(80, 1200)) };
  }
  return terms;
}

function invoiceItems(customer, fullReturn) {
  const chosen = new Set();
  const count = integer(1, 6);
  const items = [];
  while (items.length < count) {
    const product = pick(products);
    if (chosen.has(product.code)) continue;
    chosen.add(product.code);

    const quantity = product.kgPerBox * integer(5, 160);
    const unitPrice = money(product.pricePerKg * between(0.92, 1.08));
    const gross = money(quantity * unitPrice);
    const discount = customer.group !== "000" && chance(0.3) ? money(gross * between(0.02, 0.04)) : 0;
    const total = money(gross - discount);

    const returnedQty = fullReturn ? quantity : chance(0.06) ? product.kgPerBox * integer(1, Math.max(1, quantity / product.kgPerBox / 2)) : 0;
    const returnedShare = returnedQty / quantity;
    const icms = money(total * icmsRate(customer.state));
    const pisCofins = money(total * 0.0925);

    items.push({
      line: pad(items.length + 1),
      product: product.code,
      origin: product.origin,
      quantity,
      unitPrice,
      total,
      discount,
      freeGoods: chance(0.04),
      grossWeightPerKg: product.grossWeightPerKg,
      returnedQty,
      // most returns go back to stock; the rest were damaged and are lost
      returnedToStockQty: returnedQty && chance(0.7) ? returnedQty : 0,
      returnedTotal: money((total + discount) * returnedShare),
      returnedGrossWeight: money(returnedQty * product.grossWeightPerKg),
      icms,
      returnedIcms: money(icms * returnedShare),
      pisCofins,
      returnedPisCofins: money(pisCofins * returnedShare),
      freight: 0,
      commission: { rep: pick([2, 2.5, 3, 3, 4]), manager: chance(0.8) ? 0.5 : 0 },
    });
  }
  return items;
}

function invoices() {
  const weighted = customers.flatMap((c) => Array(c.weight).fill(c));
  const list = [];
  const today = new Date();
  let number = 18200;

  for (let day = firstOfMonth(-MONTHS_OF_HISTORY); day <= today; day.setDate(day.getDate() + 1)) {
    if (day.getDay() === 0 || day.getDay() === 6) continue;
    for (let n = integer(4, 8); n > 0; n--) {
      const customer = pick(weighted);
      const freightType = chance(0.18) ? "FOB" : "CIF";
      const quote = chance(0.55) ? `Q${pad(integer(1, 9999), 5)}` : "";
      // a quoted CIF invoice may have no freight on the items: it comes from the deal sheet
      const freightFromDeal = freightType === "CIF" && quote && chance(0.4);
      const items = invoiceItems(customer, chance(0.015));

      if (freightType === "CIF" && !freightFromDeal) {
        for (const i of items) i.freight = money(i.quantity * freightPerKg(customer.state));
      }

      const weight = items.reduce((t, i) => t + i.quantity, 0);
      const terms = pick(PAYMENT_TERMS);
      number++;
      list.push({
        id: `01-${number}-1`,
        branch: "01",
        number: String(number),
        series: "1",
        issueDate: isoDate(day),
        customer: customer.code,
        channel: customer.channel,
        salesRep: customer.salesRep,
        manager: MANAGER_OF_CHANNEL[customer.channel],
        quote,
        freightType,
        warehouse: pick(warehouses).code,
        paymentTerms: terms,
        receivableDays: items.every((i) => i.freeGoods) ? null : terms[terms.length - 1] === 0 ? 0 : integer(terms[0], terms[terms.length - 1]),
        deductions: quote ? deductionTerms() : {},
        dealSheet: quote
          ? {
              unloading: chance(0.5) ? money(between(80, 400)) : 0,
              palletizing: chance(0.35) ? money(between(50, 300)) : 0,
              dailyFee: chance(0.08) ? money(between(150, 600)) : 0,
              other: chance(0.06) ? money(between(50, 500)) : 0,
              redelivery: chance(0.05) ? money(between(100, 800)) : 0,
              customerFreight: freightFromDeal ? money(weight * freightPerKg(customer.state)) : 0,
            }
          : {},
        items,
      });
    }
  }
  return list;
}

// Users

// Demo accounts, one per profile. Visibility rules live in core/profitability.js.
const users = [
  { id: 1, name: "Ana Torres", email: "ana.torres@example.com", role: "admin" },
  { id: 2, name: "Bruno Lima", email: "bruno.lima@example.com", role: "rep" },
  { id: 3, name: "Carla Mendes", email: "carla.mendes@example.com", role: "channel", channel: "02" },
  { id: 4, name: "Diego Rocha", email: "diego.rocha@example.com", role: "analyst" },
];

const financingRates = [
  { start: "2000-01-01", end: isoDate(new Date(firstOfMonth(-4) - 86400000)), percent: 1.6 },
  { start: isoDate(firstOfMonth(-4)), end: "9999-12-31", percent: 1.9 },
];

module.exports = {
  channels,
  customerGroups,
  families,
  salesReps,
  warehouses,
  products,
  customers,
  financingRates,
  users,
  costPeriods: costPeriods(),
  invoices: invoices(),
};
