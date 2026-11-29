import { inject, Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiResponse } from '../models/api-response.model';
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

  private subscriptionStatusSignal = signal<SubscriptionStatusResponse | null>(null);

  readonly subscriptionStatus = this.subscriptionStatusSignal.asReadonly();
  readonly isPremium = computed(() => {
    const s = this.subscriptionStatusSignal();
    return s?.status?.toLowerCase() === 'active' && s?.tier?.toLowerCase() === 'premium';
  });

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
        }
      })
    );
  }

  cancelSubscription(): Observable<ApiResponse<boolean>> {
    return this.http.post<ApiResponse<boolean>>(`${this.apiUrl}/cancel`, {}).pipe(
      tap(res => {
        if (res.isSuccess) {
          const current = this.subscriptionStatusSignal();
          if (current) {
            this.subscriptionStatusSignal.set({
              ...current,
              status: 'Canceled'
            });
          }
        }
      })
    );
  }
}
