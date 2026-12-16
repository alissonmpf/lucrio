import { useState } from "react";
import Icon from "./Icon";
import { t } from "../lib/i18n";

// index.html sets data-theme before the first paint (saved choice, else the
// system setting); this button flips it and remembers the choice.
export default function ThemeToggle({ className = "" }) {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  const next = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? t("Dark mode") : t("Light mode");

  const toggle = () => {
    document.documentElement.dataset.theme = next;
    localStorage.setItem("lucrio.theme", next);
    setTheme(next);
  };

  return (
    <button type="button" className={className} onClick={toggle} title={label}>
      <Icon name={next === "dark" ? "moon" : "sun"} />
      <span className="visually-hidden">{label}</span>
    </button>
  );
}
