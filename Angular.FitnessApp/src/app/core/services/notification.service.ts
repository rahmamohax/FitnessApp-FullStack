import { Injectable, signal, computed, inject, effect } from '@angular/core';
import { AppNotification, BackendNotificationResponse, MarkNotificationReadResponse } from '../models/notification.models';
import { environment } from '../../../environments/environment';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import { catchError, finalize, from, map, mergeMap, Observable, of, shareReplay, tap, toArray } from 'rxjs';
import { ApiResponse } from '../models/api-response.model';

const MAX_INT32 = 2147483647;
const MARK_ALL_CONCURRENCY = 3;

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private readonly apiUrl = `${environment.apiUrl}/notifications`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private notificationsSignal = signal<AppNotification[]>([]);
  private localIdCounter = 0;
  private inFlightFetch$: Observable<AppNotification[]> | null = null;
  private lastUserId: string | null = null;

  readonly notifications = this.notificationsSignal.asReadonly();

  readonly unreadCount = computed(() =>
    this.notificationsSignal().filter(n => !n.isRead).length
  );

  constructor() {
    // Clear backend notifications when the user logs out or switches accounts
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.inFlightFetch$ = null;
        this.notificationsSignal.set([]);
      }
    });
  }

  private isBackendNotification(notification: AppNotification): boolean {
    return (
      !notification.isLocal &&
      Number.isInteger(notification.id) &&
      notification.id > 0 &&
      notification.id <= MAX_INT32
    );
  }

  fetchNotifications(): Observable<AppNotification[]> {
    if (!this.authService.isAuthenticated()) {
      return of([]);
    }

    if (this.inFlightFetch$) {
      return this.inFlightFetch$;
    }

    const request$ = this.http.get<ApiResponse<BackendNotificationResponse[]>>(this.apiUrl).pipe(
      map(res => {
        const rawList = res.data || [];
        const backendMapped: AppNotification[] = rawList.map(n => ({
          id: n.id,
          title: n.title,
          message: n.message,
          isRead: n.isRead,
          isLocal: false,
          type: this.deriveType(n.title, n.message),
          createdAt: 'Recently'
        }));

        const localItems = this.notificationsSignal().filter(n => n.isLocal);
        const combined = [...localItems, ...backendMapped];
        this.notificationsSignal.set(combined);
        return combined;
      }),
      finalize(() => {
        this.inFlightFetch$ = null;
      }),
      shareReplay(1)
    );

    this.inFlightFetch$ = request$;
    return request$;
  }

  markAsRead(id: number): Observable<ApiResponse<MarkNotificationReadResponse> | null> {
    const target = this.notificationsSignal().find(item => item.id === id);
    if (!target || target.isRead) {
      return of(null);
    }

    // Locally generated notifications do not exist on the backend; update signal locally only.
    if (!this.isBackendNotification(target)) {
      this.notificationsSignal.update(items =>
        items.map(item => (item.id === id ? { ...item, isRead: true } : item))
      );
      return of(null);
    }

    return this.http.put<ApiResponse<MarkNotificationReadResponse>>(`${this.apiUrl}/${id}/read`, {}).pipe(
      tap(res => {
        if (res.isSuccess) {
          this.notificationsSignal.update(items =>
            items.map(item => (item.id === id ? { ...item, isRead: true } : item))
          );
        }
      })
    );
  }

  markAllAsRead(): Observable<void> {
    const unread = this.notificationsSignal().filter(n => !n.isRead);
    if (unread.length === 0) {
      return of(undefined);
    }

    const localUnreadIds = new Set(
      unread.filter(n => !this.isBackendNotification(n)).map(n => n.id)
    );
    const backendUnread = unread.filter(n => this.isBackendNotification(n));

    if (localUnreadIds.size > 0) {
      this.notificationsSignal.update(items =>
        items.map(item => (localUnreadIds.has(item.id) ? { ...item, isRead: true } : item))
      );
    }

    if (backendUnread.length === 0) {
      return of(undefined);
    }

    // Throttle concurrent PUT requests to avoid overwhelming the API Gateway
    return from(backendUnread).pipe(
      mergeMap(
        n =>
          this.http.put<ApiResponse<MarkNotificationReadResponse>>(`${this.apiUrl}/${n.id}/read`, {}).pipe(
            map(res => (res.isSuccess ? n.id : null)),
            catchError(() => of(null))
          ),
        MARK_ALL_CONCURRENCY
      ),
      toArray(),
      tap(succeededIds => {
        const succeededSet = new Set(succeededIds.filter((id): id is number => id !== null));
        if (succeededSet.size > 0) {
          this.notificationsSignal.update(items =>
            items.map(item => (succeededSet.has(item.id) ? { ...item, isRead: true } : item))
          );
        }
      }),
      map(() => undefined)
    );
  }

  addNotification(notification: Omit<AppNotification, 'id' | 'isRead' | 'isLocal'>): void {
    const newNotification: AppNotification = {
      ...notification,
      id: --this.localIdCounter,
      createdAt: notification.createdAt || 'Just now',
      isRead: false,
      isLocal: true
    };
    this.notificationsSignal.update(items => [newNotification, ...items]);
  }

  private deriveType(title: string, message: string): AppNotification['type'] {
    const text = `${title} ${message}`.toLowerCase();
    if (text.includes('workout') || text.includes('routine') || text.includes('exercise')) return 'workout';
    if (text.includes('water') || text.includes('nutrition') || text.includes('meal') || text.includes('calorie')) return 'nutrition';
    if (text.includes('achievement') || text.includes('streak') || text.includes('trophy') || text.includes('badge')) return 'achievement';
    return 'reminder';
  }
}
