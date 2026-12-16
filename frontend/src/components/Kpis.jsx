import styles from "./Kpis.module.css";

// Row of headline numbers. tone: "up" | "down" | undefined. onBrand styles
// them for the colored band at the top of a page.
export default function Kpis({ items, compact = false, onBrand = false }) {
  return (
    // --count lets a page reserve room for every card on one row (page.module.css, .hero)
    <dl className={`${styles.kpis} ${compact ? styles.compact : ""} ${onBrand ? styles.onBrand : ""}`} style={{ "--count": items.length }}>
      {items.map(({ label, value, tone, hint }) => (
        <div key={label} className={`${styles.kpi} ${tone ? styles[tone] : ""}`} title={hint}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
