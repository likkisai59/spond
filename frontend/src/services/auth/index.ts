import { apiClient } from "@/services/api-client";
import type { DeviceSession, LoginActivityItem } from "@/data";
import type { AuthSession, User } from "@/types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
  accessible_modules: string[];
  role?: string;
  medical_council_id?: string;
  specialization?: string;
  clinic_name?: string;
  invited_by_admin_id?: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface RequestOtpPayload {
  email: string;
}

export interface VerifyOtpPayload {
  email: string;
  otp: string;
}

export interface CompleteSignupPayload {
  signup_token: string;
  full_name: string;
  password: string;
  phone?: string;
  accessible_modules: string[];
  role?: string;
  medical_council_id?: string;
  specialization?: string;
  clinic_name?: string;
  invited_by_admin_id?: string;
}

export interface ResetPasswordPayload {
  token: string;
  new_password: string;
}

export interface RefreshTokenPayload {
  refresh_token: string;
}

export interface LogoutPayload {
  refresh_token: string;
}

export interface AuthService {
  login(payload: LoginPayload): Promise<AuthSession>;
  register(payload: RegisterPayload): Promise<AuthSession>;
  requestOtp(payload: RequestOtpPayload): Promise<void>;
  verifyOtp(payload: VerifyOtpPayload): Promise<{ signup_token: string }>;
  completeSignup(payload: CompleteSignupPayload): Promise<AuthSession>;
  logout(payload: LogoutPayload): Promise<void>;
  forgotPassword(payload: ForgotPasswordPayload): Promise<{ message: string; resetToken?: string | null; reset_token?: string | null }>;
  resetPassword(payload: ResetPasswordPayload): Promise<{ message: string }>;
  refreshToken(payload: RefreshTokenPayload): Promise<AuthSession>;
  getCurrentUser(): Promise<User>;
  changePassword(payload: { current_password: string; new_password: string }): Promise<{ message: string }>;
  getSessions(): Promise<DeviceSession[]>;
  revokeSession(sessionId: string): Promise<void>;
  getLoginActivity(): Promise<LoginActivityItem[]>;
}

const normalizeAuthUser = (rawUser: any): User => {
  const fullName = rawUser?.full_name || rawUser?.name || "";
  const [first, ...rest] = fullName.split(" ");
  const clubName = rawUser?.clubName || rawUser?.club_name || undefined;
  return {
    ...rawUser,
    name: fullName,
    firstName: rawUser?.firstName || first || "User",
    lastName: rawUser?.lastName || rest.join(" ") || "",
    clubName,
    club_name: rawUser?.club_name || rawUser?.clubName || undefined,
    doctorStatus: rawUser?.doctorStatus || rawUser?.doctor_status || null,
    doctor_status: rawUser?.doctor_status || rawUser?.doctorStatus || null,
    medicalCouncilId: rawUser?.medicalCouncilId || rawUser?.medical_council_id || undefined,
    medical_council_id: rawUser?.medical_council_id || rawUser?.medicalCouncilId || undefined,
    specialization: rawUser?.specialization || undefined,
    clinicName: rawUser?.clinicName || rawUser?.clinic_name || undefined,
    clinic_name: rawUser?.clinic_name || rawUser?.clinicName || undefined,
  };
};

export const authService: AuthService = {
  login: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: any }>("/api/v1/auth/login", payload);
    const user = normalizeAuthUser(data.data?.user || {});
    return {
      user,
      accessToken: data.data?.accessToken || data.data?.access_token,
      refreshToken: data.data?.refreshToken || data.data?.refresh_token,
    } as AuthSession;
  },
  register: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: any }>("/api/v1/auth/register", payload);
    const user = normalizeAuthUser(data.data?.user || {});
    return {
      user,
      accessToken: data.data?.accessToken || data.data?.access_token,
      refreshToken: data.data?.refreshToken || data.data?.refresh_token,
    } as AuthSession;
  },
  requestOtp: async (payload) => {
    await apiClient.post("/api/v1/auth/request-otp", payload);
  },
  verifyOtp: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: { signupToken: string } }>("/api/v1/auth/verify-otp", payload);
    return { signup_token: data.data.signupToken };
  },
  completeSignup: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: any }>("/api/v1/auth/complete-signup", payload);
    const user = normalizeAuthUser(data.data?.user || {});
    return {
      user,
      accessToken: data.data?.accessToken || data.data?.access_token,
      refreshToken: data.data?.refreshToken || data.data?.refresh_token,
    } as AuthSession;
  },
  logout: async (payload) => {
    await apiClient.post("/api/v1/auth/logout", payload);
  },
  forgotPassword: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: { message: string; resetToken?: string | null; reset_token?: string | null } }>("/api/v1/auth/forgot-password", payload);
    return data.data;
  },
  resetPassword: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: { message: string } }>("/api/v1/auth/reset-password", payload);
    return data.data;
  },
  refreshToken: async (payload) => {
    const { data } = await apiClient.post<{ status: string; data: any }>("/api/v1/auth/refresh-token", payload);
    const user = normalizeAuthUser(data.data?.user || {});
    return {
      user,
      accessToken: data.data?.accessToken || data.data?.access_token,
      refreshToken: data.data?.refreshToken || data.data?.refresh_token,
    } as AuthSession;
  },
  getCurrentUser: async () => {
    const { data } = await apiClient.get<{ status: string; data: User }>("/api/v1/auth/me");
    return normalizeAuthUser(data.data);
  },
  changePassword: async (payload: { current_password: string; new_password: string }) => {
    const { data } = await apiClient.post<{ status: string; data: { message: string } }>(
      "/api/v1/auth/change-password",
      payload
    );
    return data.data;
  },
  getSessions: async () => {
    const { data } = await apiClient.get<{ status: string; data: DeviceSession[] }>("/api/v1/auth/sessions");
    return data.data;
  },
  revokeSession: async (sessionId: string) => {
    await apiClient.delete(`/api/v1/auth/sessions/${sessionId}`);
  },
  getLoginActivity: async () => {
    const { data } = await apiClient.get<{ status: string; data: LoginActivityItem[] }>("/api/v1/auth/activity");
    return data.data;
  },
};
