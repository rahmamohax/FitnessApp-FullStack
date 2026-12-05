import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { isWorkoutServicePlanId, WorkoutPlanDetailsComponent } from './workout-plan-details.component';
import { environment } from '../../../../environments/environment';

const api = environment.apiUrl;

function envelope<T>(data: T): object {
  return { isSuccess: true, message: '', statusCode: 200, timestamp: '', data };
}

describe('WorkoutPlanDetailsComponent', () => {
  let http: HttpTestingController | undefined;
  let backend: HttpTestingController;

  function create(planId: string): WorkoutPlanDetailsComponent {
    TestBed.configureTestingModule({
      imports: [WorkoutPlanDetailsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ planId })) } }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    backend = http;
    const fixture = TestBed.createComponent(WorkoutPlanDetailsComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => {
    http?.verify();
    http = undefined;
    TestBed.resetTestingModule();
  });

  it('tells the two plan ID spaces apart', () => {
    expect(isWorkoutServicePlanId('plan-core-conditioning')).toBe(true);
    expect(isWorkoutServicePlanId('get-fitter-hard')).toBe(false);
  });

  it('loads a Workout-service plan from the Workout service, not FCE', () => {
    const component = create('plan-core-conditioning');

    backend.expectNone(r => r.url.includes('/fitness/'));
    backend.expectOne(`${api}/workout-plans/plan-core-conditioning`).flush(envelope({
      planId: 'plan-core-conditioning', name: 'Core & Conditioning', description: 'd', goal: 'GetFitter', status: 'Active', difficulty: 'beginner'
    }));
    backend.expectOne(`${api}/workouts/by-plan/plan-core-conditioning`).flush(envelope([]));

    expect(component.notFound()).toBe(false);
    expect(component.displayName()).toBe('Core & Conditioning');
    expect(component.planConfig()).toBeNull();
  });

  it('loads an FCE plan from FCE and its workouts from the Workout service', () => {
    const component = create('get-fitter-hard');

    backend.expectNone(`${api}/workout-plans/get-fitter-hard`);
    const cfg = backend.expectOne(r => r.url.includes('/fitness/') && r.url.includes('get-fitter-hard'));
    cfg.flush(envelope({
      planId: 'get-fitter-hard', planName: 'Advanced Fitness', description: 'd', goal: 'GetFitter', status: 'Hard',
      minCalorie: 2501, maxCalorie: 9999, estimatedDuration: '10 weeks', workoutsPerWeek: 5, programType: 'x'
    }));
    backend.expectOne(`${api}/workouts/by-plan/get-fitter-hard`).flush(envelope([]));

    expect(component.displayName()).toBe('Advanced Fitness');
    expect(component.planConfig()?.workoutsPerWeek).toBe(5);
  });
});
