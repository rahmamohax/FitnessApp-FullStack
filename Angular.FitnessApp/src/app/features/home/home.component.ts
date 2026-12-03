import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, OnInit, computed } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ProfileService } from '../../core/services/profile.service';
import { WorkoutService } from '../../core/services/workout.service';
import { NutritionService } from '../../core/services/nutrition.service';
import { ProgressService } from '../../core/services/progress.service';
import { ToastService } from '../../core/services/toast.service';
import { IconComponent } from '../../shared/components/icon/icon.component';
import { SmartCoachService } from '../../core/services/smart-coach.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.html',
  styles: [`
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .animate-fade-in {
      animation: fadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
  `]
})
export class HomeComponent implements OnInit {
  profileService = inject(ProfileService);
  workoutService = inject(WorkoutService);
  nutritionService = inject(NutritionService);
  progressService = inject(ProgressService);
  smartCoachService = inject(SmartCoachService);
  private toastService = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  feed = computed(() => this.smartCoachService.homeFeed());

  proteinPercent = computed(() => {
    const t = this.nutritionService.dailyTracker();
    if (!t.proteinTarget) return 0;
    return Math.min(100, Math.round((t.proteinConsumed / t.proteinTarget) * 100));
  });

  carbsPercent = computed(() => {
    const t = this.nutritionService.dailyTracker();
    if (!t.carbsTarget) return 0;
    return Math.min(100, Math.round((t.carbsConsumed / t.carbsTarget) * 100));
  });

  currentMonthYear = computed(() =>
    new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  );

  weekDays = computed(() => {
    const today = new Date();
    const currentDayOfWeek = today.getDay();
    const monday = new Date(today);
    const diff = (currentDayOfWeek + 6) % 7;
    monday.setDate(today.getDate() - diff);

    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return labels.map((label, index) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + index);
      const isPastOrToday = d <= today;
      return {
        label,
        date: d.getDate().toString(),
        completed: isPastOrToday && index <= diff,
      };
    });
  });

  selectedDayIndex = signal<number>((new Date().getDay() + 6) % 7);

  featuredWorkout = computed(() => {
    const feed = this.smartCoachService.homeFeed();
    const suggested = feed?.suggestedWorkouts;
    if (suggested && suggested.length > 0) {
      const firstId = suggested[0].workoutId;
      const matched = this.workoutService.workouts().find(w => w.workoutId === firstId);
      if (matched) return matched;
    }
    return this.workoutService.workouts()[0];
  });

  popularWorkouts = computed(() => {
    const feed = this.smartCoachService.homeFeed();
    const suggested = feed?.suggestedWorkouts;
    if (suggested && suggested.length > 1) {
      const suggestedIds = new Set(suggested.slice(1).map(s => s.workoutId));
      const matched = this.workoutService.workouts().filter(w => suggestedIds.has(w.workoutId));
      if (matched.length > 0) return matched;
    }
    return this.workoutService.workouts().slice(1, 4);
  });

  ngOnInit(): void {
    if (this.workoutService.workouts().length === 0) {
      this.workoutService.fetchWorkouts().pipe(
        takeUntilDestroyed(this.destroyRef)
      ).subscribe({ error: () => {} });
    }

    this.smartCoachService.fetchHomeFeed().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({ error: () => {} });
  }

  addWater(): void {
    this.nutritionService.addWater(250);
    this.toastService.success('Added 250ml water intake!', 'Hydration');
  }
}
