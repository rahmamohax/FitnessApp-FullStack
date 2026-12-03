import { Injectable, signal, computed, inject, effect } from '@angular/core';
import {
  DailyNutritionSummary,
  GetMealRecommendationsResponse,
  Meal,
  MealDetailsResponse,
  MealPlansResponse,
  MealRecommendationDto,
  MealType
} from '../models/nutrition.models';
import { ProfileService } from './profile.service';
import { AuthService } from './auth.service';
import { ApiResponse, PaginatedResult } from '../models/api-response.model';
import { environment } from '../../../environments/environment';
import { HttpClient, HttpParams } from '@angular/common/http';
import { catchError, forkJoin, map, Observable, of } from 'rxjs';

const ALL_MEAL_TYPES: MealType[] = [
  MealType.Breakfast,
  MealType.Lunch,
  MealType.Dinner,
  MealType.Snack
];

@Injectable({
  providedIn: 'root'
})
export class NutritionService {
  private readonly apiUrl = `${environment.apiUrl}/nutrition`;
  private readonly STORAGE_PREFIX = 'super_fitness_nutrition_';
  private http = inject(HttpClient);
  private profileService = inject(ProfileService);
  private authService = inject(AuthService);

  private readonly defaultMealImages: Record<string, string> = {
    breakfast: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=800&q=80',
    lunch: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
    dinner: 'https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80',
    snack: 'https://images.unsplash.com/photo-1553530666-ba11a7da3888?auto=format&fit=crop&w=800&q=80',
  };

  private mealsSignal = signal<Meal[]>([]);
  private mealPlansSignal = signal<MealPlansResponse[]>([]);
  private dailyTrackerSignal = signal<DailyNutritionSummary>(this.getInitialDailyTracker());
  private lastUserId: string | null = null;

  readonly meals = this.mealsSignal.asReadonly();
  readonly mealPlans = this.mealPlansSignal.asReadonly();
  readonly dailyTracker = this.dailyTrackerSignal.asReadonly();

  readonly remainingCalories = computed(() => {
    const t = this.dailyTrackerSignal();
    return Math.max(0, t.calorieTarget - t.caloriesConsumed);
  });

  constructor() {
    this.pruneStaleDailyTrackers();

    // Reset backend meal recommendations and switch daily local tracker scope when user changes
    effect(() => {
      const userId = this.authService.currentUser()?.id ?? null;
      if (this.lastUserId !== userId) {
        this.lastUserId = userId;
        this.mealsSignal.set([]);
        this.mealPlansSignal.set([]);
        this.dailyTrackerSignal.set(this.getInitialDailyTracker());
      }
    });
  }

  private getTodayDateString(): string {
    return new Date().toISOString().split('T')[0];
  }

  private getTodayKey(): string {
    const userId = this.authService.currentUser()?.id || 'guest';
    return `${this.STORAGE_PREFIX}${userId}_${this.getTodayDateString()}`;
  }

  private pruneStaleDailyTrackers(): void {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    const todaySuffix = `_${this.getTodayDateString()}`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(this.STORAGE_PREFIX) && !key.endsWith(todaySuffix)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  }

