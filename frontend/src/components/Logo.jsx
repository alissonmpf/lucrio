import { useId } from "react";

// Lucrio mark: an L whose foot turns into a rising arrow, on a blue-to-cyan
// tile. The same drawing is public/favicon.svg.
export default function Logo({ size = 28 }) {
  // gradient ids must be unique on the page; React's ":r1:" breaks url(#...)
  const id = useId().replace(/:/g, "");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.36 }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}tile`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4f46ff" />
            <stop offset=".5" stopColor="#0052ff" />
            <stop offset="1" stopColor="#00b8ff" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" fill={`url(#${id}tile)`} />
        <path d="M0 9a9 9 0 0 1 9-9h14a9 9 0 0 1 9 9v2C21 15 11 15 0 11z" fill="#fff" opacity=".14" />
        <path d="M10.5 8.5v14h5l8-8.5" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M18.2 13.6l6.3-.9-.9 6.3z" fill="#fff" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      <span style={{ fontWeight: 800, fontSize: size * 0.7, letterSpacing: "-0.035em", color: "var(--ink)" }}>
        Lucr
        <span style={{ background: "linear-gradient(90deg, #0052ff, #00b8ff)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>io</span>
      </span>
    </span>
  );
}
