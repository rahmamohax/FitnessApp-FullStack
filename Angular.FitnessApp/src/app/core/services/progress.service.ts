import { Injectable, signal, computed, inject, effect } from '@angular/core';
import {
  Achievement,
  BackendLogWeightRequest,
  BackendWeekComparisonsDto,
  BackendWorkoutCompletionRequest,
  ExerciseCompletedDto,
  LogWeightEntryResponse,
  ProgressDashboard,
  ProgressPeriod,
  ProgressStats,
  UserAchievementsResponse,
  ViewProgressDashboardResponse,
  ViewProgressStatsResponse,
  WeightEntry,
  WeightHistoryResponse,
  WorkOutCompletionResponse
} from '../models/progress.models';
import { WorkoutCompletionRequest } from '../models/workout.models';
import { ApiResponse } from '../models/api-response.model';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpParams } from '@angular/common/http';
import { catchError, forkJoin, map, Observable, of, tap } from 'rxjs';
import { AuthService } from './auth.service';

const INITIAL_STATS: ProgressStats = {
  totalWorkouts: 0,
  totalCaloriesBurned: 0,
  totalMinutesTrained: 0,
  currentStreakDays: 0,
  longestStreakDays: 0,
  weightLostKg: 0
};

@Injectable({
  providedIn: 'root'
})
export class ProgressService {
  private readonly apiUrl = `${environment.apiUrl}/progress`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private statsSignal = signal<ProgressStats>({ ...INITIAL_STATS });
  private weekComparisonsSignal = signal<BackendWeekComparisonsDto | null>(null);
  private weightHistorySignal = signal<WeightEntry[]>([]);
  private recentWorkoutsSignal = signal<Array<{
    workoutId: number;
    name: string;
    completedAt: string;
    durationMinutes: number;
    caloriesBurned: number;
  }>>([]);
  private achievementsSignal = signal<Achievement[]>([]);
  private lastUserId: string | null = null;

  readonly stats = this.statsSignal.asReadonly();
  readonly weekComparisons = this.weekComparisonsSignal.asReadonly();
  readonly weightHistory = this.weightHistorySignal.asReadonly();
  readonly recentWorkouts = this.recentWorkoutsSignal.asReadonly();
  readonly achievements = this.achievementsSignal.asReadonly();

  readonly dashboard = computed<ProgressDashboard>(() => ({
    stats: this.statsSignal(),
    recentWeightEntries: this.weightHistorySignal(),
    recentWorkouts: this.recentWorkoutsSignal(),
    achievements: this.achievementsSignal()
  }));

