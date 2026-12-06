"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { authService } from "@/services/authService";
import type { GuestSessionData, UserProfile } from "@/types";

export interface AuthContextValue {
  user: UserProfile | null;
  guest: GuestSessionData | null;
  loading: boolean;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [guest, setGuest] = useState<GuestSessionData | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const me = await authService.getMe();
      setUser(me);
      setGuest(null);
    } catch {
      setUser(null);
      try {
        const guestSession = await authService.initGuestSession();
        setGuest(guestSession);
      } catch {
        // Backend có thể chưa sẵn sàng khi render tĩnh
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setUser(null);
      try {
        const guestSession = await authService.initGuestSession();
        setGuest(guestSession);
      } catch {
        // Bỏ qua nếu offline
      }
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, guest, loading, setUser, refreshSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useSessionState(): AuthContextValue {
  const ctx = useContext(AuthContext);
  const [fallbackUser, setFallbackUser] = useState<UserProfile | null>(null);

  if (ctx) {
    return ctx;
  }

  return {
    user: fallbackUser,
    guest: null,
    loading: false,
    setUser: setFallbackUser,
    refreshSession: async () => {},
    logout: async () => {
      await authService.logout();
      setFallbackUser(null);
    },
  };
}
