import { Injectable, signal, computed, inject, effect } from '@angular/core';
import { ChatMessage, ChatSession, HomeFeedResponse } from '../models/smart-coach.models';
import { ProfileService } from './profile.service';
import { environment } from '../../../environments/environment';
import { HttpClient } from '@angular/common/http';
import { AuthService } from './auth.service';
import { finalize, map, Observable, of, shareReplay } from 'rxjs';
import { ApiResponse } from '../models/api-response.model';

@Injectable({
  providedIn: 'root'
})
export class SmartCoachService {
  private readonly apiUrl = `${environment.apiUrl}/home`;
  private readonly CHAT_STORAGE_PREFIX = 'super_fitness_coach_messages_';
  private readonly SESSIONS_STORAGE_PREFIX = 'super_fitness_coach_sessions_';

  private http = inject(HttpClient);
  private authService = inject(AuthService);
  private profileService = inject(ProfileService);

  private homeFeedSignal = signal<HomeFeedResponse | null>(null);
  private sessionsSignal = signal<ChatSession[]>([]);
  private messagesSignal = signal<ChatMessage[]>([]);
  private isTypingSignal = signal<boolean>(false);

  private inFlightFeed$: Observable<HomeFeedResponse | null> | null = null;
  private lastUserId: string | null = null;

  readonly homeFeed = this.homeFeedSignal.asReadonly();
  readonly sessions = this.sessionsSignal.asReadonly();
  readonly messages = this.messagesSignal.asReadonly();
  readonly isTyping = this.isTypingSignal.asReadonly();

  readonly suggestedPrompts = [
    'Recommend a high-intensity Chest workout',
    'How much protein do I need today?',
    'What should I eat for a quick healthy breakfast?',
    'How do I break through a weight plateau?'
  ];

  readonly coachAdvice = computed(() => {
    const feed = this.homeFeedSignal();
    const profile = this.profileService.profile();
    const name = feed?.profile?.displayName || profile.firstName || 'Athlete';
    const goal = profile.goal;
    const calorieTarget = feed?.metrics?.calorieTarget ?? profile.metrics?.calorieTarget;
    const weight = feed?.profile?.weight ?? profile.weight;
    const calories = calorieTarget ? `${Math.round(calorieTarget)} kcal` : 'your daily target';
    const protein = weight && weight > 0 ? `${Math.round(weight * 2.0)}g` : 'sufficient';
    return `Welcome back, ${name}! Your metabolic target is ${calories} with ${protein} protein. Focused on "${goal}" today? Train within 1-2 reps in reserve and stay hydrated!`;
  });

