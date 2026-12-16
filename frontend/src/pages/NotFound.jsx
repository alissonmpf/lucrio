import { Link } from "react-router-dom";
import { t } from "../lib/i18n";

export default function NotFound() {
  return (
    <div className="empty">
      <h1>{t("Page not found")}</h1>
      <p>
        <Link to="/">{t("Back to invoices")}</Link>
      </p>
    </div>
  );
}
