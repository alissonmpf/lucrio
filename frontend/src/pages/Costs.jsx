import { useCallback, useEffect, useState } from "react";
import { api, download } from "../lib/api";
import { t } from "../lib/i18n";
import { number, date, dateTime } from "../lib/format";
import Modal from "../components/Modal";
import MoneyInput from "../components/MoneyInput";
import styles from "./page.module.css";
import own from "./Costs.module.css";

const perKg = (v) => `${number(v, 4)}/kg`;

// Where a logged value came from, when the entry has no reason or file name.
const SOURCE_LABELS = { seed: t("Seed data"), spreadsheet: t("Spreadsheet"), manual: t("Manual edit"), "period deleted": t("Period deleted") };

export default function Costs() {
  const [range, setRange] = useState({ from: "", to: "" });
  const [search, setSearch] = useState("");
  const [grid, setGrid] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api("/costs/grid", { body: { ...range, search } });
      setGrid(data);
      // the API picks the default range; show it in the fields
      setRange((r) => (r.from ? r : { from: data.range.from, to: data.range.to }));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [range, search]);

  useEffect(() => {
    load();
  }, []);

  const changed = () => {
    setDialog(null);
    load();
  };

  const downloadTemplate = () => download("/costs/template").catch((e) => setError(e.message));

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.titleRow}>
          <h1 title={t("Cost per kg by effective period. Each period lasts until the day before the next one starts")}>{t("Unit costs")}</h1>
          <div className={styles.toolbarGroup}>
            <button type="button" className="btn btn-ghost" onClick={() => setDialog({ type: "changes" })} disabled={!grid?.recent.length}>
              {t("Latest changes")}
            </button>
            <button type="button" className="btn btn-ghost" onClick={downloadTemplate}>{t("Download template")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setDialog({ type: "periods" })}>{t("Periods")}</button>
            <button type="button" className="btn btn-primary" onClick={() => setDialog({ type: "import" })}>{t("Import spreadsheet")}</button>
          </div>
        </div>
      </header>

      <form
        className={`${styles.filters} ${styles.compact}`}
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <label className="field">
          <span>{t("Periods from")}</span>
          <input className="input" type="date" value={range.from} onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))} />
        </label>
        <label className="field">
          <span>{t("to (blank: no limit)")}</span>
          <input className="input" type="date" value={range.to} onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))} />
        </label>
        <label className={`field ${styles.wideField}`}>
          <span>{t("Product")}</span>
          <input className="input" type="search" autoComplete="off" spellCheck={false} placeholder={t("Code or description…")} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className={styles.filterActions}>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? t("Loading…") : t("Apply")}
          </button>
        </div>
        <p className={`muted ${styles.filterHint}`}>
          {t("Select a value to change it. {inherited} values are inherited from an earlier period.", { inherited: <em>{t("Grey italic")}</em> })}
        </p>
      </form>

      {error && <p className="notice notice-error" role="alert">{error}</p>}

      <div className={`card ${styles.tableCard}`}>
        {!grid ? (
          <p className="empty">{loading ? t("Loading…") : t("The costs could not be loaded.")}</p>
        ) : grid.products.length === 0 ? (
          <p className="empty">{t("No products with a cost in this range.")}</p>
        ) : (
          <div className="table-wrap">
            <table className="table table-pin">
              <thead>
                <tr>
                  <th>{t("Product")}</th>
                  {grid.periods.map((p) => (
                    <th key={p.start} className="num">
                      {date(p.start)}
                      <div className={own.until}>
                        {p.start > grid.today ? t("starts later") : p.end ? t("until {date}", { date: date(p.end) }) : t("current")}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.products.map((row) => (
                  <tr key={row.product}>
                    <td>
                      <button type="button" className="btn btn-link" onClick={() => setDialog({ type: "log", product: row.product, description: row.description })}>
                        {row.product}
                      </button>{" "}
                      {row.description}
                    </td>
                    {grid.periods.map((p) => {
                      const cell = row.values[p.start];
                      if (!cell) return <td key={p.start} className="num muted">–</td>;
                      return (
                        <td key={p.start} className="num">
                          <button
                            type="button"
                            className={`${own.cell} ${cell.inheritedFrom ? own.inherited : ""}`}
                            title={cell.inheritedFrom ? t("Inherited from the period starting {date}", { date: date(cell.inheritedFrom) }) : t("Change this value")}
                            aria-label={t("{product}, period starting {date}: {value}", { product: row.product, date: date(p.start), value: number(cell.value, 4) })}
                            onClick={() => setDialog({ type: "edit", row, period: p, cell })}
                          >
                            {number(cell.value, 4)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {dialog?.type === "edit" && <EditDialog {...dialog} onClose={() => setDialog(null)} onSaved={changed} />}
      {dialog?.type === "log" && <ProductLog {...dialog} onClose={() => setDialog(null)} />}
      {dialog?.type === "changes" && (
        <Modal wide title={t("Latest changes")} subtitle={t("Unit cost edits and imports, newest first")} onClose={() => setDialog(null)}>
          <LogTable entries={grid.recent} withProduct />
        </Modal>
      )}
      {dialog?.type === "import" && <ImportDialog onClose={() => setDialog(null)} onSaved={changed} onTemplate={downloadTemplate} />}
      {dialog?.type === "periods" && <PeriodsDialog onClose={() => setDialog(null)} onChanged={load} />}
    </div>
  );
}

function LogTable({ entries, withProduct }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>{t("When")}</th>
            {withProduct && <th>{t("Product")}</th>}
            <th>{t("Period")}</th>
            <th className="num">{t("From")}</th>
            <th className="num">{t("To")}</th>
            <th>{t("Who")}</th>
            <th>{t("Source / reason")}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((l, n) => (
            <tr key={n}>
              <td>{dateTime(l.at)}</td>
              {withProduct && <td>{l.product}</td>}
              <td>{date(l.start)}</td>
              <td className="num">{l.previous ? number(l.previous, 4) : "–"}</td>
              <td className="num">{l.value ? number(l.value, 4) : t("removed")}</td>
              <td>{l.user}</td>
              <td className="wrap">{l.reason || l.file || SOURCE_LABELS[l.source] || l.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EditDialog({ row, period, cell, onClose, onSaved }) {
  const [value, setValue] = useState(cell.value);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api("/costs/edit", { body: { product: row.product, start: period.start, value, reason } });
      onSaved();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal title={`${row.product} · ${row.description}`} subtitle={t("Period starting {date}", { date: date(period.start) })} onClose={onClose}>
      <form className={own.form} onSubmit={save}>
        {cell.inheritedFrom && (
          <p className="notice">
            {t("This value comes from the period starting {date}. Saving gives the product its own value in this period.", { date: date(cell.inheritedFrom) })}
          </p>
        )}
        <label className="field">
          <span>{t("Cost per kg")}</span>
          <MoneyInput value={value} onChange={setValue} digits={4} data-autofocus />
        </label>
        <label className="field">
          <span>{t("Reason")}</span>
          <input className="input" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <div className={own.actions}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t("Saving…") : t("Save")}</button>
        </div>
      </form>
    </Modal>
  );
}

function ProductLog({ product, description, onClose }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api(`/costs/log/${encodeURIComponent(product)}`).then(setEntries, (e) => setError(e.message));
  }, [product]);

  return (
    <Modal wide title={`${product} · ${description}`} subtitle={t("Every change to this product's cost")} onClose={onClose}>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {entries && (entries.length ? <LogTable entries={entries} /> : <p className="empty">{t("No changes since the seed data was loaded.")}</p>)}
    </Modal>
  );
}

const readAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(t("Could not read the file.")));
    reader.readAsDataURL(file);
  });

// Two steps: send without `confirmed` to get the preview, then confirm.
function ImportDialog({ onClose, onSaved, onTemplate }) {
  const [start, setStart] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);

  const send = async (confirmed) => {
    setBusy(true);
    setFailure(null);
    try {
      const content = await readAsBase64(file);
      const result = await api("/costs/import", { body: { content, file: file.name, start, confirmed } });
      if (confirmed) onSaved();
      else setPreview(result);
    } catch (e) {
      setFailure({ message: e.message, details: e.body?.details });
    } finally {
      setBusy(false);
    }
  };

  const p = preview?.period;
  return (
    <Modal
      title={t("Import unit costs")}
      subtitle={t("Spreadsheet with PRODUCT and COST (per tonne) columns")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-link" onClick={onTemplate}>{t("Download template")}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
          {preview ? (
            <button type="button" className="btn btn-primary" disabled={busy || !preview.applicable} onClick={() => send(true)}>
              {busy ? t("Saving…") : t("Save {n} value(s)", { n: preview.applicable })}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy || !file || !start} onClick={() => send(false)}>
              {busy ? t("Reading…") : t("Preview")}
            </button>
          )}
        </>
      }
    >
      <div className={own.form}>
        <label className="field">
          <span>{t("Valid from")}</span>
          <input className="input" type="date" value={start} onChange={(e) => {
              setStart(e.target.value);
              setPreview(null);
            }} />
        </label>
        <label className="field">
          <span>{t("Spreadsheet (.xlsx)")}</span>
          <input className="input" type="file" accept=".xlsx" onChange={(e) => {
              setFile(e.target.files[0] || null);
              setPreview(null);
            }} />
        </label>

        {failure && (
          <div className="notice notice-error" role="alert">
            <p className={own.tight}>{t("The spreadsheet was not accepted: {reason}", { reason: failure.message })}</p>
            {failure.details?.found?.length > 0 && <p className={own.tight}>{t("Headers found: {list}", { list: failure.details.found.join(", ") })}</p>}
            {failure.details?.rejected?.length > 0 && <RejectedRows rows={failure.details.rejected} total={failure.details.total} />}
          </div>
        )}

        {preview && (
          <>
            <p className="notice">
              {p.replacesItems
                ? t("A period already starts on {date} with {n} product(s): the values in the sheet replace theirs.", { date: date(p.start), n: p.replacesItems })
                : p.endsPrevious
                  ? t("The period starting {previous} will end on the day before {date}.", { previous: date(p.endsPrevious), date: date(p.start) })
                  : t("This will be the first period.")}{" "}
              {p.end ? t("The new values last until {date}.", { date: date(p.end) }) : t("The new values have no end date.")}{" "}
              {p.future ? t("The date is in the future: the values apply once it arrives.") : t("Invoices issued since then are recalculated.")}
            </p>
            {preview.warnings.map((w) => (
              <p key={w} className="notice notice-warn">{w}</p>
            ))}
            <dl className="kv">
              <dt>{t("Rows read")}</dt>
              <dd>{preview.read}</dd>
              <dt>{t("In the catalog")}</dt>
              <dd>{preview.applicable}</dd>
              {preview.unknown.length > 0 && (
                <>
                  <dt>{t("Not in the catalog")}</dt>
                  <dd>{preview.unknown.join(", ")}</dd>
                </>
              )}
            </dl>
            {preview.rejected.length > 0 && <RejectedRows rows={preview.rejected} />}
            {preview.sample.length > 0 && (
              <p className="muted">
                {t("Sample: {list}", { list: preview.sample.map((s) => `${s.product} ${perKg(s.value)}`).join(" · ") })}
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// The API may send only the first rows of a long list, with the full count in total.
function RejectedRows({ rows, total = rows.length }) {
  const shown = Math.min(rows.length, 20);
  return (
    <details className={own.rejected}>
      <summary>
        {total > shown ? t("{total} row(s) skipped, first {shown} listed", { total, shown }) : t("{total} row(s) skipped", { total })}
      </summary>
      <ul>
        {rows.slice(0, 20).map((r) => (
          <li key={r.row}>
            {t("Row {row}", { row: r.row })}
            {r.product && ` (${r.product})`}: {r.reason}
          </li>
        ))}
      </ul>
    </details>
  );
}

function PeriodsDialog({ onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = () => api("/costs/periods").then(setData, (e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  const remove = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/costs/periods/delete", { body: { start: deleting.start, reason } });
      setDeleting(null);
      setReason("");
      await load();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal wide title={t("Effective periods")} subtitle={t("Deleting a period changes the cost of invoices already issued")} onClose={onClose}>
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      {deleting && (
        <form className={`notice notice-warn ${own.deleteForm}`} onSubmit={remove}>
          <p className={own.tight}>
            {t("Delete the period starting {date} ({n} product(s))? Its products fall back to the previous period's values, and the deleted values go to the change log.", {
              date: <strong>{date(deleting.start)}</strong>,
              n: deleting.items,
            })}
          </p>
          <label className="field">
            <span>{t("Reason")}</span>
            <input className="input" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </label>
          <div className={own.actions}>
            <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>{t("Keep it")}</button>
            <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? t("Deleting…") : t("Delete period")}</button>
          </div>
        </form>
      )}
      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t("Starts")}</th>
                <th>{t("Ends")}</th>
                <th className="num">{t("Products")}</th>
                <th>{t("Created by")}</th>
                <th>
                  <span className="visually-hidden">{t("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.periods.map((p) => (
                <tr key={p.start}>
                  <td>
                    {date(p.start)}
                    {p.start > data.today && <span className="badge badge-plain"> {t("future")}</span>}
                  </td>
                  <td>{p.end ? date(p.end) : t("open")}</td>
                  <td className="num">{p.items}</td>
                  <td>
                    {p.source === "seed" ? SOURCE_LABELS.seed : p.createdBy} <span className="muted">· {dateTime(p.createdAt)}</span>
                  </td>
                  <td className="num">
                    <button type="button" className="btn btn-link" onClick={() => setDeleting(p)} aria-label={t("Delete the period starting {date}", { date: date(p.start) })}>
                      {t("Delete")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.events.length > 0 && (
        <>
          <h3 className={own.eventsTitle}>{t("Deleted periods")}</h3>
          {data.events.map((ev, n) => (
            <p key={n} className={own.tight}>
              {t("{date} ({n} products)", { date: date(ev.start), n: ev.items })} · {ev.user}, {dateTime(ev.at)}: {ev.reason}
            </p>
          ))}
        </>
      )}
    </Modal>
  );
}
