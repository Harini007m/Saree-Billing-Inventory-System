import { createContext, useContext, useEffect, useState } from "react";
import { apiFetch, restoreSession, setAccessToken } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState(() => localStorage.getItem("sb_lang") || "en");

  useEffect(() => {
    restoreSession()
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .finally(() => setLoading(false));
  }, []);

  function toggleLang() {
    const next = lang === "en" ? "ta" : "en";
    setLang(next);
    localStorage.setItem("sb_lang", next);
  }

  async function login(username, password) {
    const data = await apiFetch(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
      false
    );
    setAccessToken(data.access_token);
    setUser(data.user);
    return data.user;
  }

  async function logout() {
    try {
      await apiFetch("/auth/logout", { method: "POST" }, false);
    } catch {
      // ignore logout network errors
    }
    setAccessToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, lang, toggleLang }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
