import { createContext, useContext, useEffect, useState } from "react";
import { api, token } from "./api";

const SessionContext = createContext(null);

// user: undefined while checking the stored token, null when signed out.
export function SessionProvider({ children }) {
  const [user, setUser] = useState(token.get() ? undefined : null);

  useEffect(() => {
    if (token.get()) api("/auth/me").then(setUser, () => setUser(null));
  }, []);

  const signIn = async (userId) => {
    const result = await api("/auth/login", { body: { userId } });
    token.set(result.token);
    setUser(result.user);
  };

  const signOut = () => {
    token.clear();
    setUser(null);
  };

  return <SessionContext.Provider value={{ user, signIn, signOut }}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
