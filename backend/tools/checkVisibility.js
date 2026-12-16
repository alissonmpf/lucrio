// Checks that each profile sees only what it should, in the list, the detail
// and the reports. Exits with code 1 on any failure.
//   node tools/checkVisibility.js

const assert = require("assert");
const users = require("../repo/users");
const profitability = require("../core/profitability");
const reports = require("../core/reports");
const dataset = require("../repo/dataset");

const range = { start: "2000-01-01", end: "9999-12-31" };
const admin = users.byId(1);
const rep = users.byId(2);
const channelManager = users.byId(3);
const analyst = users.byId(4);

const all = profitability.list(range, admin).invoices;
assert.strictEqual(all.length, dataset.invoices.length, "admin sees every invoice");
assert.strictEqual(profitability.list(range, analyst).invoices.length, all.length, "analyst sees every invoice");

// The rep has two codes under the same e-mail and must see both portfolios.
assert.deepStrictEqual(rep.repCodes.sort(), ["R02", "R07"]);
const repList = profitability.list(range, rep).invoices;
assert.ok(repList.length > 0);
assert.ok(repList.every((i) => rep.repCodes.includes(i.salesRep.code)), "rep sees only own invoices");
assert.strictEqual(repList.length, all.filter((i) => rep.repCodes.includes(i.salesRep.code)).length, "rep sees all own invoices");
assert.ok(new Set(repList.map((i) => i.salesRep.code)).size === 2, "both portfolios show up");

const channelList = profitability.list(range, channelManager).invoices;
assert.ok(channelList.length > 0 && channelList.every((i) => i.channel === "02"), "channel manager sees only channel 02");

// Opening an invoice outside the scope by id behaves as if it did not exist.
const foreign = all.find((i) => !rep.repCodes.includes(i.salesRep.code));
assert.strictEqual(profitability.detail(foreign.id, rep), null, "detail outside scope is hidden");
assert.ok(profitability.detail(repList[0].id, rep), "detail inside scope opens");

// Filter options come from the scoped result: the rep is only offered himself.
const options = profitability.list(range, rep).options;
assert.ok(options.salesRep.every((o) => rep.repCodes.includes(o.code)));

// Reports go through the same scope.
const report = reports.build({ ...range, style: "detailed" }, channelManager);
assert.strictEqual(report.invoiceCount, channelList.length, "report sees what the screen sees");
assert.ok(reports.options(range, channelManager).channel.every((o) => o.code === "02"));

// Only admins may change values.
assert.ok(profitability.canAdjust(admin));
assert.ok(![rep, channelManager, analyst].some(profitability.canAdjust));

console.log("visibility: admin, analyst, rep (two codes) and channel manager ok");
