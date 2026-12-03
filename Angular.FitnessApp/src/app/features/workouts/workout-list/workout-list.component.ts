import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, catchError, debounceTime, distinctUntilChanged, EMPTY, of, Subject, switchMap } from 'rxjs';
import { WorkoutFilterParams, WorkoutService } from '../../../core/services/workout.service';
import { FceService } from '../../../core/services/fce.service';
import {
  BackendExerciseSummaryViewModel,
  WorkOutCategory,
  WorkOutDifficulty,
  WorkoutDetails
} from '../../../core/models/workout.models';
import { FitnessGoal, FitnessPlanConfigResponse, PlanStatus } from '../../../core/models/fce.models';
import { PaginatedResult } from '../../../core/models/api-response.model';
import { IconComponent } from '../../../shared/components/icon/icon.component';

type GymTab = 'workouts' | 'exercises' | 'plans';

@Component({
  selector: 'app-workout-list',
  imports: [RouterLink, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workout-list.html'
})
export class WorkoutListComponent implements OnInit {
  workoutService = inject(WorkoutService);
  private fceService = inject(FceService);
  private destroyRef = inject(DestroyRef);

  readonly pageSize = 12;

  activeTab = signal<GymTab>('workouts');

  // Workouts tab state
  searchQuery = signal<string>('');
  selectedCategory = signal<string>('all');
  selectedDifficulty = signal<string>('all');
  currentPage = signal<number>(1);
  isLoadingWorkouts = signal<boolean>(false);
  private workoutsResult = signal<WorkoutDetails[]>([]);
  readonly filteredWorkouts = this.workoutsResult.asReadonly();
  readonly hasMore = computed(() => this.workoutsResult().length === this.pageSize);

  // Exercise library tab state
  exercises = signal<BackendExerciseSummaryViewModel[]>([]);
  exercisesPage = signal<number>(1);
  isLoadingExercises = signal<boolean>(false);
  activeExerciseModal = signal<BackendExerciseSummaryViewModel | null>(null);
  isLoadingExerciseDetail = signal<boolean>(false);
  readonly hasMoreExercises = computed(() => this.exercises().length === this.pageSize);

  // Plan configs tab state
  planConfigs = signal<FitnessPlanConfigResponse[]>([]);
  planConfigsMeta = signal<Omit<PaginatedResult<FitnessPlanConfigResponse>, 'items'> | null>(null);
  selectedPlanGoal = signal<string>('all');
  selectedPlanStatus = signal<string>('all');
  planConfigsPage = signal<number>(1);
  isLoadingPlanConfigs = signal<boolean>(false);

  private searchInput$ = new Subject<string>();
  private filterTrigger$ = new BehaviorSubject<WorkoutFilterParams>({
    page: 1,
    pageSize: this.pageSize,
    category: 'all',
    difficulty: 'all',
    search: ''
  });
  private exercisesTrigger$ = new Subject<number>();
  private exerciseDetailTrigger$ = new Subject<number>();
  private planConfigsTrigger$ = new Subject<{ goal: string; status: string; page: number }>();

  categories = [
    { value: 'all', label: 'All Muscles' },
    { value: WorkOutCategory.Chest, label: 'Chest' },
    { value: WorkOutCategory.Back, label: 'Back' },
    { value: WorkOutCategory.Legs, label: 'Legs' },
    { value: WorkOutCategory.Shoulders, label: 'Shoulders' },
    { value: WorkOutCategory.FullBody, label: 'Full Body' },
    { value: WorkOutCategory.Stomach, label: 'Core / Abs' }
  ];

  difficulties = [
    { value: 'all', label: 'All Levels' },
    { value: WorkOutDifficulty.Beginner, label: 'Beginner' },
    { value: WorkOutDifficulty.Intermediate, label: 'Intermediate' },
    { value: WorkOutDifficulty.Advanced, label: 'Advanced' }
  ];

  planGoalOptions = [
    { value: 'all', label: 'All Goals' },
    { value: FitnessGoal.LoseWeight, label: 'Lose Weight' },
    { value: FitnessGoal.GetFitter, label: 'Get Fitter' },
    { value: FitnessGoal.GainWeight, label: 'Gain Weight' },
    { value: FitnessGoal.GainMoreFlexible, label: 'Flexibility' },
    { value: FitnessGoal.LearnTheBasic, label: 'Learn the Basic' }
  ];

  planStatusOptions = [
    { value: 'all', label: 'All Intensity' },
    { value: PlanStatus.Weak, label: 'Weak' },
    { value: PlanStatus.Normal, label: 'Normal' },
    { value: PlanStatus.Hard, label: 'Hard' }
  ];

  ngOnInit(): void {
    this.searchInput$.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(search => {
      this.currentPage.set(1);
      this.emitFilters({ search });
    });

    this.filterTrigger$.pipe(
      switchMap(filters => {
        this.isLoadingWorkouts.set(true);
        return this.workoutService.fetchWorkouts(filters).pipe(
          catchError(() => of([] as WorkoutDetails[]))
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(list => {
      this.isLoadingWorkouts.set(false);
      this.workoutsResult.set(list);
    });

    this.exercisesTrigger$.pipe(
      switchMap(page => {
        this.isLoadingExercises.set(true);
        return this.workoutService.fetchExercises(page, this.pageSize).pipe(
          catchError(() => of([] as BackendExerciseSummaryViewModel[]))
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(list => {
      this.isLoadingExercises.set(false);
      this.exercises.set(list);
    });

    this.exerciseDetailTrigger$.pipe(
      switchMap(id => {
        this.isLoadingExerciseDetail.set(true);
        return this.workoutService.fetchExerciseById(id).pipe(
          catchError(() => {
            this.isLoadingExerciseDetail.set(false);
            return EMPTY;
          })
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(detail => {
      this.isLoadingExerciseDetail.set(false);
      if (this.activeExerciseModal()?.exerciseId === detail.exerciseId) {
        this.activeExerciseModal.set(detail);
      }
    });

    this.planConfigsTrigger$.pipe(
      switchMap(({ goal, status, page }) => {
        this.isLoadingPlanConfigs.set(true);
        return this.fceService.getPlanConfigs({ goal, status, page, pageSize: this.pageSize }).pipe(
          catchError(() => of(null))
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(res => {
      this.isLoadingPlanConfigs.set(false);
      if (res?.isSuccess && res.data) {
        this.planConfigs.set(res.data.items || []);
        this.planConfigsMeta.set({
          page: res.data.page,
          pageSize: res.data.pageSize,
          totalCount: res.data.totalCount,
          totalPages: res.data.totalPages,
          hasNextPage: res.data.hasNextPage,
          hasPreviousPage: res.data.hasPreviousPage
        });
      } else {
        this.planConfigs.set([]);
        this.planConfigsMeta.set(null);
      }
    });

    if (this.workoutService.workoutPlans().length === 0) {
      this.workoutService.fetchWorkoutPlans().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });
    }
  }

  switchTab(tab: GymTab): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    if (tab === 'exercises' && this.exercises().length === 0) {
      this.exercisesTrigger$.next(this.exercisesPage());
    } else if (tab === 'plans' && this.planConfigs().length === 0) {
      this.emitPlanConfigs();
    }
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.searchInput$.next(value);
  }

  clearSearch(): void {
    this.searchQuery.set('');
    this.currentPage.set(1);
    this.emitFilters({ search: '' });
  }

  selectCategory(category: string): void {
    if (this.selectedCategory() === category) return;
    this.selectedCategory.set(category);
    this.currentPage.set(1);
    this.emitFilters();
  }

  selectDifficulty(difficulty: string): void {
    if (this.selectedDifficulty() === difficulty) return;
    this.selectedDifficulty.set(difficulty);
    this.currentPage.set(1);
    this.emitFilters();
  }

  goToPage(page: number): void {
    if (page < 1 || page === this.currentPage()) return;
    this.currentPage.set(page);
    this.emitFilters();
  }

  resetFilters(): void {
    this.searchQuery.set('');
    this.selectedCategory.set('all');
    this.selectedDifficulty.set('all');
    this.currentPage.set(1);
    this.emitFilters({ search: '' });
  }

  // Exercise Library actions
  goToExercisesPage(page: number): void {
    if (page < 1 || page === this.exercisesPage()) return;
    this.exercisesPage.set(page);
    this.exercisesTrigger$.next(page);
  }

  openExerciseDetail(exercise: BackendExerciseSummaryViewModel): void {
    this.activeExerciseModal.set(exercise);
    this.exerciseDetailTrigger$.next(exercise.exerciseId);
  }

  closeExerciseDetail(): void {
    this.activeExerciseModal.set(null);
  }

  // Fitness Plan Config actions
  selectPlanGoal(goal: string): void {
    if (this.selectedPlanGoal() === goal) return;
    this.selectedPlanGoal.set(goal);
    this.planConfigsPage.set(1);
    this.emitPlanConfigs();
  }

  selectPlanStatus(status: string): void {
    if (this.selectedPlanStatus() === status) return;
    this.selectedPlanStatus.set(status);
    this.planConfigsPage.set(1);
    this.emitPlanConfigs();
  }

  goToPlanConfigsPage(page: number): void {
    if (page < 1 || page === this.planConfigsPage()) return;
    this.planConfigsPage.set(page);
    this.emitPlanConfigs();
  }

  private emitFilters(overrides?: Partial<WorkoutFilterParams>): void {
    this.filterTrigger$.next({
      page: this.currentPage(),
      pageSize: this.pageSize,
      category: this.selectedCategory(),
      difficulty: this.selectedDifficulty(),
      search: this.searchQuery(),
      ...overrides
    });
  }

  private emitPlanConfigs(): void {
    this.planConfigsTrigger$.next({
      goal: this.selectedPlanGoal(),
      status: this.selectedPlanStatus(),
      page: this.planConfigsPage()
    });
  }
}
