import { useEffect, useId, useRef, useState } from "react";
import { t } from "../lib/i18n";
import styles from "./MultiSelect.module.css";

// API options ({ code, name, count }) -> MultiSelect options.
export const toOptions = (list = []) => list.map((o) => ({ value: o.code, label: o.name, count: o.count }));

// A dropdown of checkboxes. Nothing checked means "All". It stays open while
// the user ticks several boxes.
export default function MultiSelect({ label, options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOutside = (e) => !root.current.contains(e.target) && setOpen(false);
    const closeOnEsc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEsc);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEsc);
    };
  }, [open]);

  const selected = new Set(value);
  const summary =
    value.length === 0
      ? t("All")
      : value.length === 1
        ? options.find((o) => o.value === value[0])?.label || value[0]
        : t("{n} selected", { n: value.length });
  const term = query.trim().toLowerCase();
  const visible = term ? options.filter((o) => o.label.toLowerCase().includes(term)) : options;
  const toggle = (v) => onChange(selected.has(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className={`field ${styles.root}`} ref={root}>
      <span>{label}</span>
      <button
        type="button"
        className={`input ${styles.trigger}`}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${label}: ${summary}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={value.length ? styles.chosen : "muted"}>{summary}</span>
        <span aria-hidden="true" className={styles.caret}>▾</span>
      </button>

      {open && (
        <div className={styles.panel} id={panelId} role="group" aria-label={label}>
          {options.length > 8 && (
            <input
              className="input"
              type="search"
              placeholder={`${t("Search")}…`}
              aria-label={`${t("Search")}: ${label}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          )}
          <div className={styles.list}>
            {visible.map((o) => (
              <label key={o.value} className={styles.option}>
                <input type="checkbox" checked={selected.has(o.value)} onChange={() => toggle(o.value)} />
                <span className={styles.optionLabel}>{o.label}</span>
                {o.count != null && <span className={styles.count}>{o.count}</span>}
              </label>
            ))}
            {visible.length === 0 && <p className={styles.none}>{options.length ? t("No match") : t("Nothing in this period")}</p>}
          </div>
          {value.length > 0 && (
            <button type="button" className={`btn btn-link ${styles.clear}`} onClick={() => onChange([])}>
              {t("Clear selection")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
