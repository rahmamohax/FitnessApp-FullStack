import { Component, ChangeDetectionStrategy, DestroyRef, inject, signal, OnInit, OnDestroy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, EMPTY, map, switchMap } from 'rxjs';
import { WorkoutService } from '../../../core/services/workout.service';
import { ProgressService } from '../../../core/services/progress.service';
import { ToastService } from '../../../core/services/toast.service';
import { WorkoutDetails, Exercise } from '../../../core/models/workout.models';
import { ExerciseCompletedDto } from '../../../core/models/progress.models';
import { IconComponent } from '../../../shared/components/icon/icon.component';

@Component({
  selector: 'app-workout-details',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workout-details.html'
})
export class WorkoutDetailsComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private workoutService = inject(WorkoutService);
  private progressService = inject(ProgressService);
  private toastService = inject(ToastService);
  private destroyRef = inject(DestroyRef);

  workout = signal<WorkoutDetails | null>(null);
  isFavorite = signal<boolean>(false);

  // Active workout runner state
  isSessionActive = signal<boolean>(false);
  isCompleting = signal<boolean>(false);
  sessionSeconds = signal<number>(0);
  currentExerciseIndex = signal<number>(0);
  currentSet = signal<number>(1);
  isResting = signal<boolean>(false);
  restSecondsLeft = signal<number>(0);

  // Celebration modal
  showCelebrationModal = signal<boolean>(false);
  completedDurationMinutes = signal<number>(0);
  completedCalories = signal<number>(0);

  private timerInterval: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map(params => {
        const idParam = params.get('id');
        const parsed = idParam ? parseInt(idParam, 10) : 1;
        return Number.isNaN(parsed) ? 1 : parsed;
      }),
      switchMap(workoutId => {
        const cached = this.workoutService.getWorkoutById(workoutId);
        if (cached) {
          this.workout.set(cached);
        }
        return this.workoutService.fetchWorkoutById(workoutId).pipe(
          catchError(() => EMPTY)
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(details => {
      this.workout.set(details);
    });
  }

  ngOnDestroy(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  currentExercise(): Exercise | null {
    const w = this.workout();
    if (!w) return null;
    return w.exercises[this.currentExerciseIndex()] || null;
  }

  toggleFavorite(): void {
    this.isFavorite.update(v => !v);
    this.toastService.info(this.isFavorite() ? 'Added to favorites' : 'Removed from favorites');
  }

  startSession(): void {
    const w = this.workout();
    if (!w) return;

    this.workoutService.startSession(
      w.workoutId,
      w.difficulty as string,
      w.durationInMinutes
    ).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.isSessionActive.set(true);
        this.sessionSeconds.set(0);
        this.currentExerciseIndex.set(0);
        this.currentSet.set(1);
        this.isResting.set(false);

        if (this.timerInterval) clearInterval(this.timerInterval);
        this.timerInterval = setInterval(() => {
          this.sessionSeconds.update(s => s + 1);
          if (this.isResting() && this.restSecondsLeft() > 0) {
            this.restSecondsLeft.update(r => r - 1);
            if (this.restSecondsLeft() === 0) {
              this.isResting.set(false);
              this.toastService.info('Rest finished! Time for next set.', 'Ready');
            }
          }
        }, 1000);

        this.toastService.success(`Session started! Let's get moving!`, 'Workout In Progress');
      },
      error: () => {
        // Error toast handled globally by errorInterceptor
      }
    });
  }

  completeSet(): void {
    const ex = this.currentExercise();
    if (!ex) return;

    if (this.isResting()) {
      this.isResting.set(false);
    }

    if (this.currentSet() < ex.setsDefault) {
      this.currentSet.update(s => s + 1);
      this.isResting.set(true);
      this.restSecondsLeft.set(ex.restTimeInSeconds);
    } else {
      const w = this.workout();
      if (!w) return;
      if (this.currentExerciseIndex() < w.exercises.length - 1) {
        this.currentExerciseIndex.update(i => i + 1);
        this.currentSet.set(1);
        this.isResting.set(true);
        this.restSecondsLeft.set(60);
        this.toastService.success(`Great job on ${ex.name}! Up next: ${w.exercises[this.currentExerciseIndex()].name}`);
      } else {
        this.finishEarly();
      }
    }
  }

  addRestTime(seconds: number): void {
    this.restSecondsLeft.update(r => r + seconds);
  }

  finishEarly(): void {
    if (this.isCompleting()) return;
    const w = this.workout();
    if (!w) return;

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }

    const durMins = Math.max(1, Math.round(this.sessionSeconds() / 60));
    const burnPerMin = (w.caloriesBurn && w.durationInMinutes) ? (w.caloriesBurn / w.durationInMinutes) : 8.5;
    const calories = Math.max(1, Math.round(durMins * burnPerMin));

    this.completedDurationMinutes.set(durMins);
    this.completedCalories.set(calories);
    const activeSess = this.workoutService.activeSession();

    const exercisesCompleted: ExerciseCompletedDto[] = [];
    if (w.exercises && w.exercises.length > 0) {
      const maxIdx = Math.min(this.currentExerciseIndex(), w.exercises.length - 1);
      for (let i = 0; i <= maxIdx; i++) {
        const ex = w.exercises[i];
        const isCurrent = i === this.currentExerciseIndex();
        const sets = isCurrent ? Math.min(this.currentSet(), ex.setsDefault) : ex.setsDefault;
        exercisesCompleted.push({
          exerciseId: ex.exerciseId,
          setsCompleted: sets > 0 ? sets : 1,
          repsCompleted: ex.repsDefault || 10,
          weightUsed: 0
        });
      }
    }

    this.isCompleting.set(true);
    this.progressService.logWorkoutCompletion(
      {
        workoutId: w.workoutId,
        sessionId: activeSess?.sessionId || `sess_${Date.now()}`,
        durationInMinutes: durMins,
        caloriesBurned: calories,
        exercisesCompleted
      },
      w.name
    ).pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        this.isCompleting.set(false);
        if (res.isSuccess) {
          this.isSessionActive.set(false);
          this.workoutService.cancelSession();
          this.showCelebrationModal.set(true);
        }
      },
      error: () => {
        this.isCompleting.set(false);
      }
    });
  }

  cancelSession(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    this.isSessionActive.set(false);
    this.workoutService.cancelSession();
    this.toastService.warning('Workout session canceled.');
  }

  dismissCelebration(): void {
    this.showCelebrationModal.set(false);
    this.router.navigate(['/app/home']);
  }

  formatTimer(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
}
