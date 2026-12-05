import { inject, Injectable, signal, computed, effect } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, concatMap, EMPTY, Observable, take, takeWhile, tap, timer } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
import { AuthService } from './auth.service';
import {
  SubscriptionStatusResponse,
  SubscriptionTier,
  UpgradeToPremiumRequest
} from '../models/subscription.models';

@Injectable({
  providedIn: 'root'
})
export class SubscriptionService {
  private readonly apiUrl = `${environment.apiUrl}/subscription`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private subscriptionStatusSignal = signal<SubscriptionStatusResponse | null>(null);
  private lastUserId: string | null = null;

  constructor() {
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.subscriptionStatusSignal.set(null);
      }
    });
  }

  readonly subscriptionStatus = this.subscriptionStatusSignal.asReadonly();
  readonly isPremium = computed(() => {
    const s = this.subscriptionStatusSignal();
    return s?.status?.toLowerCase() === 'active' && s?.tier?.toLowerCase() === 'premium';
  });
  /** Premium, and renewal has not been cancelled. */
  readonly canCancel = computed(() => this.isPremium() && this.subscriptionStatusSignal()?.autoRenew !== false);

  getStatus(): Observable<ApiResponse<SubscriptionStatusResponse>> {
    return this.http.get<ApiResponse<SubscriptionStatusResponse>>(`${this.apiUrl}/status`).pipe(
      tap(res => {
        if (res.isSuccess && res.data) {
          this.subscriptionStatusSignal.set(res.data);
        }
      })
    );
  }

  upgradeToPremium(tier: SubscriptionTier = SubscriptionTier.Premium, durationMonths: number = 1): Observable<ApiResponse<SubscriptionStatusResponse>> {
    const payload: UpgradeToPremiumRequest = {
      tier,
      durationMonths
    };

    return this.http.post<ApiResponse<SubscriptionStatusResponse>>(`${this.apiUrl}/upgrade`, payload).pipe(
      tap(res => {
        if (res.isSuccess && res.data) {
          this.subscriptionStatusSignal.set(res.data);
          this.syncPremiumClaim();
        }
      })
    );
  }

  /**
   * The Auth service learns about the upgrade from an event, a moment after this call returns.
   * Refresh the session (up to 3 times) until the access token carries isPremium, so the rest
   * of the app and the gateway's rate-limit tier see the Premium user.
   */
  private syncPremiumClaim(): void {
    if (this.authService.isPremium()) return;
    timer(1000, 2000).pipe(
      take(3),
      concatMap(() => this.authService.refreshToken().pipe(catchError(() => EMPTY))),
      takeWhile(() => !this.authService.isPremium())
    ).subscribe();
  }

  cancelSubscription(): Observable<ApiResponse<boolean>> {
    return this.http.post<ApiResponse<boolean>>(`${this.apiUrl}/cancel`, {}).pipe(
      tap(res => {
        if (res.isSuccess) {
          const current = this.subscriptionStatusSignal();
          if (current) {
            // Cancelling turns renewal off; the paid period still runs until expiresAt.
            this.subscriptionStatusSignal.set({
              ...current,
              autoRenew: false
            });
          }
        }
      })
    );
  }
}
