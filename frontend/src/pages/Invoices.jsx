import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { t } from "../lib/i18n";
import { money, number, percent, date, currentMonth, STATUS_LABELS, sign } from "../lib/format";
import MultiSelect, { toOptions } from "../components/MultiSelect";
import Kpis from "../components/Kpis";
import InvoiceDetail from "./InvoiceDetail";
import styles from "./page.module.css";

const QUOTE_OPTIONS = [
  { value: "yes", label: t("With quote") },
  { value: "no", label: t("Without quote") },
];

const LIST_FILTERS = [
  ["customer", t("Customer")],
  ["salesRep", t("Sales rep")],
  ["channel", t("Channel")],
  ["status", t("Status")],
];

const NO_FILTERS = { customer: [], salesRep: [], channel: [], status: [], quote: [] };

export default function Invoices() {
  const [range, setRange] = useState(currentMonth);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [open, setOpen] = useState(null);

  // Only the latest request may update the screen: with quick clicks on the
  // filters, a slow answer would overwrite the newer one.
  const latest = useRef(0);

  const search = useCallback(async () => {
    const request = ++latest.current;
    setLoading(true);
    setError("");
    try {
      const data = await api("/invoices", { body: { ...range, number: invoiceNumber.trim(), ...filters } });
      if (request === latest.current) setResult(data);
    } catch (e) {
      if (request === latest.current) {
        setResult(null);
        setError(e.message);
      }
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [range, invoiceNumber, filters]);

  // list filters search right away (their options narrow each other); dates
  // and the number wait for the Search button
  useEffect(() => {
    search();
  }, [filters]);

  const shown = useMemo(
    () => (result ? (negativeOnly ? result.invoices.filter((i) => i.marginPercent < 0) : result.invoices) : []),
    [result, negativeOnly]
  );

  const options = useMemo(() => {
    const o = result?.options || {};
    return {
      customer: toOptions(o.customer),
      salesRep: toOptions(o.salesRep),
      channel: toOptions(o.channel),
      status: toOptions(o.status).map((s) => ({ ...s, label: STATUS_LABELS[s.value] })),
      quote: QUOTE_OPTIONS,
    };
  }, [result]);

  const setFilter = (name) => (value) => setFilters((f) => ({ ...f, [name]: value }));

  // after an adjustment, the row shows the recalculated numbers
  const onAdjusted = (updated) =>
    setResult((r) => ({ ...r, invoices: r.invoices.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)) }));

  const totals = result?.totals;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.titleRow}>
          <h1 title={t("Margin of each invoice after cost of goods, logistics, commissions, financing, taxes and deductions")}>{t("Invoice profitability")}</h1>
        </div>
        {totals && (
          <Kpis
            onBrand
            compact
            items={[
              { label: t("Revenue"), value: money(totals.revenue) },
              { label: t("Cost"), value: money(totals.cost) },
              { label: t("Margin"), value: money(totals.margin), tone: totals.margin < 0 ? "down" : "up" },
              { label: t("Margin %"), value: percent(totals.marginPercent), tone: totals.marginPercent < 0 ? "down" : "up" },
              { label: t("Net weight"), value: `${number(totals.netWeight, 0)} kg` },
              { label: t("Invoices"), value: number(totals.invoices, 0) },
            ]}
          />
        )}
      </header>

      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
      >
        <label className="field">
          <span>{t("Issued from")}</span>
          <input className="input" type="date" required value={range.start} onChange={(e) => setRange((r) => ({ ...r, start: e.target.value }))} />
        </label>
        <label className="field">
          <span>{t("to")}</span>
          <input className="input" type="date" required value={range.end} onChange={(e) => setRange((r) => ({ ...r, end: e.target.value }))} />
        </label>
        <label className="field">
          <span>{t("Invoice number")}</span>
          <input className="input" inputMode="numeric" autoComplete="off" spellCheck={false} placeholder={t("e.g. {example}", { example: 18240 })} value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
        </label>
        {LIST_FILTERS.map(([name, label]) => (
          <MultiSelect key={name} label={label} options={options[name]} value={filters[name]} onChange={setFilter(name)} />
        ))}
        <MultiSelect label={t("Quote")} options={options.quote} value={filters.quote} onChange={setFilter("quote")} />
        <div className={styles.filterActions}>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? t("Searching…") : t("Search")}
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              setInvoiceNumber("");
              setFilters(NO_FILTERS);
            }}
          >
            {t("Clear")}
          </button>
        </div>
      </form>

      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <div className={styles.toolbar}>
        <label className="switch">
          <input type="checkbox" checked={negativeOnly} onChange={(e) => setNegativeOnly(e.target.checked)} />
          {t("Negative margin only")}
        </label>
        <span className="muted" aria-live="polite">
          {loading ? t("Calculating…") : t("{n} invoice(s)", { n: number(shown.length, 0) })}
        </span>
      </div>

      <div className={`card ${styles.tableCard}`}>
        {loading && !result ? (
          <p className="empty">{t("Calculating…")}</p>
        ) : shown.length === 0 ? (
          <p className="empty">{t("No invoices match these filters.")}</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-stack">
              <thead>
                <tr>
                  <th>{t("Status")}</th>
                  <th>{t("Invoice")}</th>
                  <th>{t("Issued")}</th>
                  <th>{t("Customer")}</th>
                  <th>{t("Sales rep")}</th>
                  <th className="num">{t("Revenue")}</th>
                  <th className="num">{t("Cost")}</th>
                  <th className="num">{t("Margin")}</th>
                  <th className="num">{t("Margin %")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id} className="row-link" onClick={() => setOpen(i)}>
                    <td>
                      <span className={`badge badge-${i.status}`}>{STATUS_LABELS[i.status]}</span>
                    </td>
                    <td className="end">
                      {/* the button makes the row reachable by keyboard */}
                      <button type="button" className="btn btn-link" onClick={(e) => {
                          e.stopPropagation();
                          setOpen(i);
                        }}>
                        {i.number}
                      </button>
                    </td>
                    <td className="minor">{date(i.issueDate)}</td>
                    <td className="lead">{i.customer.name}</td>
                    <td className="minor end">{i.salesRep.name}</td>
                    <td data-label={t("Revenue")} className="num">{money(i.revenue)}</td>
                    <td data-label={t("Cost")} className="num">{money(i.cost)}</td>
                    <td data-label={t("Margin")} className={`num ${sign(i.margin)}`}>{money(i.margin)}</td>
                    <td data-label={t("Margin %")} className={`num ${sign(i.marginPercent)}`}>{percent(i.marginPercent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && <InvoiceDetail summary={open} onClose={() => setOpen(null)} onAdjusted={onAdjusted} />}
    </div>
  );
}
