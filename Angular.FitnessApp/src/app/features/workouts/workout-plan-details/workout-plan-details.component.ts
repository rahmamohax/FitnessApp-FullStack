import { Component, ChangeDetectionStrategy, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { WorkoutService } from '../../../core/services/workout.service';
import { FceService } from '../../../core/services/fce.service';
import { WorkoutDetails, WorkoutPlan } from '../../../core/models/workout.models';
import { PlanConfigDetailResponse } from '../../../core/models/fce.models';

/** Workout-service plan IDs are "plan-…"; anything else is an FCE plan configuration ID. */
export function isWorkoutServicePlanId(planId: string): boolean {
  return planId.startsWith('plan-');
}

/** Header fields the screen shows for either kind of plan. */
interface PlanSummary {
  name: string;
  description: string;
  goal: string;
  status: string;
}

function fromWorkoutPlan(plan: WorkoutPlan): PlanSummary {
  return {
    name: plan.name,
    description: plan.description ?? '',
    goal: plan.goal ?? '',
    status: plan.difficulty ?? ''
  };
}

function fromPlanConfig(cfg: PlanConfigDetailResponse): PlanSummary {
  return { name: cfg.planName, description: cfg.description, goal: cfg.goal, status: cfg.status };
}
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
  /** FCE configuration: only for FCE plan IDs; drives the metadata cards. */
  planConfig = signal<PlanConfigDetailResponse | null>(null);
  plan = signal<PlanSummary | null>(null);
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

        // Two ID spaces reach this screen: Workout-service plans ("plan-foundation") from the
        // workouts tab, and FCE plan configurations ("get-fitter-hard") from the recommended
        // plan. Ask the service that owns the ID for the plan itself; the Workout service
        // resolves FCE IDs to matching workouts.
        const plan$ = isWorkoutServicePlanId(planId)
          ? this.workoutService.fetchWorkoutPlanById(planId).pipe(
              map(plan => ({ summary: fromWorkoutPlan(plan), config: null })),
              catchError(() => of(null))
            )
          : this.fceService.getPlanConfigDetail(planId).pipe(
              map(res => (res.isSuccess && res.data
                ? { summary: fromPlanConfig(res.data), config: res.data }
                : null)),
              catchError(() => of(null))
            );

        return forkJoin({
          plan: plan$,
          workouts: this.workoutService.fetchWorkoutsByPlan(planId).pipe(
            catchError(() => of([] as WorkoutDetails[]))
          )
        });
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(result => {
      this.isLoading.set(false);
      if (!result) return;

      this.plan.set(result.plan?.summary ?? null);
      this.planConfig.set(result.plan?.config ?? null);
      this.workouts.set(result.workouts);
      this.notFound.set(!result.plan && result.workouts.length === 0);
    });
  }

  displayName(): string {
    return this.plan()?.name || `Plan ${this.planId()}`;
  }

  displayDescription(): string {
    return (
      this.plan()?.description ||
      'Structured training plan synced with your fitness configuration.'
    );
  }

  displayGoal(): string {
    return this.plan()?.goal || 'General Fitness';
  }

  displayStatus(): string {
    return this.plan()?.status || '';
  }
}
