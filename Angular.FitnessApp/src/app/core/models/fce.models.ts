export enum Gender {
  None = 'None',
  Male = 'Male',
  Female = 'Female'
}

export enum FitnessGoal {
  None = 'None',
  LoseWeight = 'Lose Weight',
  GetFitter = 'Get Fitter',
  GainWeight = 'Gain Weight',
  GainMoreFlexible = 'Gain More Flexible',
  LearnTheBasic = 'Learn the Basic'
}

export enum ActivityLevel {
  None = 'None',
  Rookie = 'Rookie',
  Beginner = 'Beginner',
  Intermediate = 'Intermediate',
  Advance = 'Advance',
  TrueBeast = 'TrueBeast'
}

export enum PlanStatus {
  None = 'None',
  Weak = 'Weak',
  Normal = 'Normal',
  Hard = 'Hard'
}

export interface SubmitFitnessStatsRequest {
  userId?: string;
  weight: number; // in kg
  height: number; // in cm
  age: number;
  gender: Gender;
  goal: string;
  activityLevel: string;
}

export interface SubmitFitnessStatsResponse {
  id: number;
  userId?: string;
  weight: number; // in kg
  height: number; // in cm
  age: number;
  gender: string;
  goal: string;
  activityLevel: string;
  recordedAt: string;
}

export interface CalculateMetricsResponse {
  userId: string;
  bmr: number;
  tdee: number;
  calorieTarget: number;
  status: string;
  calculatedAt: string;
  lastUpdatedAt?: string;
}

export interface AssignFitnessPlanResponse {
  planId: string;
  planName: string;
  description: string;
  goal: string;
  status: string;
  minCalorie: number;
  maxCalorie: number;
  estimatedDuration: string;
  workoutsPerWeek: number;
  programType: string;
  assignedAt: string;
}

export interface FitnessPlanConfigResponse {
  planId: string;
  planName: string;
  description: string;
  goal: string;
  status: string;
  minCalorie: number;
  maxCalorie: number;
  estimatedDuration: string;
  workoutsPerWeek: number;
  programType: string;
}

export type PlanConfigDetailResponse = FitnessPlanConfigResponse;

export interface MetricsSnapshot {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  status: string;
}

export interface RecalculateMetricsRequest {
  reason?: string;
  newWeight?: number;
  triggeredBy?: string;
}

export interface RecalculateMetricsResponse {
  userId: string;
  previousMetrics: MetricsSnapshot;
  newMetrics: MetricsSnapshot;
  planReassignment: boolean;
}

// Client-side preview and local calculation structure
export interface FitnessMetrics {
  bmr: number;
  tdee: number;
  calorieTarget: number;
  bmi: number;
  bmiCategory: string;
}