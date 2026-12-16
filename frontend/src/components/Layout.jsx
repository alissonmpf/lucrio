import { NavLink, Outlet } from "react-router-dom";
import Logo from "./Logo";
import Icon from "./Icon";
import ThemeToggle from "./ThemeToggle";
import { useSession } from "../lib/session";
import { t } from "../lib/i18n";
import styles from "./Layout.module.css";

const ROLE_LABELS = { admin: t("Admin"), analyst: t("Analyst"), rep: t("Sales rep"), channel: t("Channel manager") };

// Top nav, so the pages keep the full window width for their tables. On phones
// the links move to a second row (CSS only).
export default function Layout() {
  const { user, signOut } = useSession();
  const link = ({ isActive }) => `${styles.navLink} ${isActive ? styles.active : ""}`;

  return (
    <div className={styles.shell}>
      <a className="skip-link" href="#main">{t("Skip to content")}</a>
      <header className={styles.header}>
        <NavLink to="/" className={styles.brand} aria-label={t("Lucrio home")}>
          <Logo size={28} />
        </NavLink>
        <nav className={styles.nav} aria-label={t("Main")}>
          <NavLink to="/" end className={link}>
            <Icon name="invoices" size={18} />
            {t("Invoices")}
          </NavLink>
          <NavLink to="/reports" className={link}>
            <Icon name="reports" size={18} />
            {t("Reports")}
          </NavLink>
          {/* the API refuses these routes too; hiding the link only spares a 403 */}
          {user.canAdjust && (
            <NavLink to="/costs" className={link}>
              <Icon name="costs" size={18} />
              {t("Unit costs")}
            </NavLink>
          )}
        </nav>
        <div className={styles.account}>
          <ThemeToggle className={styles.iconButton} />
          <span className={styles.avatar} aria-hidden="true">{user.name.slice(0, 1)}</span>
          <span className={styles.userText}>
            <strong>{user.name}</strong>
            <span>{ROLE_LABELS[user.role]}</span>
          </span>
          <button type="button" className={styles.iconButton} onClick={signOut} aria-label={t("Sign out")} title={t("Sign out")}>
            <Icon name="signOut" />
          </button>
        </div>
      </header>
      <main id="main" className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
