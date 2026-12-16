const dataset = require("./dataset");

// A sales rep sees the invoices of every code registered under their e-mail:
// someone with two portfolios would otherwise see only half of them.
function withRepCodes(user) {
  if (user.role !== "rep") return { ...user };
  const repCodes = dataset.salesReps.filter((r) => r.email === user.email).map((r) => r.code);
  return { ...user, repCodes };
}

const byId = (id) => {
  const user = dataset.users.find((u) => u.id === Number(id));
  return user ? withRepCodes(user) : null;
};

const all = () => dataset.users.map(withRepCodes);

module.exports = { byId, all };
