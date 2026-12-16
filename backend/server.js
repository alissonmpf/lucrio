const express = require("express");
const jwt = require("jsonwebtoken");

const config = require("./config");
const users = require("./repo/users");
const adjustments = require("./repo/adjustments");
const profitability = require("./core/profitability");
const reports = require("./core/reports");
const costService = require("./core/costService");
const UserError = require("./core/userError");
const i18n = require("./lib/i18n");
const { DEDUCTIONS, ADJUSTMENTS } = require("./core/calculation");

// Every route lives under /api, so the client and the API share one origin: Vite
// proxies /api in development and the Worker serves both in production.
const api = express.Router();

// The spreadsheet upload arrives as base64 in JSON; every other route stays small.
const smallJson = express.json({ limit: "100kb" });
const uploadJson = express.json({ limit: "15mb" });
api.use((req, res, next) => (req.path === "/costs/import" ? uploadJson : smallJson)(req, res, next));
api.use((req, res, next) => {
  req.t = i18n.forRequest(req);
  next();
});

// Runs a handler and sends what it returns. UserError becomes a 4xx with its
// message; anything else is our bug: logged, and the client gets a generic
// message that does not leak internals.
const handle = (fn) => async (req, res) => {
  try {
    const result = await fn(req, res);
    if (result !== undefined) res.json(result);
  } catch (error) {
    if (error instanceof UserError) {
      return res.status(error.status).json({ error: req.t(error.message, error.params), kind: error.kind, details: error.details });
    }
    console.error(`${req.method} ${req.path} failed:`, error);
    res.status(500).json({ error: req.t("something went wrong on our side") });
  }
};

const sendFile = (res, buffer, name) => {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.send(buffer);
};

// Auth

// The token carries only the user id. The user is read again on every request,
// so a removed account or a role change takes effect at once.
function authenticate(req, res, next) {
  const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: req.t("session expired, sign in again") });
  }
  const user = users.byId(payload.sub);
  if (!user) return res.status(401).json({ error: req.t("session expired, sign in again") });
  req.user = user;
  next();
}

// The screen hides buttons with canAdjust; this is the check that counts.
const requireAdjust = (req, res, next) =>
  profitability.canAdjust(req.user) ? next() : res.status(403).json({ error: req.t("your profile cannot change values") });

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, channel: u.channel, canAdjust: profitability.canAdjust(u) });

// Demo mode: the sign-in screen lists the fictitious accounts, one per profile.
api.get("/auth/demo-users", (req, res) => res.json(users.all().map(publicUser)));

api.post("/auth/login", (req, res) => {
  const user = users.byId(req.body.userId);
  if (!user) return res.status(400).json({ error: req.t("unknown user") });
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: "8h" });
  res.json({ token, user: publicUser(user) });
});

api.get("/auth/me", authenticate, (req, res) => res.json(publicUser(req.user)));

// Validation

// Dates travel as YYYY-MM-DD, the format of <input type="date">.
function period({ start, end }) {
  const from = costService.validDate(start);
  const to = costService.validDate(end);
  if (from > to) throw new UserError("the start date is after the end date");
  return { start: from, end: to };
}

const INVOICE_ID = /^[\w-]{1,20}$/;
const ADJUSTABLE = new Set([...DEDUCTIONS.map((d) => d.key), ...Object.keys(ADJUSTMENTS)]);

// The deduction names are the only text in an invoice; the rest is data.
const translatedDetail = (invoice, t) => ({
  ...invoice,
  deductions: Object.fromEntries(Object.entries(invoice.deductions).map(([key, d]) => [key, { ...d, label: t(d.label) }])),
});

// Invoices

api.post(
  "/invoices",
  authenticate,
  handle((req) => {
    const { customer, salesRep, channel, status, quote } = req.body;
    const number = String(req.body.number || "").trim() || undefined;
    const { invoices, options } = profitability.list({ ...period(req.body), number, customer, salesRep, channel, status, quote }, req.user);
    return {
      // the list only needs the table columns; the detail is fetched when opened
      invoices: invoices.map(({ items, deductions, dealSheet, ...summary }) => summary),
      options,
      totals: profitability.totals(invoices),
    };
  })
);

