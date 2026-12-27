export interface User {
  id: string;
  email: string;
  role?: string;
  roles?: { id: string; name: string; description?: string }[];
  name: string;
  full_name?: string;
  clubName?: string;
  club_name?: string;
  notification_preferences?: Record<string, boolean>;
}

export interface UserProfile {
  id: string;
  email: string;
  role?: string;
  roles?: { id: string; name: string; description?: string }[];
  name: string;
  clubName?: string;
  club_name?: string;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
  notification_preferences?: Record<string, boolean>;
}

export interface TokenPayload {
  access_token: string;
  refresh_token: string;
  role: "client" | "artist" | "venue_owner" | "sports_venue_owner" | "admin";
}