  constructor() {
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.statsSignal.set({ ...INITIAL_STATS });
        this.weekComparisonsSignal.set(null);
        this.weightHistorySignal.set([]);
        this.recentWorkoutsSignal.set([]);
        this.achievementsSignal.set([]);
      }
    });
  }

  loadDashboard(period?: ProgressPeriod): Observable<ProgressDashboard> {
    let params = new HttpParams();
    if (period) {
      params = params.set('Period', period);
    }

    return this.http.get<ApiResponse<ViewProgressDashboardResponse>>(this.apiUrl, { params }).pipe(
      map(res => {
        const d = res.data;
        if (!d) return this.dashboard();

        const totalMinutes = (d.workoutHistory || []).reduce((acc, w) => acc + w.durationInMinutes, 0);
        const prevStats = this.statsSignal();

        const stats: ProgressStats = {
          totalWorkouts: d.statisticsSummary?.totalWorkouts ?? (d.workoutHistory?.length || 0),
          totalCaloriesBurned: d.statisticsSummary?.totalCaloriesBurned ?? 0,
          totalMinutesTrained: totalMinutes,
          currentStreakDays: prevStats.currentStreakDays,
          longestStreakDays: prevStats.longestStreakDays,
          weightLostKg: Math.round((d.statisticsSummary?.totalWeightLost ?? 0) * 10) / 10
        };

        const weightEntries: WeightEntry[] = (d.weightHistory || []).map((w, idx) => ({
          id: `w_${idx}_${new Date(w.date).getTime()}`,
          weight: w.weight,
          date: new Date(w.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          notes: 'Logged check-in'
        }));

        const workouts = (d.workoutHistory || []).map(w => ({
          workoutId: w.id,
          name: `Workout #${w.id}`,
          completedAt: new Date(w.completedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          durationMinutes: w.durationInMinutes,
          caloriesBurned: w.caloriesBurned
        }));

        const achievements: Achievement[] = (d.achievements || []).map((a, idx) => ({
          id: `ach_${a.achievementId ?? idx}`,
          title: a.name,
          description: this.getAchievementDescription(a.name, a.criteriaType),
          icon: a.iconUrl || this.mapAchievementIcon(a.name),
          unlockedAt: undefined,
          isUnlocked: true,
          progressPercent: 100
        }));

        this.statsSignal.set(stats);
        this.weekComparisonsSignal.set(d.weekComparisons ?? null);
        this.weightHistorySignal.set(weightEntries);
        this.recentWorkoutsSignal.set(workouts);
        this.achievementsSignal.set(achievements);

        return {
          stats,
          recentWeightEntries: weightEntries,
          recentWorkouts: workouts,
          achievements
        };
      })
    );
  }

  fetchProgressStats(userId?: string): Observable<ViewProgressStatsResponse | null> {
    const id = userId || this.authService.currentUser()?.id;
    if (!id) return of(null);

    return this.http.get<ApiResponse<ViewProgressStatsResponse>>(`${this.apiUrl}/stats/${id}`).pipe(
      map(res => (res.isSuccess && res.data ? res.data : null)),
      tap(data => {
        if (!data) return;
        this.statsSignal.update(s => ({
          ...s,
          totalWorkouts: data.totalWorkouts,
          totalCaloriesBurned: data.totalCaloriesBurned,
          weightLostKg: Math.round(data.totalWeightLost * 10) / 10,
          currentStreakDays: data.currentStreak,
          longestStreakDays: data.longestStreak
        }));
      })
    );
  }

  fetchWeightHistory(userId?: string): Observable<WeightEntry[]> {
    const id = userId || this.authService.currentUser()?.id;
    if (!id) return of([]);

    return this.http.get<ApiResponse<WeightHistoryResponse>>(`${this.apiUrl}/weight-history/${id}`).pipe(
      map(res => {
        const entries = res.isSuccess && res.data?.weightEntries ? res.data.weightEntries : [];
        return entries.map((w, idx) => ({
          id: `wh_${idx}_${new Date(w.date).getTime()}`,
          weight: w.weight,
          date: new Date(w.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          notes: w.notes || 'Logged check-in'
        }));
      }),
      tap(entries => {
        if (entries.length > 0) {
          this.weightHistorySignal.set(entries);
        }
      })
    );
  }

  fetchAchievements(): Observable<Achievement[]> {
    return this.http.get<ApiResponse<UserAchievementsResponse>>(`${this.apiUrl}/achievements`).pipe(
      map(res => {
        const list = res.isSuccess && res.data?.achievements ? res.data.achievements : [];
        return list.map((a, idx) => ({
          id: `uach_${idx}_${a.name}`,
          title: a.name,
          description: a.description || `${a.name} milestone unlocked.`,
          icon: a.iconUrl || this.mapAchievementIcon(a.name),
          unlockedAt: a.earnedAt
            ? new Date(a.earnedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : undefined,
          isUnlocked: true,
          progressPercent: 100
        }));
      }),
      tap(achievements => {
        this.achievementsSignal.set(achievements);
      })
    );
  }

  /**
   * Loads the full progress analytics suite in parallel:
   * - GET /api/v1/progress?Period=... (dashboard + weekComparisons)
   * - GET /api/v1/progress/stats/{userId} (real streaks + summary)
   * - GET /api/v1/progress/weight-history/{userId} (complete history with real notes)
   * - GET /api/v1/progress/achievements (descriptions + earnedAt timestamps)
   */
  loadFullProgressAnalytics(period: ProgressPeriod = 'Monthly'): Observable<ProgressDashboard> {
    const userId = this.authService.currentUser()?.id;

    return forkJoin({
      dashboard: this.loadDashboard(period).pipe(catchError(() => of(this.dashboard()))),
      stats: userId ? this.fetchProgressStats(userId).pipe(catchError(() => of(null))) : of(null),
      weightHistory: userId ? this.fetchWeightHistory(userId).pipe(catchError(() => of([] as WeightEntry[]))) : of([] as WeightEntry[]),
      achievements: this.fetchAchievements().pipe(catchError(() => of([] as Achievement[])))
    }).pipe(
      map(() => this.dashboard())
    );
  }

  logWeight(weight: number, notes?: string): Observable<ApiResponse<LogWeightEntryResponse>> {
    const today = new Date().toISOString().split('T')[0];
    const payload: BackendLogWeightRequest = {
      weight,
      date: today,
      notes: notes || 'Daily check-in'
    };

    return this.http.post<ApiResponse<LogWeightEntryResponse>>(`${this.apiUrl}/weight`, payload).pipe(
      tap(res => {
        if (res.isSuccess) {
          const newEntry: WeightEntry = {
            id: 'w_' + Date.now(),
            weight,
            date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
            notes: notes || 'Daily check-in'
          };
          this.weightHistorySignal.update(entries => [newEntry, ...entries]);

          if (res.data && typeof res.data.totalWeightLost === 'number') {
            this.statsSignal.update(s => ({
              ...s,
              weightLostKg: Math.round(res.data!.totalWeightLost * 10) / 10
            }));
          }
        }
      })
    );
  }

  logWorkoutCompletion(completion: WorkoutCompletionRequest, workoutName: string): Observable<ApiResponse<WorkOutCompletionResponse>> {
    const exercisesCompleted: ExerciseCompletedDto[] = Array.isArray(completion.exercisesCompleted)
      ? completion.exercisesCompleted
      : [];

    const payload: BackendWorkoutCompletionRequest = {
      workoutId: completion.workoutId,
      sessionId: completion.sessionId || `sess_${Date.now()}`,
      durationInMinutes: completion.durationInMinutes,
      caloriesBurned: completion.caloriesBurned,
      rating: completion.rating ?? 5,
      notes: completion.notes || 'Workout completed successfully',
      exercisesCompleted
    };

    return this.http.post<ApiResponse<WorkOutCompletionResponse>>(`${this.apiUrl}/workouts`, payload).pipe(
      tap(res => {
        if (!res.isSuccess) {
          return;
        }
        this.statsSignal.update(s => ({
          ...s,
          totalWorkouts: s.totalWorkouts + 1,
          totalCaloriesBurned: s.totalCaloriesBurned + completion.caloriesBurned,
          totalMinutesTrained: s.totalMinutesTrained + completion.durationInMinutes,
          currentStreakDays: res.data?.currentStreak ?? (s.currentStreakDays + 1)
        }));
        this.recentWorkoutsSignal.update(list => [
          {
            workoutId: completion.workoutId,
            name: workoutName,
            completedAt: 'Just now',
            durationMinutes: completion.durationInMinutes,
            caloriesBurned: completion.caloriesBurned
          },
          ...list
        ]);
      })
    );
  }

  private getAchievementDescription(name: string, criteriaType?: number): string {
    switch (criteriaType) {
      case 0:
        return 'Milestone reached for completing total workout sessions.';
      case 1:
        return 'Consistency milestone for maintaining your daily workout streak.';
      case 2:
        return 'High-energy milestone for total cumulative calories burned.';
      case 3:
        return 'Weekly performance milestone for sessions completed in a single week.';
      default:
        return `${name} milestone unlocked along your progression.`;
    }
  }

  private mapAchievementIcon(name: string): string {
    const n = (name || '').toLowerCase();
    if (n.includes('streak') || n.includes('week') || n.includes('day')) return 'trophy';
    if (n.includes('calorie') || n.includes('burn')) return 'fire';
    if (n.includes('water') || n.includes('hydration')) return 'droplet';
    if (n.includes('strength') || n.includes('weight') || n.includes('reps')) return 'dumbbell';
    return 'zap';
  }
}