api.get(
  "/invoices/:id",
  authenticate,
  handle((req) => {
    const invoice = INVOICE_ID.test(req.params.id) && profitability.detail(req.params.id, req.user);
    if (!invoice) throw new UserError("invoice not found", { status: 404 });
    return translatedDetail(invoice, req.t);
  })
);

api.post(
  "/invoices/:id/adjustments",
  authenticate,
  requireAdjust,
  handle((req) => {
    const { field, value } = req.body;
    const reason = String(req.body.reason || "").trim();
    if (!ADJUSTABLE.has(field)) throw new UserError("field cannot be adjusted: {field}", { params: { field } });
    if (!Number.isFinite(Number(value)) || Math.abs(value) >= 1e9) throw new UserError("enter a valid amount");
    if (ADJUSTMENTS[field] && !reason) throw new UserError("enter the reason for the adjustment");
    // permission does not waive visibility: only invoices the user can see
    if (!INVOICE_ID.test(req.params.id) || !profitability.detail(req.params.id, req.user)) {
      throw new UserError("invoice not found", { status: 404 });
    }
    adjustments.add({ invoice: req.params.id, field, value, reason, user: req.user });
    return translatedDetail(profitability.detail(req.params.id, req.user), req.t);
  })
);

// Reports

api.get("/reports/options", authenticate, (req, res) =>
  res.json({
    styles: [
      { value: "grouped", label: req.t("Grouped"), description: req.t("one line per group") },
      { value: "detailed", label: req.t("Detailed"), description: req.t("one line per invoice") },
      { value: "consolidated", label: req.t("Consolidated"), description: req.t("the whole filter in one sheet") },
    ],
    groupings: Object.entries(reports.GROUPINGS).map(([value, g]) => ({ value, label: req.t(g.label) })),
  })
);

api.post("/reports/filters", authenticate, handle((req) => reports.options(period(req.body), req.user, req.t)));

api.post(
  "/reports/preview",
  authenticate,
  handle((req) => {
    const report = reports.build({ ...req.body, ...period(req.body) }, req.user, req.t);
    // the preview sends only the first lines; the file has all of them
    return { ...report, lines: report.lines.slice(0, 200), totalLines: report.lines.length };
  })
);

api.post(
  "/reports/xlsx",
  authenticate,
  handle((req, res) => {
    const report = reports.build({ ...req.body, ...period(req.body) }, req.user, req.t);
    sendFile(res, reports.workbook(report, req.t), reports.fileName(report));
  })
);

// Costs

// Unit cost is the product cost itself: only profiles that change values see it.
const costs = express.Router();
costs.use(authenticate, requireAdjust);

costs.post("/grid", handle((req) => costService.grid(req.body, req.t)));
costs.get("/periods", handle(() => costService.periods()));
costs.get("/log/:product", handle((req) => costService.productLog(req.params.product)));
costs.post("/edit", handle((req) => costService.edit({ ...req.body, user: req.user })));
costs.post("/periods/delete", handle((req) => costService.deletePeriod({ ...req.body, user: req.user })));
costs.get("/template", handle((req, res) => sendFile(res, costService.template(req.t), req.t("unit-cost-template.xlsx"))));
costs.post(
  "/import",
  handle((req) => {
    const { content, file, start, confirmed } = req.body;
    if (!content) throw new UserError("send the spreadsheet");
    const buffer = Buffer.from(String(content).split(",").pop(), "base64");
    return costService.importSpreadsheet({ content: buffer, file: String(file || "").slice(0, 120), start, confirmed: Boolean(confirmed), user: req.user, t: req.t });
  })
);
api.use("/costs", costs);

const app = express().use("/api", api);

if (require.main === module) {
  app.listen(config.port, () => console.log(`API listening on http://localhost:${config.port}/api`));
}

module.exports = app;
