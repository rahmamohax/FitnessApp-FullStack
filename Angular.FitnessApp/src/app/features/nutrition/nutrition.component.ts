import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, catchError, EMPTY, of, Subject, switchMap } from 'rxjs';
import { NutritionService } from '../../core/services/nutrition.service';
import { ToastService } from '../../core/services/toast.service';
import { Meal, MealType } from '../../core/models/nutrition.models';
import { IconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-nutrition',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nutrition.html'
})
export class NutritionComponent implements OnInit {
  nutritionService = inject(NutritionService);
  private toastService = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  selectedMealTab = signal<string>('all');
  activeMealModal = signal<Meal | null>(null);

  private tabTrigger$ = new BehaviorSubject<string>('all');
  private mealDetailTrigger$ = new Subject<number>();

  mealTabs = [
    { value: 'all', label: 'All Recipes' },
    { value: MealType.Breakfast, label: 'Breakfast' },
    { value: MealType.Lunch, label: 'Lunch' },
    { value: MealType.Dinner, label: 'Dinner' },
    { value: MealType.Snack, label: 'Snacks & Shakes' }
  ];

  ngOnInit(): void {
    this.tabTrigger$.pipe(
      switchMap(tab =>
        this.nutritionService.fetchMealRecommendations({ mealType: tab }).pipe(
          catchError(() => of([] as Meal[]))
        )
      ),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe();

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
    this.toastService.success(`Logged ${meal.name} (+${meal.calories} kcal)`, 'Meal Logged');
  }

  logMealAndClose(meal: Meal): void {
    this.logMeal(meal);
    this.closeMealDetails();
  }

  addWater(): void {
    this.nutritionService.addWater(250);
    this.toastService.success('Added 250ml water intake!', 'Hydration');
  }
}
