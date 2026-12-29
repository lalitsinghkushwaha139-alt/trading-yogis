import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { client, setAccessToken } from "../lib/apollo";

export type CurrentUser = {
  id: string;
  email: string;
  role: string;
};

type AuthContextValue = {
  user: CurrentUser | null;
  ready: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const apiBase = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

async function authRequest(path: string, body?: unknown) {
  const response = await fetch(apiBase + "/api/auth/" + path, {
    method: "POST",
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.detail || payload.message || payload.error || "Authentication request failed.");
  }
  return payload;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ready, setReady] = useState(false);

  const acceptSession = useCallback(async (payload: { accessToken: string; user: CurrentUser }) => {
    setAccessToken(payload.accessToken);
    setUser(payload.user);
    await client.clearStore();
  }, []);

  useEffect(() => {
    let active = true;
    if (new URLSearchParams(window.location.search).has("resetToken")) {
      setAccessToken(null);
      setUser(null);
      setReady(true);
      return () => { active = false; };
    }
    authRequest("refresh")
      .then(async (payload) => {
        if (active) await acceptSession(payload);
      })
      .catch(() => {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => { active = false; };
  }, [acceptSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const payload = await authRequest("login", { email, password });
    await acceptSession(payload);
  }, [acceptSession]);

  const signUp = useCallback(async (email: string, password: string) => {
    const payload = await authRequest("register", { email, password });
    await acceptSession(payload);
  }, [acceptSession]);

  const requestPasswordReset = useCallback(async (email: string) => {
    await authRequest("password/forgot", { email });
  }, []);

  const resetPassword = useCallback(async (token: string, password: string) => {
    await authRequest("password/reset", { token, password });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await authRequest("logout");
    } finally {
      setAccessToken(null);
      setUser(null);
      await client.clearStore();
    }
  }, []);

  const value = useMemo(() => ({ user, ready, signIn, signUp, requestPasswordReset, resetPassword, signOut }), [user, ready, signIn, signUp, requestPasswordReset, resetPassword, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}