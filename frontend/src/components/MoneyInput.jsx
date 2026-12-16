import { useState } from "react";
import { locale } from "../lib/i18n";

// Calculator-style amount field: only digits are typed, they fill from the
// right and the field always shows the formatted amount. "-" flips the sign.
export default function MoneyInput({ value, onChange, digits = 2, allowNegative = false, ...rest }) {
  const [negative, setNegative] = useState(value < 0);
  const factor = 10 ** digits;
  const format = new Intl.NumberFormat(locale, { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: digits });
  const magnitude = Math.abs(value);

  // digits enter from the right, so the caret belongs at the end. Selecting
  // the whole field is kept: typing then replaces the amount.
  const caretToEnd = (e) => {
    const { selectionStart, selectionEnd, value: text } = e.target;
    const end = text.length;
    if (selectionStart === 0 && selectionEnd === end) return;
    if (selectionStart !== end) e.target.setSelectionRange(end, end);
  };

  return (
    <input
      {...rest}
      className="input num"
      inputMode="numeric"
      value={(negative && magnitude ? "-" : "") + format.format(magnitude)}
      onSelect={caretToEnd}
      onChange={(e) => {
        // 15 digits is past a trillion: anything longer is a typo
        const digitsTyped = e.target.value.replace(/\D/g, "").slice(0, 15);
        onChange((Number(digitsTyped || 0) / factor) * (negative ? -1 : 1));
      }}
      onKeyDown={(e) => {
        if (allowNegative && (e.key === "-" || e.key === "+")) {
          e.preventDefault();
          const next = e.key === "-" ? !negative : false;
          setNegative(next);
          onChange(magnitude * (next ? -1 : 1));
        }
      }}
    />
  );
}
