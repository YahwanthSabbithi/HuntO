"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { User } from "./types";

const TOKEN_KEY = "hunto_token";

type SessionValue = {
  ready: boolean;
  token: string | null;
  user: User | null;
  signIn: (token: string, user: User) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const stored = token ?? (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY));
    if (!stored) {
      setUser(null);
      return;
    }
    const result = await api<User>("/api/v1/auth/me", { token: stored });
    setToken(stored);
    setUser(result.data);
  }, [token]);

  useEffect(() => {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (!stored) {
      queueMicrotask(() => setReady(true));
      return;
    }
    api<User>("/api/v1/auth/me", { token: stored })
      .then((result) => {
        setToken(stored);
        setUser(result.data);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
      })
      .finally(() => setReady(true));
  }, []);

  const signIn = useCallback((nextToken: string, nextUser: User) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const signOut = useCallback(async () => {
    const current = token;
    setToken(null);
    setUser(null);
    localStorage.removeItem(TOKEN_KEY);
    if (current) {
      await api("/api/v1/auth/logout", { method: "POST", token: current }).catch(() => undefined);
    }
  }, [token]);

  const value = useMemo(() => ({ ready, token, user, signIn, signOut, refresh }), [ready, token, user, signIn, signOut, refresh]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("Session is unavailable.");
  return value;
}