  constructor() {
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.inFlightFeed$ = null;
        this.homeFeedSignal.set(null);
        this.sessionsSignal.set(userId ? this.loadLocalSessions(userId) : []);
        this.messagesSignal.set(userId ? this.loadLocalMessages(userId) : []);
      }
    });
  }

  fetchHomeFeed(): Observable<HomeFeedResponse | null> {
    if (!this.authService.isAuthenticated()) {
      return of(null);
    }

    if (this.inFlightFeed$) {
      return this.inFlightFeed$;
    }

    const request$ = this.http.get<ApiResponse<HomeFeedResponse>>(this.apiUrl).pipe(
      map(res => {
        if (res.isSuccess && res.data) {
          this.homeFeedSignal.set(res.data);
          return res.data;
        }
        return this.homeFeedSignal();
      }),
      finalize(() => {
        this.inFlightFeed$ = null;
      }),
      shareReplay(1)
    );

    this.inFlightFeed$ = request$;
    return request$;
  }

  sendMessage(text: string): void {
    if (!text.trim()) return;

    const userMsg: ChatMessage = {
      id: 'usr_' + Date.now(),
      sender: 'user',
      text: text.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    this.messagesSignal.update(msgs => {
      const updated = [...msgs, userMsg];
      this.persistMessages(updated);
      return updated;
    });

    this.isTypingSignal.set(true);

    setTimeout(() => {
      const response = this.generateAiResponse(text.toLowerCase());
      this.messagesSignal.update(msgs => {
        const updated = [...msgs, response];
        this.persistMessages(updated);
        return updated;
      });
      this.isTypingSignal.set(false);
      this.updateSessionPreview(text.trim());
    }, 700);
  }

  private generateAiResponse(input: string): ChatMessage {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (input.includes('chest') || input.includes('push') || input.includes('bench')) {
      return {
        id: 'coach_' + Date.now(),
        sender: 'coach',
        text: 'For chest hypertrophy, focus on progressive overload with compound barbell bench press, followed by incline angles for upper chest development and cable flyes for peak contraction. I have loaded your specialized routine:',
        timestamp: time,
        actionCard: {
          type: 'workout',
          title: 'Chest Hypertrophy & Power',
          subtitle: '45 mins • 5 Exercises • 380 kcal',
          actionLabel: 'Start Chest Routine',
          actionRoute: '/app/workouts/1'
        }
      };
    }

    if (input.includes('protein') || input.includes('macro') || input.includes('calories')) {
      const profile = this.profileService.profile();
      const targetProtein = Math.round(profile.weight * 2.0);
      return {
        id: 'coach_' + Date.now(),
        sender: 'coach',
        text: `Based on your weight of ${profile.weight} kg and "${profile.goal}" target, your recommended daily protein intake is approximately ${targetProtein}g (2.0g per kg of bodyweight). Spread this across 3-4 meals of 35-45g each to maximize muscle protein synthesis.`,
        timestamp: time,
        actionCard: {
          type: 'nutrition',
          title: 'Check Daily Nutrition Tracker',
          subtitle: `${targetProtein}g Target • View macro breakdown`,
          actionLabel: 'Open Nutrition',
          actionRoute: '/app/nutrition'
        }
      };
    }

    if (input.includes('breakfast') || input.includes('food') || input.includes('eat') || input.includes('meal')) {
      return {
        id: 'coach_' + Date.now(),
        sender: 'coach',
        text: 'A clean, high-satiety breakfast is essential for sustaining workout energy. I recommend our Avocado Toast with Poached Eggs & Chia (24g protein) or Greek Yogurt Parfait (30g protein).',
        timestamp: time,
        actionCard: {
          type: 'nutrition',
          title: 'Avocado Toast with Poached Eggs',
          subtitle: '420 kcal • 24g Protein • 15m prep',
          actionLabel: 'View Meal Recipe',
          actionRoute: '/app/nutrition'
        }
      };
    }

    if (input.includes('plateau') || input.includes('weight') || input.includes('progress')) {
      return {
        id: 'coach_' + Date.now(),
        sender: 'coach',
        text: 'Plateaus are normal adaptation points. To stimulate progress: 1) Increase your daily NEAT (aim for +2,000 steps); 2) Deload for 3-4 days to reset central nervous fatigue; 3) Re-check your calorie tracking for hidden oils and sauces. Consistency is your superpower!',
        timestamp: time,
        actionCard: {
          type: 'tip',
          title: 'Weight Tracking & Trends',
          subtitle: 'Log current weight to monitor 7-day rolling average',
          actionLabel: 'View Progress',
          actionRoute: '/app/progress'
        }
      };
    }

    return {
      id: 'coach_' + Date.now(),
      sender: 'coach',
      text: 'Great question! To maximize results toward your goal, ensure you train with intensity within 1-2 reps in reserve (RIR), sleep 7-8 hours nightly, and hit your hydration targets. Let me know if you would like a custom workout or meal plan adjustment!',
      timestamp: time
    };
  }

  clearChat(): void {
    const profile = this.profileService.profile();
    const initial: ChatMessage[] = [
      {
        id: 'msg_' + Date.now(),
        sender: 'coach',
        text: `Welcome back, ${profile.firstName || 'there'}! What fitness or nutrition target are we crushing next?`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ];
    this.messagesSignal.set(initial);
    this.persistMessages(initial);
  }

  private getChatStorageKey(userId: string): string {
    return `${this.CHAT_STORAGE_PREFIX}${userId}`;
  }

  private getSessionsStorageKey(userId: string): string {
    return `${this.SESSIONS_STORAGE_PREFIX}${userId}`;
  }

  private updateSessionPreview(lastMessage: string): void {
    const userId = this.authService.currentUser()?.id;
    const newSession: ChatSession = {
      id: 'sess_' + Date.now(),
      title: lastMessage.slice(0, 28) + (lastMessage.length > 28 ? '...' : ''),
      date: 'Today',
      preview: lastMessage
    };
    this.sessionsSignal.update(sessions => {
      const updated = [newSession, ...sessions.slice(0, 5)];
      if (userId && typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(this.getSessionsStorageKey(userId), JSON.stringify(updated));
      }
      return updated;
    });
  }

  private loadLocalMessages(userId: string): ChatMessage[] {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem(this.getChatStorageKey(userId));
      if (saved) {
        try {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed as ChatMessage[];
          }
        } catch {
          localStorage.removeItem(this.getChatStorageKey(userId));
        }
      }
    }
    return [];
  }

  private loadLocalSessions(userId: string): ChatSession[] {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem(this.getSessionsStorageKey(userId));
      if (saved) {
        try {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            return parsed as ChatSession[];
          }
        } catch {
          localStorage.removeItem(this.getSessionsStorageKey(userId));
        }
      }
    }
    return [];
  }

  private persistMessages(msgs: ChatMessage[]): void {
    const userId = this.authService.currentUser()?.id;
    if (userId && typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(this.getChatStorageKey(userId), JSON.stringify(msgs));
    }
  }
}
