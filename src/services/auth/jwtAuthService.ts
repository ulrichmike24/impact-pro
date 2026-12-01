export interface JwtAuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  twoFactorEnabled: boolean;
  googleLinked: boolean;
  googleEmail?: string;
  createdAt: string;
}

export interface RegisterJwtResponse {
  requires2FASetup: true;
  setupToken: string;
  qrCodeDataUrl: string;
  otpauthUrl: string;
  manualKey: string;
  recoveryCodes: string[];
  user: JwtAuthUser;
}

export type LoginJwtResponse =
  | {
      requires2FA: true;
      challengeToken: string;
      user: { email: string; firstName: string };
    }
  | {
      requires2FASetup: true;
      setupToken: string;
      qrCodeDataUrl: string;
      otpauthUrl: string;
      manualKey: string;
      user: JwtAuthUser;
    };

export interface JwtSessionResponse {
  token: string;
  user: JwtAuthUser;
}

export type GoogleLoginJwtResponse =
  | JwtSessionResponse
  | {
      requires2FA: true;
      challengeToken: string;
      user: { email: string; firstName: string };
    };

// Held strictly in JS memory (never written to localStorage or sessionStorage)
let inMemoryJwtToken: string | null = null;

export function getJwtToken(): string | null {
  return inMemoryJwtToken;
}

export function setJwtToken(token: string | null): void {
  inMemoryJwtToken = token;
}

export function evaluatePasswordStrength(password: string) {
  const checks = {
    minLength: password.length >= 10 && password.length <= 128,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasDigit: /[0-9]/.test(password),
    hasSpecial: /[^A-Za-z0-9]/.test(password),
  };
  return {
    valid: Object.values(checks).every(Boolean),
    checks,
  };
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryJwtToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryJwtToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `HTTP_${response.status}`);
  }
  return data;
}

export async function registerWithPassword(input: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  termsAccepted: true;
}): Promise<RegisterJwtResponse> {
  return apiRequest<RegisterJwtResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verify2FASetup(input: {
  setupToken: string;
  code: string;
}): Promise<JwtSessionResponse> {
  const res = await apiRequest<JwtSessionResponse>('/api/auth/2fa/verify-setup', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setJwtToken(res.token);
  return res;
}

export async function loginWithPassword(input: {
  email: string;
  password: string;
}): Promise<LoginJwtResponse> {
  return apiRequest<LoginJwtResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function verify2FACode(input: {
  challengeToken: string;
  code: string;
}): Promise<JwtSessionResponse> {
  const res = await apiRequest<JwtSessionResponse>('/api/auth/2fa/verify', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setJwtToken(res.token);
  return res;
}

export async function fetchCurrentJwtUser(): Promise<JwtAuthUser | null> {
  if (!inMemoryJwtToken) return null;
  try {
    const res = await apiRequest<{ user: JwtAuthUser }>('/api/auth/me', {
      method: 'GET',
    });
    return res.user;
  } catch {
    setJwtToken(null);
    return null;
  }
}

export async function linkGoogleToJwtAccount(firebaseIdToken: string): Promise<JwtSessionResponse> {
  const res = await apiRequest<JwtSessionResponse>('/api/auth/link-google', {
    method: 'POST',
    body: JSON.stringify({ firebaseIdToken }),
  });
  setJwtToken(res.token);
  return res;
}

export async function loginWithLinkedGoogle(firebaseIdToken: string): Promise<GoogleLoginJwtResponse> {
  const res = await apiRequest<GoogleLoginJwtResponse>('/api/auth/google-login', {
    method: 'POST',
    body: JSON.stringify({ firebaseIdToken }),
  });
  if ('token' in res) {
    setJwtToken(res.token);
  }
  return res;
}

export async function logoutJwtSession(): Promise<void> {
  const token = inMemoryJwtToken;
  setJwtToken(null);
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // ignore network failure on logout
  }
}
