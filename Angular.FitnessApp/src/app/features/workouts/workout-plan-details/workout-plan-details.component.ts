import { Component, ChangeDetectionStrategy, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { WorkoutService } from '../../../core/services/workout.service';
import { FceService } from '../../../core/services/fce.service';
import { WorkoutDetails, WorkoutPlan } from '../../../core/models/workout.models';
import { PlanConfigDetailResponse } from '../../../core/models/fce.models';
import { IconComponent } from '../../../shared/components/icon/icon.component';

@Component({
  selector: 'app-workout-plan-details',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './workout-plan-details.html'
})
export class WorkoutPlanDetailsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private workoutService = inject(WorkoutService);
  private fceService = inject(FceService);
  private destroyRef = inject(DestroyRef);

  isLoading = signal<boolean>(true);
  planId = signal<string>('');
  workoutPlan = signal<WorkoutPlan | null>(null);
  planConfig = signal<PlanConfigDetailResponse | null>(null);
  workouts = signal<WorkoutDetails[]>([]);
  notFound = signal<boolean>(false);

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map(params => params.get('planId') || ''),
      switchMap(planId => {
        this.planId.set(planId);
        this.isLoading.set(true);
        this.notFound.set(false);
        if (!planId) {
          this.isLoading.set(false);
          this.notFound.set(true);
          return of(null);
        }

        return forkJoin({
          workoutPlan: this.workoutService.fetchWorkoutPlanById(planId).pipe(catchError(() => of(null))),
          planConfig: this.fceService.getPlanConfigDetail(planId).pipe(
            map(res => (res.isSuccess ? res.data : null)),
            catchError(() => of(null))
          ),
          workouts: this.workoutService.fetchWorkoutsByPlan(planId).pipe(catchError(() => of([] as WorkoutDetails[])))
        });
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(result => {
      this.isLoading.set(false);
      if (!result) return;

      this.workoutPlan.set(result.workoutPlan);
      this.planConfig.set(result.planConfig);
      this.workouts.set(result.workouts);
      this.notFound.set(!result.workoutPlan && !result.planConfig && result.workouts.length === 0);
    });
  }

  displayName(): string {
    return this.planConfig()?.planName || this.workoutPlan()?.name || `Plan ${this.planId()}`;
  }

  displayDescription(): string {
    return (
      this.planConfig()?.description ||
      this.workoutPlan()?.description ||
      'Structured training plan synced with your fitness configuration.'
    );
  }

  displayGoal(): string {
    return this.planConfig()?.goal || this.workoutPlan()?.goal || 'General Fitness';
  }

  displayStatus(): string {
    return this.planConfig()?.status || this.workoutPlan()?.status || '';
  }
}
