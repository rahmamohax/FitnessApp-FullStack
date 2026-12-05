import { Injectable, signal, inject, effect } from '@angular/core';
import {
  BackendExerciseSummaryViewModel,
  BackendStartSessionResponse,
  BackendWorkoutByPlanViewModel,
  BackendWorkoutDetailsViewModel,
  BackendWorkoutPlanViewModel,
  BackendWorkoutViewModel,
  Exercise,
  StartWorkoutSessionResponse,
  Workout,
  WorkoutCompletionRequest,
  WorkoutDetails,
  WorkoutPlan
} from '../models/workout.models';
import { ApiResponse } from '../models/api-response.model';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpParams } from '@angular/common/http';
import { finalize, map, Observable, shareReplay, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export interface WorkoutFilterParams {
  category?: string;
  difficulty?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

@Injectable({
  providedIn: 'root'
})
export class WorkoutService {
  private readonly apiUrl = `${environment.apiUrl}`;
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  private readonly categoryImages: Record<string, string> = {
    chest: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=800&q=80',
    fullbody: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=800&q=80',
    back: 'https://images.unsplash.com/photo-1603287681836-b174ce5074c2?auto=format&fit=crop&w=800&q=80',
    legs: 'https://images.unsplash.com/photo-1434608519344-49d77a699e1d?auto=format&fit=crop&w=800&q=80',
    shoulders: 'https://images.unsplash.com/photo-1532029837206-abbe2b7620e3?auto=format&fit=crop&w=800&q=80',
    stomach: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=800&q=80',
    arms: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?auto=format&fit=crop&w=800&q=80',
  };

  private workoutsSignal = signal<WorkoutDetails[]>([]);
  private workoutPlansSignal = signal<WorkoutPlan[]>([]);
  private detailsCache = new Map<number, WorkoutDetails>();
  private inFlightPlans$: Observable<WorkoutPlan[]> | null = null;
  private lastUserId: string | null = null;

  readonly workouts = this.workoutsSignal.asReadonly();
  readonly workoutPlans = this.workoutPlansSignal.asReadonly();

  // Active workout session runner state
  private activeSessionSignal = signal<{
    workout: WorkoutDetails;
    sessionId: string;
    startedAt: Date;
    currentExerciseIndex: number;
    currentSet: number;
    isPaused: boolean;
    elapsedSeconds: number;
  } | null>(null);

  readonly activeSession = this.activeSessionSignal.asReadonly();

  constructor() {
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.inFlightPlans$ = null;
        this.activeSessionSignal.set(null);
      }
    });
  }

  fetchWorkouts(filterParams?: WorkoutFilterParams): Observable<WorkoutDetails[]> {
    const page = filterParams?.page ?? 1;
    const pageSize = filterParams?.pageSize ?? 20;
    const search = filterParams?.search?.trim() || '';
    const category = filterParams?.category && filterParams.category !== 'all' ? filterParams.category : '';
    const difficulty = filterParams?.difficulty && filterParams.difficulty !== 'all' ? filterParams.difficulty : '';

    let params = new HttpParams()
      .set('page', page.toString())
      .set('pageSize', pageSize.toString());

    if (search) params = params.set('search', search);
    if (category) params = params.set('category', category);
    if (difficulty) params = params.set('difficulty', difficulty);

    const isDefaultUnfilteredPage = page === 1 && !search && !category && !difficulty;

    return this.http.get<ApiResponse<BackendWorkoutViewModel[]>>(
      `${this.apiUrl}/workouts`,
      { params }
    ).pipe(
      map(res => {
        if (!res.isSuccess || !res.data) {
          if (isDefaultUnfilteredPage) {
            this.workoutsSignal.set([]);
          }
          return [];
        }

        const mapped: WorkoutDetails[] = res.data.map(item => {
          const catKey = (item.category || '').toLowerCase();
          const existing = this.detailsCache.get(item.workoutId);
          const merged: WorkoutDetails = {
            workoutId: item.workoutId,
            name: item.name,
            planId: item.planId,
            category: item.category,
            difficulty: item.difficulty,
            durationInMinutes: item.durationInMinutes,
            caloriesBurn: Math.round(item.durationInMinutes * 8.5),
            description: existing?.description || `${item.name} routine focused on ${item.category} training.`,
            imageUrl: existing?.imageUrl || this.categoryImages[catKey] || this.categoryImages['fullbody'],
            exercisesCount: existing?.exercises.length || 4,
            exercises: existing?.exercises || []
          };
          this.detailsCache.set(merged.workoutId, merged);
          return merged;
        });

        if (isDefaultUnfilteredPage) {
          this.workoutsSignal.set(mapped);
        }

        return mapped;
      })
    );
  }

  fetchWorkoutById(id: number): Observable<WorkoutDetails> {
    return this.http.get<ApiResponse<BackendWorkoutDetailsViewModel>>(`${this.apiUrl}/workouts/${id}`).pipe(
      map(res => {
        const d = res.data;
        if (!res.isSuccess || !d) {
          throw new Error(res.message || 'Workout not found');
        }
        const catKey = (d.workoutCategory || '').toLowerCase();
        const existing = this.detailsCache.get(d.workoutId);
        const exercises: Exercise[] = (d.exercises || []).map(e => ({
          exerciseId: e.exerciseId,
          name: e.exerciseName,
          targetMuscles: e.targetMuscles,
          equipment: e.exerciseEquipment,
          difficulty: e.exerciseDifficulty,
          description: e.exerciseDescription,
          videoUrl: e.exerciseVideoUrl,
          setsDefault: e.setsDefault,
          repsDefault: e.repsDefault,
          restTimeInSeconds: e.restTimeInSeconds,
          orderIndex: e.orderIndex
        }));

        const details: WorkoutDetails = {
          workoutId: d.workoutId,
          name: d.workoutName,
          planId: d.planId,
          category: d.workoutCategory,
          difficulty: d.workoutDifficulty,
          durationInMinutes: d.durationInMinutes,
          caloriesBurn: Math.round(d.durationInMinutes * 8.5),
          description: existing?.description || `${d.workoutName} routine targeting ${d.workoutCategory}.`,
          imageUrl: existing?.imageUrl || this.categoryImages[catKey] || this.categoryImages['fullbody'],
          exercisesCount: exercises.length,
          exercises
        };

        this.detailsCache.set(details.workoutId, details);
        this.workoutsSignal.update(list => {
          const exists = list.some(w => w.workoutId === details.workoutId);
          return exists
            ? list.map(w => (w.workoutId === details.workoutId ? details : w))
            : [...list, details];
        });
        return details;
      })
    );
  }

  fetchWorkoutPlans(): Observable<WorkoutPlan[]> {
    if (this.inFlightPlans$) {
      return this.inFlightPlans$;
    }

    const request$ = this.http.get<ApiResponse<BackendWorkoutPlanViewModel[]>>(`${this.apiUrl}/workout-plans`).pipe(
      map(res => {
        if (!res.isSuccess || !res.data) {
          return this.workoutPlansSignal();
        }
        const plans: WorkoutPlan[] = res.data.map(p => ({
          planId: p.planId,
          name: p.name,
          description: p.description || 'Structured progressive training program.',
          goal: p.goal || 'General Fitness',
          status: p.status || 'Available',
          difficulty: p.difficulty || 'Intermediate',
          workoutsCount: 16,
          durationWeeks: 4
        }));
        this.workoutPlansSignal.set(plans);
        return plans;
      }),
      finalize(() => {
        this.inFlightPlans$ = null;
      }),
      shareReplay(1)
    );

    this.inFlightPlans$ = request$;
    return request$;
  }

  fetchWorkoutPlanById(planId: string): Observable<WorkoutPlan> {
    return this.http
      .get<ApiResponse<BackendWorkoutPlanViewModel>>(`${this.apiUrl}/workout-plans/${encodeURIComponent(planId)}`)
      .pipe(
        map(res => {
          const p = res.data;
          if (!res.isSuccess || !p) {
            throw new Error(res.message || 'Workout plan not found');
          }
          return {
            planId: p.planId,
            name: p.name,
            description: p.description || 'Structured progressive training program.',
            goal: p.goal || 'General Fitness',
            status: p.status || 'Active',
            difficulty: p.difficulty || 'Intermediate'
          };
        })
      );
  }

  fetchWorkoutsByPlan(planId: string): Observable<WorkoutDetails[]> {
    return this.http
      .get<ApiResponse<BackendWorkoutByPlanViewModel[]>>(`${this.apiUrl}/workouts/by-plan/${encodeURIComponent(planId)}`)
      .pipe(
        map(res => {
          if (!res.isSuccess || !res.data) {
            return [];
          }
          return res.data.map(item => {
            const catKey = (item.workoutCategory || '').toLowerCase();
            const existing = this.detailsCache.get(item.workoutId);
            return {
              workoutId: item.workoutId,
              name: item.workoutName,
              planId: item.planId,
              category: item.workoutCategory,
              difficulty: item.workoutDifficulty,
              durationInMinutes: item.durationInMinutes,
              caloriesBurn: Math.round(item.durationInMinutes * 8.5),
              description: existing?.description || `${item.workoutName} routine focused on ${item.workoutCategory} training.`,
              imageUrl: existing?.imageUrl || this.categoryImages[catKey] || this.categoryImages['fullbody'],
              exercisesCount: existing?.exercises.length || 4,
              exercises: existing?.exercises || []
            };
          });
        })
      );
  }

  fetchExercises(page = 1, pageSize = 12): Observable<BackendExerciseSummaryViewModel[]> {
    const params = new HttpParams()
      .set('Page', page.toString())
      .set('PageSize', pageSize.toString());

    return this.http
      .get<ApiResponse<BackendExerciseSummaryViewModel[]>>(`${this.apiUrl}/exercises`, { params })
      .pipe(
        map(res => (res.isSuccess && res.data ? res.data : []))
      );
  }

  fetchExerciseById(id: number): Observable<BackendExerciseSummaryViewModel> {
    return this.http
      .get<ApiResponse<BackendExerciseSummaryViewModel>>(`${this.apiUrl}/exercises/${id}`)
      .pipe(
        map(res => {
          if (!res.isSuccess || !res.data) {
            throw new Error(res.message || 'Exercise not found');
          }
          return res.data;
        })
      );
  }

  getWorkouts(params?: { category?: string; difficulty?: string; search?: string }): Workout[] {
    let list = this.workoutsSignal();
    if (params?.category && params.category !== 'all') {
      list = list.filter(w => w.category.toLowerCase() === params.category!.toLowerCase());
    }
    if (params?.difficulty && params.difficulty !== 'all') {
      list = list.filter(w => w.difficulty.toLowerCase() === params.difficulty!.toLowerCase());
    }
    if (params?.search && params.search.trim()) {
      const q = params.search.toLowerCase().trim();
      list = list.filter(w => w.name.toLowerCase().includes(q) || (w.description || '').toLowerCase().includes(q));
    }
    return list;
  }

  getWorkoutById(id: number): WorkoutDetails | undefined {
    return this.detailsCache.get(id) ?? this.workoutsSignal().find(w => w.workoutId === id);
  }

  startSession(workoutId: number, difficulty?: string, plannedDuration?: number): Observable<StartWorkoutSessionResponse> {
    const workout = this.getWorkoutById(workoutId);
    if (!workout) {
      return throwError(() => new Error('Workout details must be loaded before starting a session.'));
    }

    const diff = difficulty || workout.difficulty || 'beginner';
    const duration = plannedDuration || workout.durationInMinutes || 30;
    const params = new HttpParams()
      .set('Difficulty', diff)
      .set('PlannedDuration', duration.toString());

    return this.http.post<ApiResponse<BackendStartSessionResponse>>(
      `${this.apiUrl}/workouts/${workoutId}/start`,
      {},
      { params }
    ).pipe(
      map(res => {
        const d = res.data;
        if (!res.isSuccess || !d?.sessionId) {
          throw new Error(res.message || 'Failed to start workout session.');
        }

        const exercisesInSession: Exercise[] = (d.exercisesInSession && d.exercisesInSession.length > 0)
          ? d.exercisesInSession.map(e => ({
              exerciseId: e.exerciseId,
              name: e.name,
              targetMuscles: e.targetMuscles,
              equipment: e.equipment,
              difficulty: e.difficulty,
              description: e.description,
              videoUrl: e.videoUrl,
              setsDefault: e.setsDefault,
              repsDefault: e.repsDefault,
              restTimeInSeconds: e.restTimeInSeconds,
              orderIndex: e.orderIndex
            }))
          : workout.exercises;

        this.activeSessionSignal.set({
          workout: { ...workout, exercises: exercisesInSession },
          sessionId: d.sessionId,
          startedAt: new Date(),
          currentExerciseIndex: 0,
          currentSet: 1,
          isPaused: false,
          elapsedSeconds: 0
        });

        return {
          sessionId: d.sessionId,
          status: d.status || 'InProgress',
          exercisesInSession
        };
      })
    );
  }

  updateSessionProgress(exerciseIndex: number, set: number): void {
    const s = this.activeSessionSignal();
    if (!s) return;
    this.activeSessionSignal.set({
      ...s,
      currentExerciseIndex: exerciseIndex,
      currentSet: set
    });
  }

  setSessionPaused(isPaused: boolean): void {
    const s = this.activeSessionSignal();
    if (!s) return;
    this.activeSessionSignal.set({ ...s, isPaused });
  }

  tickSessionSecond(): void {
    const s = this.activeSessionSignal();
    if (!s || s.isPaused) return;
    this.activeSessionSignal.set({
      ...s,
      elapsedSeconds: s.elapsedSeconds + 1
    });
  }

  finishSession(): WorkoutCompletionRequest | null {
    const s = this.activeSessionSignal();
    if (!s) return null;

    const durationMinutes = Math.max(1, Math.round(s.elapsedSeconds / 60));
    const completion: WorkoutCompletionRequest = {
      workoutId: s.workout.workoutId,
      sessionId: s.sessionId,
      durationInMinutes: durationMinutes,
      caloriesBurned: Math.round(durationMinutes * 9.2),
      exercisesCompleted: (s.workout.exercises || []).map(ex => ({
        exerciseId: ex.exerciseId,
        setsCompleted: ex.setsDefault || 3,
        repsCompleted: ex.repsDefault || 10,
        weightUsed: 0
      })),
      rating: 5,
      notes: 'Great workout session finished!'
    };

    this.activeSessionSignal.set(null);
    return completion;
  }

  cancelSession(): void {
    this.activeSessionSignal.set(null);
  }
}
