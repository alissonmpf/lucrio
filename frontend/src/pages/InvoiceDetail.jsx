import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { t } from "../lib/i18n";
import { money, number, percent, date, dateTime, STATUS_LABELS, sign } from "../lib/format";
import Modal from "../components/Modal";
import Kpis from "../components/Kpis";
import MoneyInput from "../components/MoneyInput";
import styles from "./InvoiceDetail.module.css";

const COGS_HINT = t("Cost of goods sold: kg sold × unit cost per kg in effect on the issue date (Unit costs page)");

// Cost breakdown, in the order it enters the calculation.
const COST_LINES = [
  ["cogs", t("Cost of goods"), COGS_HINT],
  ["freight", t("Freight")],
  ["transferFreight", t("Transfer freight")],
  ["otherLogistics", t("Other logistics")],
  ["commission", t("Commission")],
  ["financing", t("Financing")],
  ["icms", t("ICMS (state VAT)")],
  ["pisCofins", "PIS/COFINS"],
  ["totalDeductions", t("Sales deductions")],
];

// Signed adjustments that add to existing lines (core/calculation.js, ADJUSTMENTS).
const ADJUSTMENT_FIELDS = [
  ["freightAdjustment", t("Freight adjustment"), t("added to freight")],
  ["commercialAdjustment", t("Commercial adjustment"), t("added to the Other deduction")],
];

const ITEM_COLUMNS = [
  { field: "product", title: t("Product"), text: true },
  { field: "quantity", title: t("Qty (kg)") },
  { field: "revenue", title: t("Revenue") },
  { field: "pricePerKg", title: t("Price / kg") },
  { field: "cogs", title: t("COGS"), hint: COGS_HINT },
  { field: "logistics", title: t("Logistics") },
  { field: "deductions", title: t("Deductions") },
  { field: "rest", title: t("Other costs"), hint: t("Commission, financing and taxes") },
  { field: "cost", title: t("Cost") },
  { field: "margin", title: t("Margin") },
  { field: "marginPercent", title: "%" },
];

const ITEM_TOTALS = ["quantity", "revenue", "cogs", "logistics", "deductions", "rest", "cost", "margin"];

