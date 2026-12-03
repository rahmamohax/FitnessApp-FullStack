import { Injectable, signal, computed, inject, effect } from '@angular/core';
import {
  UserProfile,
  UpdateProfileRequest,
  UserSettings,
  UpdateSettingsRequest,
  ViewProfileResponse,
  UpdateProfileResponse,
  UploadProfilePictureResponse,
  ViewSettingsResponse,
  UpdateBackendSettingsRequest,
  UpdateSettingsResponse
} from '../models/profile.models';
import { ChangePasswordRequest, ChangePasswordResponse } from '../models/auth.models';
import {
  ActivityLevel,
  FitnessGoal,
  Gender,
  SubmitFitnessStatsRequest
} from '../models/fce.models';
import { FceService } from './fce.service';
import { ApiResponse } from '../models/api-response.model';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { catchError, finalize, forkJoin, map, Observable, of, shareReplay, switchMap, tap, throwError } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class ProfileService {
  private readonly apiUrl = `${environment.apiUrl}`;
  private readonly SOUND_PREF_KEY = 'super_fitness_sound_effects';

  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private fceService = inject(FceService);

  private profileSignal = signal<UserProfile>(this.createDefaultProfile());
  private settingsSignal = signal<UserSettings>(this.createDefaultSettings());
  private loadedForUserId: string | null = null;
  private inFlightProfile$: Observable<UserProfile> | null = null;
  private inFlightSettings$: Observable<UserSettings> | null = null;

  readonly profile = this.profileSignal.asReadonly();
  readonly settings = this.settingsSignal.asReadonly();

  readonly fullName = computed(() => {
    const p = this.profileSignal();
    return `${p.firstName} ${p.lastName}`.trim();
  });

  constructor() {
    // Clean up legacy localStorage keys that cached full backend-owned profile/settings
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem('super_fitness_profile');
      localStorage.removeItem('super_fitness_settings');
    }

    // Reset in-memory backend state whenever the authenticated user changes or logs out
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.loadedForUserId !== userId) {
        this.loadedForUserId = null;
        this.inFlightProfile$ = null;
        this.inFlightSettings$ = null;
        this.profileSignal.set(this.createDefaultProfile());
        this.settingsSignal.set(this.createDefaultSettings());
      }
    });
  }

  private getPhoneCacheKey(userId: string): string {
    return `super_fitness_phone_${userId}`;
  }

  private readCachedPhone(userId: string): string {
    if (!userId || typeof window === 'undefined' || !window.localStorage) {
      return '';
    }
    return localStorage.getItem(this.getPhoneCacheKey(userId)) || '';
  }

  private saveCachedPhone(userId: string, phoneNumber: string): void {
    if (!userId || !phoneNumber || typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    localStorage.setItem(this.getPhoneCacheKey(userId), phoneNumber);
  }

  private readSoundEffectsPref(): boolean {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const saved = localStorage.getItem(this.SOUND_PREF_KEY);
    return saved === null ? true : saved === 'true';
  }

  private saveSoundEffectsPref(enabled: boolean): void {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(this.SOUND_PREF_KEY, String(enabled));
    }
  }

  private createDefaultProfile(): UserProfile {
    const currentUser = this.authService.currentUser();
    const userId = currentUser?.id || '';

    return {
      userId,
      firstName: currentUser?.firstName || '',
      lastName: currentUser?.lastName || '',
      email: currentUser?.email || '',
      phoneNumber: currentUser?.phoneNumber || this.readCachedPhone(userId),
      profilePictureUrl: '',
      age: 0,
      gender: Gender.None,
      weight: 0,
      targetWeight: 0,
      height: 0,
      goal: FitnessGoal.None,
      activityLevel: ActivityLevel.None,
      membershipTier: currentUser?.isPremium ? 'Pro' : 'Free',
      joinedDate: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    };
  }

  private createDefaultSettings(): UserSettings {
    return {
      notificationsEnabled: true,
      workoutReminders: true,
      mealReminders: true,
      units: 'metric',
      theme: 'dark',
      language: 'English (US)',
      soundEffects: this.readSoundEffectsPref()
    };
  }

  loadProfile(forceRefresh = false): Observable<UserProfile> {
    const userId = this.authService.currentUser()?.id;
    if (!userId) {
      return of(this.profileSignal());
    }

    if (!forceRefresh && this.inFlightProfile$) {
      return this.inFlightProfile$;
    }

    const request$ = forkJoin({
      profileRes: this.http.get<ApiResponse<ViewProfileResponse>>(`${this.apiUrl}/profile`),
      statsRes: this.fceService.getStats(userId).pipe(catchError(() => of(null))),
      metricsRes: this.fceService.getMetrics(userId).pipe(catchError(() => of(null))),
    }).pipe(
      map(({ profileRes, statsRes, metricsRes }) => {
        const p = profileRes.data;
        const s = statsRes?.data;
        const m = metricsRes?.data;
        const authUser = this.authService.currentUser();
        const currentProfile = this.profileSignal();

        const effectiveWeight = s?.weight ?? p?.fceProfile?.weight ?? currentProfile.weight ?? 0;
        const effectiveHeight = s?.height ?? p?.fceProfile?.height ?? currentProfile.height ?? 0;
        const recordedDate = s?.recordedAt;
        const resolvedPhone =
          currentProfile.phoneNumber ||
          authUser?.phoneNumber ||
          this.readCachedPhone(userId);

        const updated: UserProfile = {
          userId: p?.userId?.toString() || userId,
          firstName: p?.firstName || authUser?.firstName || currentProfile.firstName || '',
          lastName: p?.lastName || authUser?.lastName || currentProfile.lastName || '',
          email: authUser?.email || currentProfile.email || '',
          phoneNumber: resolvedPhone,
          profilePictureUrl: p?.profilePictureUrl || '',
          age: s?.age ?? currentProfile.age ?? 0,
          gender: (s?.gender as Gender) ?? currentProfile.gender ?? Gender.None,
          weight: effectiveWeight,
          height: effectiveHeight,
          targetWeight: effectiveWeight ? Math.round(effectiveWeight * 0.95) : 0,
          goal: s?.goal ?? currentProfile.goal,
          activityLevel: s?.activityLevel ?? currentProfile.activityLevel,
          metrics: m ? {
            bmr: Math.round(m.bmr),
            tdee: Math.round(m.tdee),
            calorieTarget: Math.round(m.calorieTarget),
            bmi: effectiveWeight && effectiveHeight ? Math.round((effectiveWeight / Math.pow(effectiveHeight / 100, 2)) * 10) / 10 : 0,
            bmiCategory: m.status || 'Normal',
          } : currentProfile.metrics,
          membershipTier: authUser?.isPremium ? 'Pro' : (currentProfile.membershipTier || 'Free'),
          joinedDate: recordedDate
            ? new Date(recordedDate).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
            : (currentProfile.joinedDate || new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })),
          progressStatistics: p?.progressStatistics,
        };

        this.loadedForUserId = userId;
        this.profileSignal.set(updated);
        return updated;
      }),
      finalize(() => {
        this.inFlightProfile$ = null;
      }),
      shareReplay(1)
    );

    this.inFlightProfile$ = request$;
    return request$;
  }

  updateProfile(request: UpdateProfileRequest): Observable<ApiResponse<UpdateProfileResponse>> {
    return this.http.put<ApiResponse<UpdateProfileResponse>>(`${this.apiUrl}/profile`, request).pipe(
      tap(res => {
        if (res.isSuccess) {
          const current = this.profileSignal();
          const userId = current.userId || this.authService.currentUser()?.id || '';
          this.saveCachedPhone(userId, request.phoneNumber);
          this.profileSignal.set({
            ...current,
            firstName: request.firstName,
            lastName: request.lastName,
            email: request.email,
            phoneNumber: request.phoneNumber
          });
        }
      })
    );
  }

  uploadProfilePicture(file: File): Observable<ApiResponse<UploadProfilePictureResponse>> {
    const formData = new FormData();
    formData.append('profilePicture', file, file.name);
    return this.http.post<ApiResponse<UploadProfilePictureResponse>>(`${this.apiUrl}/profile/picture`, formData).pipe(
      tap(res => {
        if (res.isSuccess && res.data?.profilePictureUrl) {
          this.profileSignal.update(current => ({
            ...current,
            profilePictureUrl: res.data!.profilePictureUrl,
          }));
        }
      })
    );
  }

  updateMetrics(stats: Partial<SubmitFitnessStatsRequest>): Observable<UserProfile> {
    const current = this.profileSignal();
    const mergedStats: SubmitFitnessStatsRequest = {
      age: stats.age ?? current.age,
      gender: stats.gender ?? current.gender,
      weight: stats.weight ?? current.weight,
      height: stats.height ?? current.height,
      goal: stats.goal ?? current.goal,
      activityLevel: stats.activityLevel ?? current.activityLevel,
    };
    return this.fceService.submitFitnessStats(mergedStats).pipe(
      switchMap(() => this.fceService.calculateMetricServer()),
      switchMap(() => this.loadProfile(true))
    );
  }

  loadSettings(): Observable<UserSettings> {
    if (this.inFlightSettings$) {
      return this.inFlightSettings$;
    }

    const request$ = this.http.get<ApiResponse<ViewSettingsResponse>>(`${this.apiUrl}/settings`).pipe(
      map(res => {
        const pref = res.data?.userPreferences;
        const notif = res.data?.notificationSettings;
        const priv = res.data?.privacySettings;

        const isImperial = pref?.weightUnit?.toLowerCase() === 'lbs' || pref?.heightUnit?.toLowerCase() === 'in';
        const current = this.settingsSignal();

        const updated: UserSettings = {
          ...current,
          notificationsEnabled: notif?.pushNotifications ?? current.notificationsEnabled,
          workoutReminders: notif?.workoutReminders ?? current.workoutReminders,
          mealReminders: notif?.mealReminders ?? current.mealReminders,
          pushNotifications: notif?.pushNotifications ?? true,
          emailNotifications: notif?.emailNotifications ?? true,
          achievementAlerts: notif?.achievementAlerts ?? true,
          weeklyReports: notif?.weeklyReports ?? true,
          units: isImperial ? 'imperial' : 'metric',
          theme: (pref?.theme?.toLowerCase() === 'light' ? 'light' : 'dark'),
          language: pref?.language || current.language,
          soundEffects: this.readSoundEffectsPref(),
          profileVisibility: priv?.profileVisibility || 'Public',
          showProgressToFriends: priv?.showProgressToFriends ?? false,
          allowDataSharing: priv?.allowDataSharing ?? false,
        };

        this.settingsSignal.set(updated);
        return updated;
      }),
      finalize(() => {
        this.inFlightSettings$ = null;
      }),
      shareReplay(1)
    );

    this.inFlightSettings$ = request$;
    return request$;
  }

  updateSettings(request: UpdateSettingsRequest): Observable<UserSettings> {
    const current = this.settingsSignal();
    const updated: UserSettings = {
      ...current,
      ...request
    };

    const payload: UpdateBackendSettingsRequest = request.backendPayload ? { ...request.backendPayload } : {};

    if (request.units !== undefined) {
      payload.preferences = {
        ...payload.preferences,
        weightUnit: request.units === 'imperial' ? 'lbs' : 'kg',
        heightUnit: request.units === 'imperial' ? 'in' : 'cm',
        distanceUnit: request.units === 'imperial' ? 'mi' : 'km'
      };
    }

    if (request.language !== undefined) {
      payload.preferences = {
        ...payload.preferences,
        language: request.language
      };
    }

    if (request.theme !== undefined) {
      payload.preferences = {
        ...payload.preferences,
        theme: request.theme
      };
    }

    if (request.notificationsEnabled !== undefined) {
      payload.notifications = {
        ...payload.notifications,
        pushNotifications: request.notificationsEnabled,
        workoutReminders: request.notificationsEnabled,
        mealReminders: request.notificationsEnabled,
        achievementAlerts: request.notificationsEnabled,
        weeklyReports: request.notificationsEnabled,
        emailNotifications: request.notificationsEnabled
      };
    }

    // Client-only UI settings (e.g. soundEffects) are not backed by PUT /api/v1/settings.
    // Avoid sending an empty payload that backend UpdateSettingsValidator rejects with 400.
    const hasBackendPayload = Boolean(payload.preferences || payload.notifications || payload.privacy);
    if (!hasBackendPayload) {
      if (request.soundEffects !== undefined) {
        this.saveSoundEffectsPref(request.soundEffects);
      }
      this.settingsSignal.set(updated);
      return of(updated);
    }

    return this.http.put<ApiResponse<UpdateSettingsResponse>>(`${this.apiUrl}/settings`, payload).pipe(
      switchMap(res => {
        if (!res.isSuccess) {
          return throwError(() => new Error(res.message || 'Failed to update settings.'));
        }
        if (request.soundEffects !== undefined) {
          this.saveSoundEffectsPref(request.soundEffects);
        }
        this.settingsSignal.set(updated);
        return of(updated);
      })
    );
  }

  upgradeSubscription(tier: 'Free' | 'Pro' | 'Elite'): void {
    this.profileSignal.update(current => ({
      ...current,
      membershipTier: tier
    }));
  }

  changePassword(request: ChangePasswordRequest): Observable<ApiResponse<ChangePasswordResponse>> {
    return this.http.put<ApiResponse<ChangePasswordResponse>>(
      `${this.apiUrl}/profile/change-password`,
      {
        currentPassword: request.currentPassword,
        newPassword: request.newPassword,
        confirmPassword: request.confirmPassword
      }
    );
  }
}
