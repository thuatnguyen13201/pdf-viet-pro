"use client";

import { useEffect, useState } from "react";
import { authService } from "@/services/authService";
import type { GuestSessionData, UserProfile } from "@/types";

export function useSessionState() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [guest, setGuest] = useState<GuestSessionData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const me = await authService.getMe();
        if (active) setUser(me);
      } catch {
        try {
          const guestSession = await authService.initGuestSession();
          if (active) setGuest(guestSession);
        } catch {
          // Backend có thể chưa bật khi xem static UI
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return { user, guest, loading, setUser };
}