export default function InvoiceDetail({ summary, onClose, onAdjusted }) {
  const { user } = useSession();
  // opens with the row already on screen and fills in when the detail arrives
  const [invoice, setInvoice] = useState(summary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [showAllDeductions, setShowAllDeductions] = useState(false);
  const [sort, setSort] = useState({ field: "", desc: false });

  useEffect(() => {
    let active = true;
    api(`/invoices/${summary.id}`)
      .then((data) => active && setInvoice(data))
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [summary.id]);

  const complete = Boolean(invoice.items);
  const negative = invoice.marginPercent < 0;
  const shareOfRevenue = (v) => (invoice.revenue ? (Number(v) / invoice.revenue) * 100 : 0);

  const items = useMemo(() => {
    const list = (invoice.items || []).map((i) => ({
      ...i,
      pricePerKg: i.quantity ? i.revenue / i.quantity : 0,
      rest: i.commission + i.financing + i.icms + i.pisCofins,
    }));
    if (!sort.field) return list;
    const direction = sort.desc ? -1 : 1;
    return list.sort((a, b) =>
      typeof a[sort.field] === "string" ? direction * a[sort.field].localeCompare(b[sort.field]) : direction * (a[sort.field] - b[sort.field])
    );
  }, [invoice.items, sort]);

  const itemTotals = useMemo(() => Object.fromEntries(ITEM_TOTALS.map((f) => [f, items.reduce((t, i) => t + i[f], 0)])), [items]);

  // first click on margin shows the worst items first; elsewhere the largest
  const sortBy = (field) =>
    setSort((s) => ({ field, desc: s.field === field ? !s.desc : !["product", "margin", "marginPercent"].includes(field) }));
  const ariaSort = (field) => (sort.field === field ? (sort.desc ? "descending" : "ascending") : undefined);

  const deductions = Object.entries(invoice.deductions || {});
  const used = deductions.filter(([, d]) => d.value !== 0);
  const visibleDeductions = showAllDeductions ? deductions : used;
  const returnedItems = items.filter((i) => i.returned).length;

  const saved = (updated) => {
    setInvoice(updated);
    onAdjusted(updated);
    setDialog(null);
  };

  return (
    <Modal
      wide
      onClose={onClose}
      title={t("Invoice {number}", { number: invoice.number })}
      subtitle={[
        invoice.customer.name,
        date(invoice.issueDate),
        STATUS_LABELS[invoice.status],
        invoice.quote && (invoice.status === "QUOTE" ? invoice.quote : t("quote {quote}", { quote: invoice.quote })),
        returnedItems > 0 && t("{n} item(s) returned", { n: returnedItems }),
      ]
        .filter(Boolean)
        .join(" · ")}
      headerExtra={
        <div className={styles.headKpis}>
          <Kpis
            compact
            items={[
              {
                label: invoice.contractDiscount > 0 ? t("Revenue (gross)") : t("Revenue"),
                value: money(invoice.revenue),
                hint:
                  invoice.contractDiscount > 0
                    ? t("Includes {amount} of contract discount, charged back as a deduction.", { amount: money(invoice.contractDiscount) })
                    : undefined,
              },
              { label: t("Cost"), value: money(invoice.cost) },
              { label: t("Margin"), value: money(invoice.margin), tone: negative ? "down" : "up" },
              { label: t("Margin %"), value: percent(invoice.marginPercent), tone: negative ? "down" : "up" },
            ]}
          />
        </div>
      }
    >
      {loading && <p className="notice">{t("Loading the full calculation…")}</p>}
      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <div className={styles.body}>
        <div className={styles.side}>
          <section className={`card ${styles.section}`}>
            <h3>{t("The sale")}</h3>
            <dl className="kv">
              <dt>{t("Net weight")}</dt>
              <dd>{number(invoice.netWeight)} kg</dd>
              {invoice.billedWeight !== invoice.netWeight && (
                <>
                  <dt>{t("Shipped weight")}</dt>
                  <dd>{number(invoice.billedWeight)} kg</dd>
                </>
              )}
              <dt>{t("Price per kg")}</dt>
              <dd>{money(invoice.pricePerKg)}</dd>
              <dt>{t("Cost per kg")}</dt>
              <dd>{money(invoice.costPerKg)}</dd>
              <dt>{t("Payment term")}</dt>
              <dd>{t("{n} days", { n: number(invoice.termDays, 0) })}</dd>
              <dt>{t("Sales rep")}</dt>
              <dd>{invoice.salesRep.name}</dd>
              <dt>{t("Channel")}</dt>
              <dd>{invoice.channelName}</dd>
              <dt>{t("Warehouse")}</dt>
              <dd>{invoice.warehouseName}</dd>
            </dl>
          </section>

          <section className={`card ${styles.section}`}>
            <h3>
              {t("Cost breakdown")} <span className="muted">{t("share of revenue")}</span>
            </h3>
            {COST_LINES.map(([field, label, hint]) => (
              <CostLine
                key={field}
                label={label}
                hint={hint}
                value={invoice[field]}
                share={shareOfRevenue(invoice[field])}
                onOpen={field === "otherLogistics" && complete ? () => setDialog({ type: "logistics" }) : undefined}
              />
            ))}
            <CostLine label={t("Total cost")} value={invoice.cost} share={shareOfRevenue(invoice.cost)} total />
            <CostLine label={t("Margin")} value={invoice.margin} share={invoice.marginPercent} total negative={negative} />
          </section>
        </div>

        <div className={styles.main}>
          <section className={`card ${styles.items}`}>
            <h3 className={styles.itemsTitle}>
              {t("Items")} {complete && `(${items.length})`} <span className="muted">{t("select a column title to sort")}</span>
            </h3>
            {!complete ? (
              <p className="empty">{t("Loading the items…")}</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      {ITEM_COLUMNS.map((c) => (
                        <th key={c.field} className={c.text ? "" : "num"} aria-sort={ariaSort(c.field)} title={c.hint}>
                          <button type="button" className="sort-button" onClick={() => sortBy(c.field)}>
                            {c.title}
                            <span aria-hidden="true">{sort.field === c.field ? (sort.desc ? " ▾" : " ▴") : ""}</span>
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.line} className={i.margin < 0 ? styles.negativeRow : ""}>
                        <td>
                          <strong>{i.product}</strong> {i.description}
                          {i.returned && <span className={`badge badge-RETURNED badge-plain ${styles.tag}`}>{t("returned")}</span>}
                          {i.freeGoods && <span className={`badge badge-plain ${styles.tag}`}>{t("free goods")}</span>}
                        </td>
                        <td className="num">
                          {number(i.quantity)}
                          {i.returnedQty > 0 && <span className="muted"> {t("of {n}", { n: number(i.billedQty) })}</span>}
                        </td>
                        <td className="num">{money(i.revenue)}</td>
                        <td className="num">{money(i.pricePerKg)}</td>
                        <td className="num">{money(i.cogs)}</td>
                        <td className="num">{money(i.logistics)}</td>
                        <td className="num">{money(i.deductions)}</td>
                        <td className="num">{money(i.rest)}</td>
                        <td className="num">{money(i.cost)}</td>
                        <td className={`num ${sign(i.margin)}`}>{money(i.margin)}</td>
                        <td className={`num ${sign(i.marginPercent)}`}>{percent(i.marginPercent)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{t("Items total")}</td>
                      <td className="num">{number(itemTotals.quantity)}</td>
                      <td className="num">{money(itemTotals.revenue)}</td>
                      <td className="num">{money(itemTotals.quantity ? itemTotals.revenue / itemTotals.quantity : 0)}</td>
                      <td className="num">{money(itemTotals.cogs)}</td>
                      <td className="num">{money(itemTotals.logistics)}</td>
                      <td className="num">{money(itemTotals.deductions)}</td>
                      <td className="num">{money(itemTotals.rest)}</td>
                      <td className="num">{money(itemTotals.cost)}</td>
                      <td className={`num ${sign(itemTotals.margin)}`}>{money(itemTotals.margin)}</td>
                      <td className="num">{percent(itemTotals.revenue ? (itemTotals.margin / itemTotals.revenue) * 100 : 0)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          <div className={styles.extras}>
            <section className={`card ${styles.section}`}>
              <h3>
                {t("Sales deductions")} <span className="muted">{t("{used} of {total} in use", { used: used.length, total: deductions.length })}</span>
                {complete && (
                  <button type="button" className="btn btn-link" onClick={() => setShowAllDeductions((v) => !v)}>
                    {showAllDeductions ? t("hide zeros") : t("show all")}
                  </button>
                )}
              </h3>
              {!complete && <p className="muted">{t("Loading…")}</p>}
              {complete && visibleDeductions.length === 0 && <p className="muted">{t("No deductions on this invoice.")}</p>}
              {visibleDeductions.map(([key, d]) => (
                <button key={key} type="button" className={styles.lineButton} onClick={() => setDialog({ type: "deduction", key })}>
                  <span>
                    {d.label}
                    <span className="muted">
                      {" · "}
                      {d.manual ? t("manual") : d.rule === "percent" ? t("{percent} of revenue", { percent: percent(d.percent) }) : t("fixed amount")}
                      {d.adjustment !== 0 && ` + ${t("adjustment")}`}
                    </span>
                  </span>
                  <span className="num">{money(d.value)}</span>
                </button>
              ))}
              {complete && (
                <div className={styles.totalLine}>
                  <span>{t("Total deductions")}</span>
                  <span className="num">{money(invoice.totalDeductions)}</span>
                </div>
              )}
            </section>

            {complete && (user.canAdjust || invoice.freightAdjustment || invoice.commercialAdjustment) ? (
              <section className={`card ${styles.section}`}>
                <h3>
                  {t("Adjustments")} <span className="muted">{t("negative lowers the cost")}</span>
                </h3>
                {ADJUSTMENT_FIELDS.map(([field, label, where]) => (
                  <button
                    key={field}
                    type="button"
                    className={styles.lineButton}
                    disabled={!user.canAdjust}
                    onClick={() => setDialog({ type: "adjust", field, label, current: invoice[field] || 0, reasonRequired: true })}
                  >
                    <span>
                      {label}
                      <span className="muted"> · {where}</span>
                    </span>
                    <span className="num">{money(invoice[field] || 0)}</span>
                  </button>
                ))}
              </section>
            ) : null}

            {invoice.audit?.length > 0 && (
              <section className={`card ${styles.section}`}>
                <h3>
                  {t("Change history")} <span className="muted">{invoice.audit.length}</span>
                  <button type="button" className="btn btn-link" onClick={() => setDialog({ type: "audit" })}>
                    {t("view all")}
                  </button>
                </h3>
                <AuditEntry entry={invoice.audit[0]} invoice={invoice} />
              </section>
            )}
          </div>
        </div>
      </div>

      {dialog?.type === "deduction" && (
        <DeductionDialog
          invoice={invoice}
          deductionKey={dialog.key}
          canAdjust={user.canAdjust}
          onClose={() => setDialog(null)}
          onAdjust={(d) =>
            // the commercial adjustment is added again by the calculation, so it stays out of the edited value
            setDialog({ type: "adjust", field: dialog.key, label: d.label, current: d.value - d.adjustment, reasonRequired: false })
          }
        />
      )}
      {dialog?.type === "adjust" && <AdjustDialog invoice={invoice} {...dialog} onClose={() => setDialog(null)} onSaved={saved} />}
      {dialog?.type === "logistics" && <LogisticsDialog invoice={invoice} onClose={() => setDialog(null)} />}
      {dialog?.type === "audit" && (
        <Modal title={t("Change history · invoice {number}", { number: invoice.number })} onClose={() => setDialog(null)}>
          {invoice.audit.map((entry, n) => (
            <AuditEntry key={n} entry={entry} invoice={invoice} />
          ))}
        </Modal>
      )}
    </Modal>
  );
}

// Label, bar sized by the share of revenue, amount and share.
function CostLine({ label, hint, value, share, total, negative, onOpen }) {
  const content = (
    <>
      <span className={styles.costName} title={hint}>
        {label}
        <span className={styles.bar} aria-hidden="true">
          <span className={negative ? styles.barDown : ""} style={{ width: `${Math.min(Math.abs(share), 100)}%` }} />
        </span>
      </span>
      <span className={`num ${negative ? "down" : ""}`}>{money(value)}</span>
      <span className={`num muted ${styles.share}`}>{percent(share)}</span>
    </>
  );
  const className = `${styles.costLine} ${total ? styles.costTotal : ""}`;
  return onOpen ? (
    <button type="button" className={`${className} ${styles.costButton}`} onClick={onOpen} title={t("Show the breakdown")}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

const fieldLabel = (invoice, field) =>
  invoice.deductions?.[field]?.label || ADJUSTMENT_FIELDS.find(([f]) => f === field)?.[1] || field;

function AuditEntry({ entry, invoice }) {
  return (
    <div className={styles.audit}>
      <div>
        {t("{field} set to {value}", { field: <strong>{fieldLabel(invoice, entry.field)}</strong>, value: <strong>{money(entry.value)}</strong> })}
      </div>
      <div className="muted">
        {entry.user} · {dateTime(entry.at)}
      </div>
      {entry.reason && <div>{entry.reason}</div>}
    </div>
  );
}

// Where a deduction comes from: the deal sheet rule, the arithmetic and the
// manual changes. Adjusting is one click away for those who may.
function DeductionDialog({ invoice, deductionKey, canAdjust, onClose, onAdjust }) {
  const d = invoice.deductions[deductionKey];
  const history = (invoice.audit || []).filter((a) => a.field === deductionKey);
  const source = invoice.quote ? t("quote {quote}", { quote: invoice.quote }) : t("the deal sheet");

  return (
    <Modal
      title={d.label}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("Close")}</button>
          {canAdjust && (
            <button type="button" className="btn btn-primary" onClick={() => onAdjust(d)}>
              {t("Adjust value")}
            </button>
          )}
        </>
      }
    >
      <dl className="kv">
        <dt>{t("In use")}</dt>
        <dd>
          <strong>{money(d.value)}</strong> ·{" "}
          {d.manual ? t("entered manually, replacing the {amount} from {source}", { amount: money(d.fromDeal), source }) : t("straight from {source}", { source })}
        </dd>
        <dt>{t("Rule")}</dt>
        <dd>
          {d.rule === "percent" ? (
            <>
              {t("{percent} of revenue", { percent: percent(d.percent) })}: {money(invoice.revenue)} × {percent(d.percent)} = <strong>{money(d.fromDeal)}</strong>
            </>
          ) : (
            t("fixed amount of {amount}, whatever the revenue", { amount: <strong>{money(d.fixed)}</strong> })
          )}
        </dd>
        {d.adjustment !== 0 && (
          <>
            <dt>{t("Commercial adjustment")}</dt>
            <dd>{t("{amount} added on top", { amount: money(d.adjustment) })}</dd>
          </>
        )}
        <dt>{t("Weight")}</dt>
        <dd>
          {t("{percent} of revenue", { percent: percent(invoice.revenue ? (d.value / invoice.revenue) * 100 : 0) })} ·{" "}
          {t("{percent} of all deductions", { percent: percent(invoice.totalDeductions ? (d.value / invoice.totalDeductions) * 100 : 0) })}
        </dd>
        <dt>{t("On the items")}</dt>
        <dd>{t("Split by net weight, together with the other deductions.")}</dd>
      </dl>
      {history.length > 0 && (
        <div className={styles.dialogHistory}>
          <h3>{t("Manual changes")}</h3>
          {history.map((entry, n) => (
            <AuditEntry key={n} entry={entry} invoice={invoice} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function AdjustDialog({ invoice, field, label, current, reasonRequired, onClose, onSaved }) {
  const [value, setValue] = useState(current);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault();
    if (reasonRequired && !reason.trim()) return setError(t("Enter the reason for the adjustment."));
    setSaving(true);
    setError("");
    try {
      onSaved(await api(`/invoices/${invoice.id}/adjustments`, { body: { field, value, reason } }));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={t("Adjust: {field}", { field: label })} subtitle={t("Invoice {number}", { number: invoice.number })} onClose={onClose}>
      <form className={styles.form} onSubmit={save}>
        <label className="field">
          <span>{t("Amount")}</span>
          <MoneyInput value={value} onChange={setValue} allowNegative={reasonRequired} data-autofocus />
          <small className="muted">{reasonRequired ? t("Type digits only; the - key flips the sign.") : t("Type digits only.")}</small>
        </label>
        <label className="field">
          <span>{reasonRequired ? t("Reason") : t("Reason (optional)")}</span>
          <input className="input" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <div className={styles.formActions}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? t("Saving…") : t("Save and recalculate")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// The parts of "Other logistics". The total is what entered the cost: split
// across the items with each part rounded to the cent.
function LogisticsDialog({ invoice, onClose }) {
  const d = invoice.dealSheet;
  const parts = [
    [t("Unloading"), d.unloading],
    [t("Palletizing"), d.palletizing],
    [t("Returns"), d.returns],
    [t("Daily fee"), d.dailyFee],
    [t("Other"), d.other],
    [t("Redelivery"), d.redelivery],
  ];
  const sum = parts.reduce((t, [, v]) => t + (Number(v) || 0), 0);
  return (
    <Modal title={t("Other logistics")} subtitle={invoice.quote ? t("From quote {quote}", { quote: invoice.quote }) : t("From the deal sheet")} onClose={onClose}>
      <table className="table">
        <tbody>
          {parts.map(([label, value]) => (
            <tr key={label} className={value ? "" : "muted"}>
              <td>{label}</td>
              <td className="num">{money(value)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>{t("In the cost")}</td>
            <td className="num">{money(invoice.otherLogistics)}</td>
          </tr>
        </tfoot>
      </table>
      {Math.abs(sum - invoice.otherLogistics) >= 0.005 && (
        <p className="muted">
          {t("The parts add up to {sum}. The cost shows {cost} because the amount is split across the items and each share is rounded to the cent.", {
            sum: money(sum),
            cost: money(invoice.otherLogistics),
          })}
        </p>
      )}
    </Modal>
  );
}
