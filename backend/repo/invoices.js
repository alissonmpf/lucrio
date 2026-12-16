// Invoices and the reference tables the calculation needs.
//
// Reads the in-memory dataset. A database version keeps the same
// signatures and moves the filters below into the query.

const dataset = require("./dataset");
const costs = require("./costs");

const byCode = (list, key = "code") => new Map(list.map((x) => [x[key], x]));
const pairs = (list) => new Map(list);

// Static tables are built once; the cost history changes on every save, so it
// is read on each call.
const staticRefs = {
  channels: pairs(dataset.channels),
  customerGroups: pairs(dataset.customerGroups),
  families: pairs(dataset.families),
  salesReps: byCode(dataset.salesReps),
  warehouses: byCode(dataset.warehouses),
  products: byCode(dataset.products),
  customers: byCode(dataset.customers),
  financingRates: dataset.financingRates,
};

const references = () => ({ ...staticRefs, costHistory: costs.history() });

// Period, number and the user's visibility scope. The scope is applied here,
// in the same place for every route, so no screen can see more than another.
function find({ start, end, number, id, repCodes, channel }) {
  return dataset.invoices.filter(
    (i) =>
      (!id || i.id === id) &&
      (!start || i.issueDate >= start) &&
      (!end || i.issueDate <= end) &&
      (!number || i.number === number) &&
      (!repCodes || repCodes.includes(i.salesRep)) &&
      (!channel || i.channel === channel)
  );
}

module.exports = { find, references };
