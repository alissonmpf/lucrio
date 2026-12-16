import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./styles.css";

import { SessionProvider, useSession } from "./lib/session";
import { t } from "./lib/i18n";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Invoices from "./pages/Invoices";
import Reports from "./pages/Reports";
import Costs from "./pages/Costs";
import NotFound from "./pages/NotFound";

function RequireUser({ children }) {
  const { user } = useSession();
  if (user === undefined) return <p className="empty">{t("Loading…")}</p>;
  return user ? children : <Navigate to="/login" replace />;
}

// The API enforces the same rule; this only spares other profiles a broken page.
function RequireAdjust({ children }) {
  return useSession().user.canAdjust ? children : <Navigate to="/" replace />;
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <SessionProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            element={
              <RequireUser>
                <Layout />
              </RequireUser>
            }
          >
            <Route path="/" element={<Invoices />} />
            <Route path="/reports" element={<Reports />} />
            <Route
              path="/costs"
              element={
                <RequireAdjust>
                  <Costs />
                </RequireAdjust>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  </StrictMode>
);