  private getInitialDailyTracker(): DailyNutritionSummary {
    const calorieTarget = this.profileService.profile()?.metrics?.calorieTarget || 2200;
    const proteinTarget = Math.round((calorieTarget * 0.3) / 4);
    const carbsTarget = Math.round((calorieTarget * 0.45) / 4);
    const fatTarget = Math.round((calorieTarget * 0.25) / 9);

    const baseTracker: DailyNutritionSummary = {
      calorieTarget,
      caloriesConsumed: 0,
      proteinTarget,
      proteinConsumed: 0,
      carbsTarget,
      carbsConsumed: 0,
      fatTarget,
      fatConsumed: 0,
      waterTargetMl: 3000,
      waterConsumedMl: 0,
      loggedMeals: []
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem(this.getTodayKey());
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as Partial<DailyNutritionSummary>;
          return {
            ...baseTracker,
            ...parsed,
            calorieTarget: baseTracker.calorieTarget,
            proteinTarget: baseTracker.proteinTarget,
            carbsTarget: baseTracker.carbsTarget,
            fatTarget: baseTracker.fatTarget
          };
        } catch {
          localStorage.removeItem(this.getTodayKey());
        }
      }
    }

    return baseTracker;
  }

  private persistDailyTracker(tracker: DailyNutritionSummary): void {
    this.dailyTrackerSignal.set(tracker);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(this.getTodayKey(), JSON.stringify(tracker));
    }
  }

  private calibrateDailyTarget(userDailyGoalCalories: number): void {
    if (userDailyGoalCalories <= 0) return;
    const roundedTarget = Math.round(userDailyGoalCalories);
    const current = this.dailyTrackerSignal();
    if (current.calorieTarget === roundedTarget) return;

    this.persistDailyTracker({
      ...current,
      calorieTarget: roundedTarget,
      proteinTarget: Math.round((roundedTarget * 0.3) / 4),
      carbsTarget: Math.round((roundedTarget * 0.45) / 4),
      fatTarget: Math.round((roundedTarget * 0.25) / 9)
    });
  }

  private mapMealRecommendation(item: MealRecommendationDto): Meal {
    const typeKey = (item.type || '').toLowerCase();
    let tags: string[] = [];
    if (item.tagsJson) {
      try {
        const parsed: unknown = JSON.parse(item.tagsJson);
        tags = Array.isArray(parsed) ? parsed.map(String) : [item.type];
      } catch {
        tags = [item.type];
      }
    }
    return {
      mealId: item.mealId,
      name: item.name,
      type: item.type,
      calories: Math.round(item.calories),
      protein: Math.round(item.protein),
      carbs: Math.round(item.carbs),
      fat: Math.round(item.fats),
      imageUrl: this.defaultMealImages[typeKey] || this.defaultMealImages['lunch'],
      prepTimeMinutes: 15,
      tags: tags.length > 0 ? tags : [item.type, `${Math.round(item.protein)}g Protein`]
    };
  }

  fetchMealRecommendations(filterParams?: {
    mealType?: MealType | string;
    maxCalories?: number;
    minProtein?: number;
    page?: number;
    pageSize?: number;
  }): Observable<Meal[]> {
    // Backend GetMealRecommendationsRequest strictly filters by a single MealType enum value.
    // When 'all' or no type is requested, query all 4 backend meal types in parallel.
    if (!filterParams?.mealType || filterParams.mealType.toLowerCase() === 'all') {
      return this.fetchAllMealRecommendations(filterParams);
    }

    let params = new HttpParams()
      .set('MealType', filterParams.mealType)
      .set('Page', (filterParams.page ?? 1).toString())
      .set('PageSize', (filterParams.pageSize ?? 20).toString());

    if (filterParams.maxCalories) {
      params = params.set('MaxCalories', filterParams.maxCalories.toString());
    }
    if (filterParams.minProtein) {
      params = params.set('MinProtein', filterParams.minProtein.toString());
    }

    return this.http.get<ApiResponse<GetMealRecommendationsResponse>>(`${this.apiUrl}/recommendations`, { params }).pipe(
      map(res => {
        const d = res.data;
        if (d?.userDailyGoalCalories) {
          this.calibrateDailyTarget(d.userDailyGoalCalories);
        }
        const items = d?.recommendedMeals?.items ?? [];
        const mapped = items.map(item => this.mapMealRecommendation(item));
        this.mealsSignal.set(mapped);
        return mapped;
      })
    );
  }

  private fetchAllMealRecommendations(filterParams?: {
    maxCalories?: number;
    minProtein?: number;
    page?: number;
    pageSize?: number;
  }): Observable<Meal[]> {
    const requests = ALL_MEAL_TYPES.map(mealType => {
      let params = new HttpParams()
        .set('MealType', mealType)
        .set('Page', (filterParams?.page ?? 1).toString())
        .set('PageSize', (filterParams?.pageSize ?? 10).toString());

      if (filterParams?.maxCalories) {
        params = params.set('MaxCalories', filterParams.maxCalories.toString());
      }
      if (filterParams?.minProtein) {
        params = params.set('MinProtein', filterParams.minProtein.toString());
      }

      return this.http
        .get<ApiResponse<GetMealRecommendationsResponse>>(`${this.apiUrl}/recommendations`, { params })
        .pipe(catchError(() => of(null)));
    });

    return forkJoin(requests).pipe(
      map(responses => {
        const seenIds = new Set<number>();
        const combined: Meal[] = [];

        for (const res of responses) {
          const d = res?.data;
          if (!d) continue;
          if (d.userDailyGoalCalories > 0) {
            this.calibrateDailyTarget(d.userDailyGoalCalories);
          }
          for (const item of d.recommendedMeals?.items ?? []) {
            if (!seenIds.has(item.mealId)) {
              seenIds.add(item.mealId);
              combined.push(this.mapMealRecommendation(item));
            }
          }
        }

        this.mealsSignal.set(combined);
        return combined;
      })
    );
  }

  fetchMealDetails(id: number): Observable<Meal> {
    return this.http.get<ApiResponse<MealDetailsResponse>>(`${this.apiUrl}/meals/${id}`).pipe(
      map(res => {
        const d = res.data;
        if (!res.isSuccess || !d) {
          throw new Error(res.message || 'Meal not found');
        }
        const typeKey = (d.type || '').toString().toLowerCase();
        const parseArray = (val: unknown): string[] => {
          if (!val) return [];
          if (Array.isArray(val)) return val.map(v => (typeof v === 'string' ? v : JSON.stringify(v)));
          if (typeof val === 'string') {
            try {
              const parsed: unknown = JSON.parse(val);
              if (Array.isArray(parsed)) return parsed.map(String);
            } catch {
              // Plain string fallback
            }
            return [val];
          }
          return [];
        };

        const existing = this.mealsSignal().find(m => m.mealId === id);
        const details: Meal = {
          mealId: id,
          name: d.name,
          type: d.type.toString(),
          calories: Math.round(d.calories),
          protein: Math.round(d.protein),
          carbs: Math.round(d.carbs),
          fat: Math.round(d.fats),
          imageUrl: existing?.imageUrl || this.defaultMealImages[typeKey] || this.defaultMealImages['lunch'],
          prepTimeMinutes: existing?.prepTimeMinutes || 20,
          ingredients: parseArray(d.ingredients),
          instructions: parseArray(d.instructions),
          tags: parseArray(d.tags)
        };

        this.mealsSignal.update(list => {
          const exists = list.some(m => m.mealId === id);
          return exists
            ? list.map(m => (m.mealId === id ? { ...m, ...details } : m))
            : [...list, details];
        });
        return details;
      })
    );
  }

  fetchMealPlans(page = 1, pageSize = 10): Observable<MealPlansResponse[]> {
    return this.fetchMealPlansPaged(page, pageSize).pipe(
      map(paged => paged.items)
    );
  }

  fetchMealPlansPaged(page = 1, pageSize = 10): Observable<PaginatedResult<MealPlansResponse>> {
    const params = new HttpParams()
      .set('Page', page.toString())
      .set('PageSize', pageSize.toString());

    return this.http.get<ApiResponse<PaginatedResult<MealPlansResponse>>>(`${this.apiUrl}/meal-plans`, { params }).pipe(
      map(res => {
        const paged: PaginatedResult<MealPlansResponse> = res.data ?? {
          items: [],
          page,
          pageSize,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false
        };
        this.mealPlansSignal.set(paged.items || []);
        return paged;
      })
    );
  }

  fetchMealPlansByCalories(calorie: number, page = 1, pageSize = 10): Observable<PaginatedResult<MealPlansResponse>> {
    const params = new HttpParams()
      .set('Calorie', Math.round(calorie).toString())
      .set('Page', page.toString())
      .set('PageSize', pageSize.toString());

    return this.http.get<ApiResponse<PaginatedResult<MealPlansResponse>>>(
      `${this.apiUrl}/meal-plans/by-calories`,
      { params }
    ).pipe(
      map(res => {
        const paged: PaginatedResult<MealPlansResponse> = res.data ?? {
          items: [],
          page,
          pageSize,
          totalCount: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false
        };
        this.mealPlansSignal.set(paged.items || []);
        return paged;
      })
    );
  }

  getMealsByType(type: MealType | string): Meal[] {
    if (!type || type.toLowerCase() === 'all') return this.mealsSignal();
    return this.mealsSignal().filter(m => m.type.toLowerCase() === type.toLowerCase());
  }

  getMealById(id: number): Meal | undefined {
    return this.mealsSignal().find(m => m.mealId === id);
  }

  /**
   * Local-only daily meal log (no backend meal logging endpoint exists).
   */
  logMeal(meal: Meal): DailyNutritionSummary {
    const current = this.dailyTrackerSignal();
    const now = new Date();
    const timeString = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated: DailyNutritionSummary = {
      ...current,
      caloriesConsumed: current.caloriesConsumed + meal.calories,
      proteinConsumed: current.proteinConsumed + meal.protein,
      carbsConsumed: current.carbsConsumed + meal.carbs,
      fatConsumed: current.fatConsumed + meal.fat,
      loggedMeals: [
        {
          ...meal,
          loggedAt: timeString
        },
        ...current.loggedMeals
      ]
    };
    this.persistDailyTracker(updated);
    return updated;
  }

  /**
   * Local-only daily water intake tracker (no backend hydration endpoint exists).
   */
  addWater(amountMl = 250): void {
    const current = this.dailyTrackerSignal();
    const updated: DailyNutritionSummary = {
      ...current,
      waterConsumedMl: current.waterConsumedMl + amountMl
    };
    this.persistDailyTracker(updated);
  }
}
