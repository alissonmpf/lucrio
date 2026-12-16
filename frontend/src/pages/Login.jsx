import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { LANGUAGES, lang, setLang, t } from "../lib/i18n";
import styles from "./Login.module.css";

const PROFILE_NOTES = {
  admin: t("Sees every invoice and can adjust values and unit costs."),
  analyst: t("Sees every invoice, read only."),
  rep: t("Sees only their own invoices, across both of their portfolios."),
  channel: t("Sees only the Wholesale channel."),
};

export default function Login() {
  const { user, signIn } = useSession();
  const [accounts, setAccounts] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    api("/auth/demo-users").then(setAccounts, (e) => setError(e.message));
  }, []);

  if (user) return <Navigate to="/" replace />;

  const enter = async (id) => {
    setBusy(id);
    setError("");
    try {
      await signIn(id);
    } catch (e) {
      setError(e.message);
      setBusy(null);
    }
  };

  return (
    <div className={styles.screen}>
      <section className={styles.brand}>
        <Logo size={44} />
        <div>
          <h1>{t("See the margin of every invoice.")}</h1>
          <p>{t("Revenue, cost of goods, freight, commissions, taxes and sales deductions, calculated live for each invoice and item.")}</p>
        </div>
        <p className={styles.small}>{t("All companies, people and amounts in this demo are fictitious.")}</p>
      </section>

      <section className={styles.panel} aria-labelledby="signin-title">
        <div className={styles.tools}>
          {/* changing the language reloads the page: see lib/i18n.js */}
          <div className={styles.languages} role="group" aria-label={t("Language")}>
            {LANGUAGES.map((l) => (
              <button key={l.code} type="button" lang={l.code} title={l.name} aria-pressed={l.code === lang} onClick={() => l.code !== lang && setLang(l.code)}>
                {l.label}
              </button>
            ))}
          </div>
          <ThemeToggle className={styles.theme} />
        </div>
        <h2 id="signin-title">{t("Sign in")}</h2>
        <p className="muted">{t("Pick a demo account. Each profile sees a different slice of the data.")}</p>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <ul className={styles.accounts}>
          {accounts.map((a) => (
            <li key={a.id}>
              <button type="button" className={styles.account} onClick={() => enter(a.id)} disabled={busy !== null}>
                <span className={styles.avatar} aria-hidden="true">{a.name.slice(0, 1)}</span>
                <span className={styles.accountText}>
                  <strong>{a.name}</strong>
                  <span>{PROFILE_NOTES[a.role]}</span>
                </span>
                <span className={styles.arrow} aria-hidden="true">{busy === a.id ? "…" : "→"}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
