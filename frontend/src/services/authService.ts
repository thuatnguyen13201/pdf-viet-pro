import { apiRequest } from "@/services/apiClient";
import type { AuthTokenData, GuestSessionData, UserProfile } from "@/types";
import type { LoginFormValues, RegisterFormValues } from "@/validators/auth";

export interface UserProfileDetail extends UserProfile {
  verified_at?: string | null;
  last_login_at?: string | null;
  total_jobs: number;
  total_files: number;
  storage_used_bytes: number;
}

export const authService = {
  async register(values: RegisterFormValues): Promise<AuthTokenData> {
    const data = await apiRequest<AuthTokenData>("/auth/register", {
      method: "POST",
      body: JSON.stringify(values),
    });
    if (typeof window !== "undefined") {
      localStorage.setItem("pdfviet_access_token", data.access_token);
    }
    return data;
  },

  async login(values: LoginFormValues): Promise<AuthTokenData> {
    const data = await apiRequest<AuthTokenData>("/auth/login", {
      method: "POST",
      body: JSON.stringify(values),
    });
    if (typeof window !== "undefined") {
      localStorage.setItem("pdfviet_access_token", data.access_token);
    }
    return data;
  },

  async logout(): Promise<void> {
    await apiRequest<{ logged_out: boolean }>("/auth/logout", { method: "POST" });
    if (typeof window !== "undefined") {
      localStorage.removeItem("pdfviet_access_token");
    }
  },

  async getMe(): Promise<UserProfile> {
    return apiRequest<UserProfile>("/auth/me", { method: "GET" });
  },

  async initGuestSession(): Promise<GuestSessionData> {
    const data = await apiRequest<GuestSessionData>("/auth/guest", {
      method: "POST",
    });
    if (typeof window !== "undefined" && data.session_token) {
      localStorage.setItem("pdfviet_guest_token", data.session_token);
    }
    return data;
  },

  async forgotPassword(email: string): Promise<{ requested: boolean }> {
    return apiRequest<{ requested: boolean }>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string): Promise<{ reset: boolean }> {
    return apiRequest<{ reset: boolean }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    });
  },

  async verifyEmail(token: string): Promise<UserProfile> {
    return apiRequest<UserProfile>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  },

  async resendVerification(): Promise<{ sent: boolean }> {
    return apiRequest<{ sent: boolean }>("/auth/resend-verification", {
      method: "POST",
    });
  },

  async getProfileDetail(): Promise<UserProfileDetail> {
    return apiRequest<UserProfileDetail>("/users/me", { method: "GET" });
  },

  async updateProfile(fullName: string): Promise<UserProfileDetail> {
    return apiRequest<UserProfileDetail>("/users/me", {
      method: "PATCH",
      body: JSON.stringify({ full_name: fullName }),
    });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<AuthTokenData> {
    const data = await apiRequest<AuthTokenData>("/users/me/change-password", {
      method: "POST",
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
    if (typeof window !== "undefined") {
      localStorage.setItem("pdfviet_access_token", data.access_token);
    }
    return data;
  },
};
