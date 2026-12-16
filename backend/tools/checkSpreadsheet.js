// Checks the .xlsx writer/reader round trip and every rule of the cost import,
// without saving anything. Exits with code 1 on any failure.
//   node tools/checkSpreadsheet.js

const assert = require("assert");
const i18n = require("../lib/i18n");
const xlsxWriter = require("../lib/xlsxWriter");
const { openZip, readFirstSheet } = require("../lib/xlsxReader");
const costService = require("../core/costService");
const costs = require("../repo/costs");

const sheet = (lines, columns = [
  { title: "PRODUCT", field: "product", type: "text" },
  { title: "COST", field: "cost", type: "number" },
]) => xlsxWriter.write([{ name: "COST", columns, lines }]);

// Expects readSpreadsheet to fail with the given kind; returns the error.
function rejects(buffer, kind) {
  try {
    costService.readSpreadsheet(buffer);
  } catch (e) {
    assert.strictEqual(e.kind, kind, `expected "${kind}", got "${e.kind}": ${e.message}`);
    return e;
  }
  assert.fail(`expected a "${kind}" error`);
}

// round trip: what the writer saves, the reader reads back
const rows = readFirstSheet(openZip(sheet([{ product: "P1001", cost: 7400.5 }, { product: "A&B <x>", cost: null }])));
assert.deepStrictEqual(rows[0], ["PRODUCT", "COST"]);
assert.deepStrictEqual(rows[1], ["P1001", 7400.5]);
assert.strictEqual(rows[2][0], "A&B <x>");

// per tonne in, per kg out; costs typed as text in local formats still parse
const asText = [{ title: "PRODUCT", field: "product", type: "text" }, { title: "COST", field: "cost", type: "text" }];
let read = costService.readSpreadsheet(sheet([{ product: "p1001", cost: 7400 }, { product: "P1002", cost: "6.100,50" }], asText));
assert.deepStrictEqual(read.values, [{ product: "P1001", value: 7.4 }, { product: "P1002", value: 6.1005 }]);
assert.deepStrictEqual(read.warnings, []);

// the Portuguese template comes back with PRODUTO and CUSTO
const portuguese = [{ title: "PRODUTO", field: "product", type: "text" }, { title: "CUSTO (R$/t)", field: "cost", type: "number" }];
read = costService.readSpreadsheet(sheet([{ product: "P1001", cost: 7400 }], portuguese));
assert.deepStrictEqual(read.values, [{ product: "P1001", value: 7.4 }]);

// a sheet already per kg is the costly mistake: it must warn, in the language asked for
read = costService.readSpreadsheet(sheet([{ product: "P1001", cost: 7.4 }, { product: "P1002", cost: 6.1 }]));
assert.match(read.warnings[0], /per kg/);
const inPortuguese = i18n.forRequest({ get: () => "pt-BR" });
read = costService.readSpreadsheet(sheet([{ product: "P1001", cost: 7.4 }, { product: "P1002", cost: 6.1 }]), inPortuguese);
assert.match(read.warnings[0], /mediana é 7,40/);

// rows are rejected one by one, with the reason, without sinking the import
read = costService.readSpreadsheet(
  sheet([
    { product: "P1001", cost: 7400 },
    { product: "P1002", cost: 0 },
    { product: "P1003", cost: -1 },
    { product: "P1004", cost: "abc" },
    { product: "P1001", cost: 7500 },
    { product: "", cost: 100 },
  ], asText)
);
assert.strictEqual(read.values.length, 1);
assert.deepStrictEqual(read.rejected.map((r) => r.row), [3, 4, 5, 6, 7]);

// format is detected by content, not by extension
rejects(Buffer.alloc(0), "format");
rejects(Buffer.from("d0cf11e0a1b11ae1", "hex"), "format");
rejects(Buffer.from("%PDF-1.7"), "format");
assert.match(rejects(Buffer.from("PRODUCT;COST\nP1;10"), "format").message, /CSV/);
rejects(Buffer.from("504b0304", "hex"), "format"); // a truncated zip

// header: says which titles it did find
const header = rejects(sheet([{ product: "P1001", cost: 1 }], [{ title: "SKU CODE", field: "product" }, { title: "PRICE", field: "cost" }]), "header");
assert.deepStrictEqual(header.details.found, ["SKU CODE", "PRICE"]);

// no valid row at all
rejects(sheet([{ product: "P1001", cost: 0 }]), "content");

// the preview never saves
const before = JSON.stringify(costs.listPeriods());
const preview = costService.importSpreadsheet({
  content: sheet([{ product: "P1001", cost: 7400 }, { product: "NOPE", cost: 5000 }]),
  file: "test.xlsx",
  start: "2026-06-15",
  confirmed: false,
  user: { name: "check" },
});
assert.strictEqual(preview.preview, true);
assert.deepStrictEqual(preview.unknown, ["NOPE"]);
assert.strictEqual(JSON.stringify(costs.listPeriods()), before);

// dates must be real calendar dates
assert.throws(() => costService.validDate("2026-02-30"));
assert.throws(() => costService.validDate("15/06/2026"));

console.log("spreadsheet: round trip, import rules and preview ok");
