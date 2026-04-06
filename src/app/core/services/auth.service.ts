import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, catchError, delay, map, of, tap, throwError, timeout } from 'rxjs';
import { buildApiCandidates, resolveBackendOrigin, shouldRetryWithFallback } from '../config/api-url';
import { USE_MOCK_API } from '../config/api-mode';
import { AuthResponse, LoginRequest, RegisterRequest, User } from '../models/auth.models';

interface JwtPayload {
  sub?: string;
  email?: string;
  roles?: string[];
  name?: string;
  exp?: number;
}

type SessionSource = 'manual' | 'oauth';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly API = '/auth/user';
  private readonly REQUEST_TIMEOUT_MS = 15000;
  private readonly TOKEN_KEY = 'qm_token';
  private readonly USER_KEY = 'qm_user';
  private readonly USER_NAMES_KEY = 'qm_user_names';

  private readonly currentUserSubject = new BehaviorSubject<User | null>(this.loadUser());
  readonly currentUser$ = this.currentUserSubject.asObservable();

  constructor(private readonly http: HttpClient) {}

  register(data: RegisterRequest): Observable<AuthResponse> {
    if (USE_MOCK_API) {
      const res: AuthResponse = {
        accessToken: `mock-token-${Date.now()}`,
        tokenType: 'Bearer',
        expiresIn: 3600,
        email: data.email,
        name: data.name,
      };
      return of(res).pipe(delay(800), tap(() => this.saveName(data.email, data.name)));
    }
    return this.http
      .post<AuthResponse>(this.resolveUrl(`${this.API}/register`), {
        username: data.name,
        email: data.email,
        password: data.password,
        role: 'USER',
      })
      .pipe(
        this.withFallback(`${this.API}/register`, {
          username: data.name,
          email: data.email,
          password: data.password,
          role: 'USER',
        }),
        map((res) => this.normalizeAuthResponse(res, data.email, data.name)),
      )
      .pipe(tap(() => this.saveName(data.email, data.name)));
  }

  login(data: LoginRequest): Observable<AuthResponse> {
    if (USE_MOCK_API) {
      const res: AuthResponse = {
        accessToken: `mock-token-${Date.now()}`,
        tokenType: 'Bearer',
        expiresIn: 3600,
        email: data.email,
      };
      return of(res).pipe(
        delay(500),
        tap((r) => this.saveSession(r, { source: 'manual' }))
      );
    }
    return this.http
      .post<AuthResponse>(this.resolveUrl(`${this.API}/login`), data)
      .pipe(
        this.withFallback(`${this.API}/login`, data),
        map((res) => this.normalizeAuthResponse(res, data.email))
      )
      .pipe(tap((res) => this.saveSession(res, { source: 'manual' })));
  }

  logout(): void {
    this.clearSession();
  }

  getToken(): string | null {
    const token = localStorage.getItem(this.TOKEN_KEY);
    if (!token || token === 'undefined' || token === 'null') {
      return null;
    }

    const payload = this.parseJwtPayload(token);
    const expirySeconds = payload?.exp;
    if (typeof expirySeconds === 'number' && Number.isFinite(expirySeconds)) {
      const isExpired = expirySeconds * 1000 <= Date.now();
      if (isExpired) {
        this.clearSession();
        return null;
      }
    }

    return token;
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  getCurrentUser(): User | null {
    return this.currentUserSubject.value;
  }

  applyOAuthToken(token: string): void {
    const payload = this.parseJwtPayload(token);
    const email = payload?.email || payload?.sub || 'oauth-user@local.test';
    this.saveSession({
      accessToken: token,
      tokenType: 'Bearer',
      expiresIn: 0,
      email,
    }, { source: 'oauth' });
  }

  getGoogleAuthUrl(): string {
    const backendOrigin = resolveBackendOrigin();
    return `${backendOrigin}/oauth2/authorization/google`;
  }

  private saveSession(
    res: AuthResponse,
    options: { source: SessionSource; manualName?: string }
  ): void {
    const token = String(res.accessToken ?? res.token ?? '').trim();
    if (!token) {
      throw new Error('Authentication token missing from API response.');
    }

    localStorage.setItem(this.TOKEN_KEY, token);
    const payload = this.parseJwtPayload(token);
    const email = res.email || payload?.sub || 'user@local.test';
    const role = payload?.roles?.[0]?.replace(/^ROLE_/, '') || 'USER';
    const name = this.resolveDisplayName(email, res, payload, options);

    const user: User = {
      email,
      role,
      name,
    };
    localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    this.currentUserSubject.next(user);
  }

  private normalizeAuthResponse(
    res: AuthResponse,
    email: string,
    name?: string
  ): AuthResponse {
    return {
      accessToken: res.accessToken ?? res.token ?? '',
      token: res.token ?? res.accessToken ?? '',
      tokenType: res.tokenType ?? 'Bearer',
      expiresIn: res.expiresIn ?? 3600,
      email: res.email ?? email,
      name: res.name ?? name,
      message: res.message,
    };
  }

  private resolveDisplayName(
    email: string,
    res: AuthResponse,
    payload: JwtPayload | null,
    options: { source: SessionSource; manualName?: string }
  ): string {
    if (options.source === 'manual') {
      const preferred =
        options.manualName?.trim() || res.name?.trim() || payload?.name?.trim() || this.getSavedName(email);
      if (preferred) {
        this.saveName(email, preferred);
        return preferred;
      }
    }

    return this.toDisplayName(email);
  }

  private parseJwtPayload(token: string): JwtPayload | null {
    const parts = token.split('.');
    if (parts.length < 2) {
      return null;
    }

    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
      return JSON.parse(atob(padded)) as JwtPayload;
    } catch {
      return null;
    }
  }

  private toDisplayName(email: string): string {
    const localPart = email.split('@')[0] || 'user';
    const words = localPart
      .split(/[._-]+/)
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
    return words.join(' ') || 'User';
  }

  private loadUser(): User | null {
    const raw = localStorage.getItem(this.USER_KEY);
    if (!raw) {
      return null;
    }
    try {
      return JSON.parse(raw) as User;
    } catch {
      localStorage.removeItem(this.USER_KEY);
      return null;
    }
  }

  private getSavedName(email: string): string {
    const names = this.loadSavedNames();
    return names[email.trim().toLowerCase()] || '';
  }

  private saveName(email: string, name: string): void {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedName = name.trim();
    if (!normalizedEmail || !normalizedName) {
      return;
    }

    const names = this.loadSavedNames();
    names[normalizedEmail] = normalizedName;
    localStorage.setItem(this.USER_NAMES_KEY, JSON.stringify(names));
  }

  private loadSavedNames(): Record<string, string> {
    const raw = localStorage.getItem(this.USER_NAMES_KEY);
    if (!raw) {
      return {};
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') {
        return {};
      }
      const entries = Object.entries(parsed as Record<string, unknown>).filter(
        ([key, value]) => typeof key === 'string' && typeof value === 'string'
      );
      return entries.reduce<Record<string, string>>((acc, [key, value]) => {
        acc[key] = value as string;
        return acc;
      }, {});
    } catch {
      return {};
    }
  }

  private clearSession(): void {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
    this.currentUserSubject.next(null);
  }

  private resolveUrl(path: string): string {
    return buildApiCandidates(path)[0];
  }

  private withFallback<T>(path: string, body: unknown) {
    const [, fallbackUrl] = buildApiCandidates(path);

    return (source: Observable<T>): Observable<T> =>
      source.pipe(
        timeout(this.REQUEST_TIMEOUT_MS),
        catchError((error) => {
          if (!fallbackUrl || !shouldRetryWithFallback(error)) {
            return throwError(() => error);
          }

          return this.http.post<T>(fallbackUrl, body).pipe(timeout(this.REQUEST_TIMEOUT_MS));
        }),
      );
  }
}
