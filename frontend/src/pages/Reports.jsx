import { useCallback, useEffect, useMemo, useState } from "react";
import { api, download } from "../lib/api";
import { t } from "../lib/i18n";
import { money, number, percent, currentMonth, byType, sign } from "../lib/format";
import MultiSelect, { toOptions } from "../components/MultiSelect";
import Kpis from "../components/Kpis";
import styles from "./page.module.css";
import own from "./Reports.module.css";

// List filters in screen order. Options come from the period, except quote.
const FILTERS = [
  ["customer", t("Customer")],
  ["customerGroup", t("Customer group")],
  ["state", t("State")],
  ["salesRep", t("Sales rep")],
  ["channel", t("Channel")],
  ["family", t("Family")],
  ["product", t("Product")],
  ["origin", t("Origin")],
  ["status", t("Status")],
  ["quote", t("Quote")],
];

const QUOTE_OPTIONS = [
  { value: "yes", label: t("With quote") },
  { value: "no", label: t("Without quote") },
];

const LOGISTICS_PARTS = [
  ["freight", t("Freight")],
  ["transferFreight", t("Transfer freight")],
  ["unloading", t("Unloading")],
  ["palletizing", t("Palletizing")],
  ["returns", t("Returns")],
  ["dailyFee", t("Daily fee")],
  ["other", t("Other")],
  ["redelivery", t("Redelivery")],
];

export default function Reports() {
  const [range, setRange] = useState(currentMonth);
  const [style, setStyle] = useState("grouped");
  const [grouping, setGrouping] = useState("channel");
  const [negativeOnly, setNegativeOnly] = useState(false);
  const [selected, setSelected] = useState({});
  const [meta, setMeta] = useState({ styles: [], groupings: [] });
  const [filterOptions, setFilterOptions] = useState({});
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/reports/options").then(setMeta, (e) => setError(e.message));
  }, []);

  // the filter lists come from the period itself
  useEffect(() => {
    if (!range.start || !range.end) return;
    api("/reports/filters", { body: range }).then(setFilterOptions, (e) => setError(e.message));
  }, [range]);

  const request = useMemo(() => {
    const body = { ...range, style, grouping, negativeOnly };
    for (const [name] of FILTERS) if (selected[name]?.length) body[name] = selected[name];
    return body;
  }, [range, style, grouping, negativeOnly, selected]);

  const generate = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setPreview(await api("/reports/preview", { body: request }));
    } catch (e) {
      setPreview(null);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    generate();
  }, []);

  const exportExcel = async () => {
    setDownloading(true);
    setError("");
    try {
      await download("/reports/xlsx", request);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading(false);
    }
  };

  const options = (name) => (name === "quote" ? QUOTE_OPTIONS : toOptions(filterOptions[name]));
  const totals = preview?.totals;
  const numeric = (c) => c.type !== "text" && c.type !== "date";

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.titleRow}>
          <h1 title={t("Group, detail or consolidate the period, preview it here and export to Excel")}>{t("Reports")}</h1>
          <div className={styles.segmented} role="group" aria-label={t("Report style")}>
            {meta.styles.map((s) => (
              <button key={s.value} type="button" aria-pressed={style === s.value} title={s.description} onClick={() => setStyle(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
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
              { label: t("Invoices"), value: number(preview.invoiceCount, 0) },
            ]}
          />
        )}
      </header>

      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          generate();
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
          <span>{t("Group by")}</span>
          <select
            className="input"
            value={grouping}
            onChange={(e) => setGrouping(e.target.value)}
            disabled={style !== "grouped"}
            title={style !== "grouped" ? t("Only for the Grouped style") : undefined}
          >
            {meta.groupings.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
        </label>
        {FILTERS.map(([name, label]) => (
          <MultiSelect
            key={name}
            label={label}
            options={options(name)}
            value={selected[name] || []}
            onChange={(v) => setSelected((s) => ({ ...s, [name]: v }))}
          />
        ))}
        <div className={styles.filterActions}>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? t("Building…") : t("Generate")}
          </button>
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              setSelected({});
              setNegativeOnly(false);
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
        <div className={styles.toolbarGroup}>
          {preview && <span className="muted">{preview.title}</span>}
          <button type="button" className="btn btn-primary" onClick={exportExcel} disabled={downloading || !preview?.totalLines}>
            {downloading ? t("Preparing…") : t("Export to Excel")}
          </button>
        </div>
      </div>

      {preview?.summary && <ConsolidatedSummary summary={preview.summary} />}

      <div className={`card ${styles.tableCard}`}>
        {loading && !preview ? (
          <p className="empty">{t("Building the report…")}</p>
        ) : !preview || preview.lines.length === 0 ? (
          <p className="empty">{t("No invoices in this period with these filters.")}</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-pin">
              <thead>
                <tr>
                  {preview.columns.map((c) => (
                    <th key={c.field} className={numeric(c) ? "num" : ""}>
                      {c.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.lines.map((line, n) => (
                  <tr key={n}>
                    {preview.columns.map((c) => (
                      <td key={c.field} className={`${numeric(c) ? "num" : ""} ${c.field.startsWith("margin") ? sign(line[c.field]) : ""}`}>
                        {byType(line[c.field], c.type)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  {preview.columns.map((c) => (
                    <td key={c.field} className={numeric(c) ? "num" : ""}>
                      {byType(preview.totals[c.field], c.type)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      {preview && preview.totalLines > preview.lines.length && (
        <p className="muted">
          {t("Showing the first {shown} of {total} lines. The Excel file has all of them.", {
            shown: preview.lines.length,
            total: number(preview.totalLines, 0),
          })}
        </p>
      )}
    </div>
  );
}

// The expense boxes of the consolidated style, summed over every invoice.
function ConsolidatedSummary({ summary: s }) {
  const box = (title, rows, total) => (
    <section className={`card ${own.box}`}>
      <h3>{title}</h3>
      <dl className="kv">
        {rows.map(([label, value]) => (
          <div key={label} className={own.row}>
            <dt>{label}</dt>
            <dd className="num">{money(value)}</dd>
          </div>
        ))}
      </dl>
      <div className={own.total}>
        <span>{t("Total")}</span>
        <span className="num">{money(total)}</span>
      </div>
    </section>
  );
  return (
    <div className={own.summary}>
      {box(t("Commission"), [[t("Sales reps"), s.repCommission], [t("Managers"), s.managerCommission]], s.repCommission + s.managerCommission)}
      {box(t("Taxes and financing"), [["ICMS", s.icms], ["PIS/COFINS", s.pisCofins], [t("Financing"), s.financing]], s.icms + s.pisCofins + s.financing)}
      {box(t("Sales deductions"), s.deductions.filter((d) => d.value !== 0).map((d) => [d.label, d.value]), s.totalDeductions)}
      {box(t("Logistics"), LOGISTICS_PARTS.filter(([k]) => s.logistics[k]).map(([k, label]) => [label, s.logistics[k]]), s.logistics.total)}
    </div>
  );
}
