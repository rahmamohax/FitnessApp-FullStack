import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, catchError, EMPTY, of, Subject, switchMap } from 'rxjs';
import { NutritionService } from '../../core/services/nutrition.service';
import { ToastService } from '../../core/services/toast.service';
import { Meal, MealPlansResponse, MealType } from '../../core/models/nutrition.models';
import { PaginatedResult } from '../../core/models/api-response.model';
import { IconComponent } from '../../shared/components/icon/icon.component';

type NutritionSection = 'recipes' | 'meal-plans';

@Component({
  selector: 'app-nutrition',
  imports: [IconComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nutrition.html'
})
export class NutritionComponent implements OnInit {
  nutritionService = inject(NutritionService);
  private toastService = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  activeSection = signal<NutritionSection>('recipes');

  // Recommended recipes state
  selectedMealTab = signal<string>('all');
  activeMealModal = signal<Meal | null>(null);
  isLoadingMeals = signal<boolean>(false);

  // Meal plans discovery state
  mealPlansResult = signal<MealPlansResponse[]>([]);
  mealPlansMeta = signal<Omit<PaginatedResult<MealPlansResponse>, 'items'> | null>(null);
  isLoadingMealPlans = signal<boolean>(false);
  mealPlansPage = signal<number>(1);
  activeCalorieFilter = signal<number | null>(null);
  calorieInput: number | null = null;
  expandedPlanName = signal<string | null>(null);

  private tabTrigger$ = new BehaviorSubject<string>('all');
  private mealDetailTrigger$ = new Subject<number>();
  private mealPlansTrigger$ = new Subject<{ calorie: number | null; page: number }>();

  mealTabs = [
    { value: 'all', label: 'All Recipes' },
    { value: MealType.Breakfast, label: 'Breakfast' },
    { value: MealType.Lunch, label: 'Lunch' },
    { value: MealType.Dinner, label: 'Dinner' },
    { value: MealType.Snack, label: 'Snacks & Shakes' }
  ];

  ngOnInit(): void {
    this.calorieInput = this.nutritionService.dailyTracker().calorieTarget;

    this.tabTrigger$.pipe(
      switchMap(tab => {
        this.isLoadingMeals.set(true);
        return this.nutritionService.fetchMealRecommendations({ mealType: tab }).pipe(
          catchError(() => of([] as Meal[]))
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.isLoadingMeals.set(false);
    });

    this.mealDetailTrigger$.pipe(
      switchMap(mealId =>
        this.nutritionService.fetchMealDetails(mealId).pipe(
          catchError(() => EMPTY)
        )
      ),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(fullMeal => {
      if (this.activeMealModal()?.mealId === fullMeal.mealId) {
        this.activeMealModal.set(fullMeal);
      }
    });

    this.mealPlansTrigger$.pipe(
      switchMap(({ calorie, page }) => {
        this.isLoadingMealPlans.set(true);
        const obs$ = calorie && calorie > 0
          ? this.nutritionService.fetchMealPlansByCalories(calorie, page, 9)
          : this.nutritionService.fetchMealPlansPaged(page, 9);
        return obs$.pipe(catchError(() => of(null)));
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(paged => {
      this.isLoadingMealPlans.set(false);
      if (paged) {
        this.mealPlansResult.set(paged.items || []);
        this.mealPlansMeta.set({
          page: paged.page,
          pageSize: paged.pageSize,
          totalCount: paged.totalCount,
          totalPages: paged.totalPages,
          hasNextPage: paged.hasNextPage,
          hasPreviousPage: paged.hasPreviousPage
        });
      } else {
        this.mealPlansResult.set([]);
        this.mealPlansMeta.set(null);
      }
    });
  }

  switchSection(section: NutritionSection): void {
    if (this.activeSection() === section) return;
    this.activeSection.set(section);
    if (section === 'meal-plans' && this.mealPlansResult().length === 0) {
      this.mealPlansTrigger$.next({ calorie: this.activeCalorieFilter(), page: this.mealPlansPage() });
    }
  }

  selectMealTab(tab: string): void {
    if (this.selectedMealTab() === tab) return;
    this.selectedMealTab.set(tab);
    this.tabTrigger$.next(tab);
  }

  filteredMeals = computed(() => {
    return this.nutritionService.getMealsByType(this.selectedMealTab());
  });

  openMealDetails(meal: Meal): void {
    this.activeMealModal.set(meal);
    this.mealDetailTrigger$.next(meal.mealId);
  }

  closeMealDetails(): void {
    this.activeMealModal.set(null);
  }

  logMeal(meal: Meal): void {
    this.nutritionService.logMeal(meal);
    this.toastService.success(`Logged ${meal.name} (+${meal.calories} kcal) on this device`, 'Meal Logged');
  }

  logMealAndClose(meal: Meal): void {
    this.logMeal(meal);
    this.closeMealDetails();
  }

  addWater(): void {
    this.nutritionService.addWater(250);
    this.toastService.success('Added 250ml water intake on this device!', 'Hydration');
  }

  // Meal plans filtering actions
  filterPlansByCalories(): void {
    const val = Number(this.calorieInput);
    if (!val || Number.isNaN(val) || val <= 0) {
      this.toastService.error('Please enter a positive calorie target.', 'Validation Error');
      return;
    }
    this.activeCalorieFilter.set(Math.round(val));
    this.mealPlansPage.set(1);
    this.mealPlansTrigger$.next({ calorie: Math.round(val), page: 1 });
  }

  matchMyTargetCalories(): void {
    const target = this.nutritionService.dailyTracker().calorieTarget;
    this.calorieInput = target;
    this.activeCalorieFilter.set(target);
    this.mealPlansPage.set(1);
    this.mealPlansTrigger$.next({ calorie: target, page: 1 });
  }

  clearCalorieFilter(): void {
    this.activeCalorieFilter.set(null);
    this.mealPlansPage.set(1);
    this.mealPlansTrigger$.next({ calorie: null, page: 1 });
  }

  goToMealPlansPage(page: number): void {
    if (page < 1 || page === this.mealPlansPage()) return;
    this.mealPlansPage.set(page);
    this.mealPlansTrigger$.next({ calorie: this.activeCalorieFilter(), page });
  }

  togglePlanSchedule(planName: string): void {
    this.expandedPlanName.update(current => (current === planName ? null : planName));
  }
}
