import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, computed, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, catchError, debounceTime, distinctUntilChanged, of, Subject, switchMap } from 'rxjs';
import { WorkoutFilterParams, WorkoutService } from '../../../core/services/workout.service';
import { WorkOutCategory, WorkOutDifficulty, WorkoutDetails } from '../../../core/models/workout.models';
import { IconComponent } from '../../../shared/components/icon/icon.component';

@Component({
  selector: 'app-workout-list',
  imports: [RouterLink, FormsModule, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workout-list.html'
})
export class WorkoutListComponent implements OnInit {
  workoutService = inject(WorkoutService);
  private destroyRef = inject(DestroyRef);

  readonly pageSize = 6;

  searchQuery = signal<string>('');
  selectedCategory = signal<string>('all');
  selectedDifficulty = signal<string>('all');
  currentPage = signal<number>(1);
  private workoutsResult = signal<WorkoutDetails[]>([]);

  readonly filteredWorkouts = this.workoutsResult.asReadonly();
  readonly hasMore = computed(() => this.workoutsResult().length === this.pageSize);

  private searchInput$ = new Subject<string>();
  private filterTrigger$ = new BehaviorSubject<WorkoutFilterParams>({
    page: 1,
    pageSize: this.pageSize,
    category: 'all',
    difficulty: 'all',
    search: ''
  });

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
      switchMap(filters =>
        this.workoutService.fetchWorkouts(filters).pipe(
          catchError(() => of([] as WorkoutDetails[]))
        )
      ),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(list => {
      this.workoutsResult.set(list);
    });

    if (this.workoutService.workoutPlans().length === 0) {
      this.workoutService.fetchWorkoutPlans().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });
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
}
