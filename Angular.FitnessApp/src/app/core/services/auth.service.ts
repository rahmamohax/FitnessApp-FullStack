import { Injectable, signal, computed, effect, inject, DestroyRef } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { SKIP_AUTH } from '../http-context';
import {
  AuthSession,
  AuthUser,
  ChangePasswordRequest,
  ChangePasswordResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  LoginRequest,
  LoginResponse,
  RefreshTokenResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from '../models/auth.models';

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const parsed: unknown = JSON.parse(jsonPayload);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function readStringClaim(payload: Record<string, unknown> | null, ...keys: string[]): string {
  if (!payload) return '';
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return '';
}

function buildUserFromToken(token: string, profileCompleted: boolean, isPremiumFallback = false): AuthUser {
  const payload = decodeJwtPayload(token);
  const phone = readStringClaim(
    payload,
    'phoneNumber',
    'phone',
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/mobilephone'
  );
  const isPremiumClaim = payload?.['isPremium'];
  return {
    id: readStringClaim(payload, 'sub', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'),
    email: readStringClaim(payload, 'email', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'),
    firstName: readStringClaim(payload, 'firstName'),
    lastName: readStringClaim(payload, 'lastName'),
    phoneNumber: phone || undefined,
    isProfileComplete: profileCompleted,
    isPremium: isPremiumClaim === 'True' || isPremiumClaim === true || isPremiumFallback,
  };
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly STORAGE_KEY = 'super_fitness_auth';
  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private http = inject(HttpClient);
  private router = inject(Router);

  private authState = signal<AuthSession | null>(this.getInitialState());

  readonly currentUser = computed(() => this.authState()?.user ?? null);
  readonly isAuthenticated = computed(() => !!this.authState()?.token);
  readonly isProfileComplete = computed(() => this.currentUser()?.isProfileComplete ?? false);
  readonly isPremium = computed(() => this.currentUser()?.isPremium ?? false);

  constructor() {
    this.syncAcrossTabs();

    // Automatically persist auth state changes to localStorage
    effect(() => {
      const state = this.authState();
      if (typeof window !== 'undefined' && window.localStorage) {
        if (state) {
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
        } else {
          localStorage.removeItem(this.STORAGE_KEY);
        }
      }
    });
  }

  getAccessToken(): string | null {
    return this.authState()?.token ?? null;
  }

  getRefreshToken(): string | null {
    return this.authState()?.refreshToken ?? null;
  }

  /**
   * Another tab that refreshes or logs out rewrites the stored session. Adopt it here, so this
   * tab does not keep using a refresh token that has already been rotated (which the server
   * rejects) and does not stay signed in after a logout elsewhere.
   */
  private syncAcrossTabs(): void {
    if (typeof window === 'undefined') return;

    const onStorage = (event: StorageEvent): void => {
      if (event.key !== this.STORAGE_KEY) return;
      const next = this.parseSession(event.newValue);
      if (next) {
        this.authState.set(next);
      } else if (this.authState()) {
        this.authState.set(null);
        this.router.navigate(['/auth/login']);
      }
    };

    window.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', onStorage));
  }

  private getInitialState(): AuthSession | null {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }

    return this.parseSession(localStorage.getItem(this.STORAGE_KEY));
  }

  private parseSession(saved: string | null): AuthSession | null {
    if (!saved) {
      return null;
    }

    try {
      const session: AuthSession = JSON.parse(saved);
      if (!session || !session.token) {
        return null;
      }
      return session;
    } catch {
      localStorage.removeItem(this.STORAGE_KEY);
      return null;
    }
  }

  private setSession(data: LoginResponse): void {
    const user = buildUserFromToken(data.token, data.profileCompleted, data.isPremium);
    this.authState.set({
      token: data.token,
      refreshToken: data.refreshToken,
      user,
    });
  }

  login(request: LoginRequest): Observable<ApiResponse<LoginResponse>> {
    return this.http.post<ApiResponse<LoginResponse>>(
      `${this.apiUrl}/login`,
      {
        email: request.email,
        password: request.password,
      },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    ).pipe(
      tap(response => {
        if (response.isSuccess && response.data) {
          this.setSession(response.data);
        }
      })
    );
  }

  register(request: RegisterRequest): Observable<ApiResponse<RegisterResponse>> {
    return this.http.post<ApiResponse<RegisterResponse>>(
      `${this.apiUrl}/register`,
      {
        firstName: request.firstName,
        lastName: request.lastName,
        email: request.email,
        phoneNumber: request.phoneNumber,
        password: request.password,
      },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    );
  }

  refreshToken(): Observable<ApiResponse<RefreshTokenResponse>> {
    const currentRefresh = this.getRefreshToken();
    if (!currentRefresh) {
      this.logout();
      return throwError(() => new Error('No refresh token available.'));
    }

    return this.http.post<ApiResponse<RefreshTokenResponse>>(
      `${this.apiUrl}/refresh-token`,
      { refreshToken: currentRefresh },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    ).pipe(
      tap(response => {
        if (response.isSuccess && response.data) {
          const current = this.authState();
          // Rebuild the user from the new token: its claims (e.g. isPremium after an upgrade)
          // may have changed since login. Profile completion is not a token claim, so keep it.
          const user = buildUserFromToken(
            response.data.accessToken,
            current?.user?.isProfileComplete ?? true
          );
          this.authState.set({
            token: response.data.accessToken,
            refreshToken: response.data.refreshToken,
            user,
          });
        }
      })
    );
  }

  forgotPassword(request: ForgotPasswordRequest): Observable<ApiResponse<ForgotPasswordResponse>> {
    return this.http.post<ApiResponse<ForgotPasswordResponse>>(
      `${this.apiUrl}/forgot-password`,
      {
        email: request.email,
      },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    );
  }

  verifyOtp(request: VerifyOtpRequest): Observable<ApiResponse<VerifyOtpResponse>> {
    return this.http.post<ApiResponse<VerifyOtpResponse>>(
      `${this.apiUrl}/verify-otp`,
      {
        email: request.email,
        otp: request.otp,
      },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    );
  }

  resetPassword(request: ResetPasswordRequest): Observable<ApiResponse<ResetPasswordResponse>> {
    return this.http.post<ApiResponse<ResetPasswordResponse>>(
      `${this.apiUrl}/reset-password`,
      {
        resetToken: request.resetToken,
        newPassword: request.newPassword,
        confirmPassword: request.confirmPassword
      },
      { context: new HttpContext().set(SKIP_AUTH, true) }
    );
  }

  changePassword(request: ChangePasswordRequest): Observable<ApiResponse<ChangePasswordResponse>> {
    return this.http.put<ApiResponse<ChangePasswordResponse>>(
      `${this.apiUrl}/change-password`,
      {
        currentPassword: request.currentPassword,
        newPassword: request.newPassword,
        confirmPassword: request.confirmPassword
      }
    );
  }

  completeProfileOnboarding(): Observable<ApiResponse<boolean | void>> {
    return this.http.post<ApiResponse<boolean | void>>(`${this.apiUrl}/complete-profile`, {}).pipe(
      tap(response => {
        if (response.isSuccess) {
          const current = this.authState();
          if (current && current.user) {
            this.authState.set({
              ...current,
              user: {
                ...current.user,
                isProfileComplete: true,
              },
            });
          }
        }
      })
    );
  }

  logout(): void {
    const token = this.getAccessToken();
    if (token) {
      // Sending this session's refresh token ends only this session, not the user's other devices.
      this.http.post<ApiResponse<void>>(`${this.apiUrl}/logout`, { refreshToken: this.getRefreshToken() }).subscribe({
        error: () => {},
      });
    }

    // Always clear state and redirect, even if server call fails
    const previousUserId = this.authState()?.user?.id;
    this.authState.set(null);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem(this.STORAGE_KEY);
      // Remove legacy backend-owned profile/settings cache keys to prevent stale cross-user data
      localStorage.removeItem('super_fitness_profile');
      localStorage.removeItem('super_fitness_settings');
      if (previousUserId) {
        localStorage.removeItem(`super_fitness_phone_${previousUserId}`);
      }
    }
    this.router.navigate(['/auth/login']);
  }
}