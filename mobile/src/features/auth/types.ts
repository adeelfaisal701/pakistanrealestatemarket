/** Roles defined by the backend (backend/src/modules/users/schemas/user.schema.ts). */
export type BackendRole = 'buyer' | 'agent' | 'admin' | 'technician';

/**
 * Which website sign-in the session started from. The website sends buyers to
 * /buyer from the Real Estate sign-in and to /care from the Property Care
 * sign-in, so the app remembers the entry area to choose the same home.
 */
export type AuthArea = 'real-estate' | 'property-care';

/** `user` from POST /auth/login (backend AuthService.login). */
export interface LoginUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  agencyName?: string;
  city?: string;
  profileComplete?: boolean;
}

export interface LoginResponse {
  user: LoginUser;
  accessToken: string;
}

/** POST /auth/register returns only an acknowledgement message. */
export interface RegisterResponse {
  message: string;
}

/** GET /users/profile: the user document without passwordHash. */
export interface Profile {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  avatarUrl?: string | null;
  agencyName?: string | null;
  agencyAddress?: string | null;
  city?: string | null;
  accountStatus?: string;
}

/** The verified user kept in the session. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: BackendRole;
  avatarUrl?: string | null;
  agencyName?: string | null;
  agencyAddress?: string | null;
  city?: string | null;
  profileComplete: boolean;
}
