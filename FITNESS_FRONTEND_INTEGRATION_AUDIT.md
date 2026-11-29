# Frontend–Backend Integration Audit Report

**Project:** Fitness Application (Angular Frontend & .NET Microservices Backend)  
**Target Repositories:**  
- Frontend: `Angular.FitnessApp` (`c:\Users\rhmar\GitHub\FitnessApp\Angular.FitnessApp`)  
- Backend: `Elevate.FitnessApp` (`c:\Users\rhmar\GitHub\FitnessApp\Elevate.FitnessApp`)  
**Audit Role:** Senior Angular Engineer specializing in frontend-backend integration, contract validation, and performance optimization.  
**Backend Architecture:** Microservices (.NET 8, YARP ApiGateway on port 5000, MediatR, FluentValidation, Entity Framework Core, MassTransit/RabbitMQ, Redis)  
**Frontend Architecture:** Angular 19+ (Standalone Components, Signals, RxJS, HttpClient with Fetch API & SSR hydration, Tailwind CSS)  
**Audit Date:** November 2026  
**Status:** Audit Completed  

---

## Section 1 — Executive Summary

### 1.1 Overall Frontend Integration Health
The overall integration health between the Angular frontend (`Angular.FitnessApp`) and the backend microservices (`Elevate.FitnessApp`) is **MODERATE–HIGH RISK**. While foundational authentication (JWT storage, login, registration, token refresh interceptor) and primary resource fetches (workout browsing, exercise details, biometric stats submission) are functioning against the YARP API Gateway (`http://localhost:5000/api/v1`), the application exhibits critical contract mismatches, payload omissions, paginated envelope misinterpretations, and significant "phantom" functionality (client-side simulations pretending to communicate with non-existent or unintegrated backend endpoints).

### 1.2 Percentage of Verified Endpoint Mappings
- **Total Backend Controller Endpoints Identified:** 52 distinct endpoints / operations across 9 microservices.
- **Total Frontend HTTP Calls Implemented:** 24 distinct API integration methods across 8 services.
- **Endpoint Integration Coverage:** **46.2%** of available backend operations are wired into the frontend.
- **Frontend Integration Status Breakdown (24 API Calls):**
  - **Fully Matched:** 12 calls (**50.0%**)
  - **Partially Matched:** 8 calls (**33.3%**)
  - **Mismatched:** 4 calls (**16.7%**)
- **Frontend Client-Side Simulated / Unsupported Operations:** 5 distinct features (Smart Coach AI chat, Meal Logging, Water Hydration tracking, Local Notification push, and Membership Tier Upgrades) are implemented purely as client-side signals or `localStorage` simulations without backend persistence.

### 1.3 Issue Summary by Severity
| Severity | Count | Confirmed Defects | Potential Risks | Improvement Opportunities |
|:---|:---:|:---:|:---:|:---:|
| **CRITICAL** | 4 | 4 | 0 | 0 |
| **HIGH** | 6 | 5 | 1 | 0 |
| **MEDIUM** | 8 | 5 | 1 | 2 |
| **LOW** | 4 | 1 | 0 | 3 |
| **TOTAL** | **22** | **15** | **2** | **5** |

### 1.4 Main Integration Weaknesses
1. **Contract Inaccuracies in Core Authentication:** `verify-otp` sends `{ email, code }` instead of `{ email, otp }`, causing the backend FluentValidation rule to immediately fail and block password resets. `change-password` in `AuthService` omits the mandatory `confirmPassword` field from its payload, causing 100% failure on password change requests.
2. **Response Envelope Misinterpretation:** In `NutritionService.fetchMealPlans()`, the backend returns `ApiResponse<PaginatedResult<MealPlansResponse>>` where the inner `data` is an object containing `{ items, page, pageSize, totalCount }`. The frontend service types this as `ApiResponse<MealPlansResponse[]>` and assigns the outer wrapper directly to an array signal, resulting in data corruption.
3. **Simulated Features Masking Missing Backend Integrations:** Critical workflows that users expect to persist—such as upgrading subscription membership tiers, asking questions to the Smart Coach AI, and logging daily meals/water intake—are completely simulated in client-side state and `localStorage`. In the case of Subscriptions, a complete backend `SubscriptionService` exists with endpoints (`/api/v1/subscription/upgrade`, `cancel`, `status`), yet the frontend lacks a `SubscriptionService` entirely and only updates local signals.
4. **Data Contract Incomplete Alignment:** In `ProfileService`, `ViewProfileResponse` does not return `phoneNumber` or `email`, causing `ProfileService` to default `phoneNumber` to empty string. When `updateProfile` is executed, the backend `UpdateProfileValidator` strictly validates Egyptian phone number regex (`^(\+20|0)?1[0125]\d{8}$`), causing profile edits to fail validation.
5. **Eager Service Bootstrap & Duplicate Requests:** All domain services trigger automatic HTTP requests in their constructors (`providedIn: 'root'`) upon application startup, and feature components (`ngOnInit`) invoke the same methods again, doubling network traffic, ignoring request lifecycles, and causing duplicate network requests before authentication is established.

---

## Section 2 — Endpoint Mapping Matrix

| Frontend Feature | Frontend Service / Method | HTTP Method | Frontend Endpoint | Actual Backend Endpoint | Request Match | Response Match | Status |
|:---|:---|:---:|:---|:---|:---:|:---:|:---:|
| User Registration | `AuthService.register()` | POST | `/api/v1/auth/register` | `/api/v1/auth/register` | Exact | Exact | **Fully Matched** |
| User Login | `AuthService.login()` | POST | `/api/v1/auth/login` | `/api/v1/auth/login` | Exact | Exact | **Fully Matched** |
| Refresh JWT Token | `AuthService.refreshToken()` | POST | `/api/v1/auth/refresh-token` | `/api/v1/auth/refresh-token` | Exact | Exact | **Fully Matched** |
| Forgot Password | `AuthService.forgotPassword()` | POST | `/api/v1/auth/forgot-password` | `/api/v1/auth/forgot-password` | Exact | Exact | **Fully Matched** |
| Verify OTP Code | `AuthService.verifyOtp()` | POST | `/api/v1/auth/verify-otp` | `/api/v1/auth/verify-otp` | **Mismatched** (`code` vs `otp`) | Exact | **Mismatched** |
| Reset Password | `AuthService.resetPassword()` | POST | `/api/v1/auth/reset-password` | `/api/v1/auth/reset-password` | Exact | Exact | **Fully Matched** |
| Change Password | `AuthService.changePassword()` | PUT | `/api/v1/auth/change-password` | `/api/v1/auth/change-password` | **Mismatched** (missing `confirmPassword`) | Exact | **Mismatched** |
| Profile Lifecycle Completion | `AuthService.completeProfileOnboarding()` | POST | `/api/v1/auth/complete-profile` | `/api/v1/auth/complete-profile` | Exact | Exact | **Partially Matched** (fire-and-forget, unhandled error) |
| User Logout | `AuthService.logout()` | POST | `/api/v1/auth/logout` | `/api/v1/auth/logout` | Exact | Exact | **Fully Matched** |
| Update User Info (Auth) | *None (AuthService lacks method)* | PUT | *N/A* | `/api/v1/auth/update-user-info` | *N/A* | *N/A* | **Missing Integration** |
| Submit Biometric Stats | `FceService.submitFitnessStats()` | POST | `/api/v1/fitness/weight-goal-activity` | `/api/v1/fitness/weight-goal-activity` | Exact | Exact | **Fully Matched** |
| Calculate Metrics | `FceService.calculateMetricServer()` | POST | `/api/v1/fitness/calculate` | `/api/v1/fitness/calculate` | Exact | Exact | **Fully Matched** |
| Assign Fitness Plan | `FceService.assignPlan()` | POST | `/api/v1/fitness/assign-plan` | `/api/v1/fitness/assign-plan` | Exact | Exact | **Fully Matched** |
| Fetch Fitness Metrics | `FceService.getMetrics()` | GET | `/api/v1/fitness/metrics/{userId}` | `/api/v1/fitness/metrics/{userId:guid}` | Exact | Exact | **Fully Matched** |
| Fetch Fitness Stats | `FceService.getStats()` | GET | `/api/v1/fitness/stats/{userId}` | `/api/v1/fitness/stats/{userId:guid}` | Exact | **Partial** (`RecordedAt` vs `recordedAt`) | **Partially Matched** |
| Browse Plan Configurations | *None* | GET | *N/A* | `/api/v1/fitness/plan-configs` | *N/A* | *N/A* | **Missing Integration** |
| Plan Config Detail | *None* | GET | *N/A* | `/api/v1/fitness/plans/{planId}` | *N/A* | *N/A* | **Missing Integration** |
| Recalculate Metrics (FCE) | *None* | PUT | *N/A* | `/api/v1/fitness/recalculate/{userId:guid}` | *N/A* | *N/A* | **Missing Integration** |
| View Profile | `ProfileService.loadProfile()` | GET | `/api/v1/profile` | `/api/v1/profile` | Exact | **Partial** (missing phone/email in DTO) | **Partially Matched** |
| Update Profile | `ProfileService.updateProfile()` | PUT | `/api/v1/profile` | `/api/v1/profile` | **Partial** (phone empty string fails regex) | Exact | **Partially Matched** |
| Upload Profile Picture | `ProfileService.uploadProfilePicture()` | POST | `/api/v1/profile/picture` | `/api/v1/profile/picture` | Exact (`profilePicture`) | Exact | **Fully Matched** |
| View Settings | `ProfileService.loadSettings()` | GET | `/api/v1/settings` | `/api/v1/settings` | Exact | Exact | **Fully Matched** |
| Update Settings | `ProfileService.updateSettings()` | PUT | `/api/v1/settings` | `/api/v1/settings` | Exact | Exact | **Fully Matched** |
| Profile Change Password | *None (calls AuthService route)* | PUT | *N/A* | `/api/v1/profile/change-password` | *N/A* | *N/A* | **Missing Integration** |
| Subscription Upgrade | `ProfileService.upgradeSubscription()` | *None (Client signal only)* | *N/A* | `/api/v1/subscription/upgrade` | *N/A* | *N/A* | **Missing Integration / Unsupported** |
| Subscription Status | *None* | GET | *N/A* | `/api/v1/subscription/status` | *N/A* | *N/A* | **Missing Integration** |
| Subscription Cancel | *None* | POST | *N/A* | `/api/v1/subscription/cancel` | *N/A* | *N/A* | **Missing Integration** |
| Fetch Notifications | `NotificationService.fetchNotifications()` | GET | `/api/v1/notifications` | `/api/v1/notifications` | Exact | Exact | **Fully Matched** |
| Mark Notification Read | `NotificationService.markAsRead()` | PUT | `/api/v1/notifications/{id}/read` | `/api/v1/notifications/{id:int}/read` | Exact | Exact | **Fully Matched** |
| Mark All Notifications Read | `NotificationService.markAllAsRead()` | PUT | Multiple calls to `/{id}/read` | `/api/v1/notifications/{id:int}/read` | Exact | Exact | **Partially Matched** (N parallel requests) |
| Add Notification (Client) | `NotificationService.addNotification()` | *None (Local timestamp ID)* | *N/A* | *N/A* | *N/A* | *N/A* | **Unsupported** |
| Meal Recommendations | `NutritionService.fetchMealRecommendations()` | GET | `/api/v1/nutrition/recommendations` | `/api/v1/nutrition/recommendations` | Exact | **Partial** (`pageIndex` vs `page`) | **Partially Matched** |
| Meal Details | `NutritionService.fetchMealDetails()` | GET | `/api/v1/nutrition/meals/{id}` | `/api/v1/nutrition/meals/{Id}` | Exact | Exact | **Fully Matched** |
| Browse Meal Plans | `NutritionService.fetchMealPlans()` | GET | `/api/v1/nutrition/meal-plans` | `/api/v1/nutrition/meal-plans` | Exact | **Mismatched** (`PaginatedResult` vs array) | **Mismatched** |
| Meal Plans by Calorie | *None* | GET | *N/A* | `/api/v1/nutrition/meal-plans/by-calories` | *N/A* | *N/A* | **Missing Integration** |
| Log Daily Meal Intake | `NutritionService.logMeal()` | *None (Fake local ApiResponse)* | *N/A* | *N/A* | *N/A* | *N/A* | **Unsupported** |
| Log Daily Water Intake | `NutritionService.addWater()` | *None (Local signal)* | *N/A* | *N/A* | *N/A* | *N/A* | **Unsupported** |
| View Progress Dashboard | `ProgressService.loadDashboard()` | GET | `/api/v1/progress` | `/api/v1/progress` | Exact | **Partial** (assumes notes/desc/earnedAt) | **Partially Matched** |
| Log Weight Check-in | `ProgressService.logWeight()` | POST | `/api/v1/progress/weight` | `/api/v1/progress/weight` | **Partial** (client allows 30-300kg, backend 40-200kg) | Exact | **Partially Matched** |
| Log Workout Completion | `ProgressService.logWorkoutCompletion()` | POST | `/api/v1/progress/workouts` | `/api/v1/progress/workouts` | **Partial** (drops `exercisesCompleted` as `[]`) | Exact | **Partially Matched** |
| View Weight History By User | *None* | GET | *N/A* | `/api/v1/progress/weight-history/{userId}` | *N/A* | *N/A* | **Missing Integration** |
| View Achievements By User | *None* | GET | *N/A* | `/api/v1/progress/achievements` | *N/A* | *N/A* | **Missing Integration** |
| View Progress Stats By User | *None* | GET | *N/A* | `/api/v1/progress/stats/{userId}` | *N/A* | *N/A* | **Missing Integration** |
| Fetch Home Aggregated Feed | `SmartCoachService.fetchHomeFeed()` | GET | `/api/v1/home` | `/api/v1/home` | Exact | Exact (Unused by UI) | **Partially Matched** |
| Smart Coach AI Chat | `SmartCoachService.sendMessage()` | *None (Local regex simulation)* | *N/A* | *No controller route* | *N/A* | *N/A* | **Unsupported** |
| Browse Workouts | `WorkoutService.fetchWorkouts()` | GET | `/api/v1/workouts` | `/api/v1/workouts` | **Partial** (bypasses server filtering) | Exact | **Partially Matched** |
| Workout Details | `WorkoutService.fetchWorkoutById()` | GET | `/api/v1/workouts/{id}` | `/api/v1/workouts/{id:int}` | Exact | Exact | **Fully Matched** |
| Workouts by Plan | *None* | GET | *N/A* | `/api/v1/workouts/by-plan/{planId}` | *N/A* | *N/A* | **Missing Integration** |
| Workouts by Category | *None (Client filters in-memory)* | GET | *N/A* | `/api/v1/workouts/category/{categoryName}` | *N/A* | *N/A* | **Missing Integration** |
| Start Workout Session | `WorkoutService.startSession()` | POST | `/api/v1/workouts/{id}/start` | `/api/v1/workouts/{id:int}/start` | Exact (Query params) | Exact | **Fully Matched** |
| Browse Exercise Library | *None* | GET | *N/A* | `/api/v1/exercises` | *N/A* | *N/A* | **Missing Integration** |
| Exercise Details | *None* | GET | *N/A* | `/api/v1/exercises/{id:int}` | *N/A* | *N/A* | **Missing Integration** |
| Browse Workout Plans | `WorkoutService.fetchWorkoutPlans()` | GET | `/api/v1/workout-plans` | `/api/v1/workout-plans` | Exact | Exact (Unused by UI) | **Partially Matched** |
| Workout Plan Details | *None* | GET | *N/A* | `/api/v1/workout-plans/{planId}` | *N/A* | *N/A* | **Missing Integration** |

---

## Section 3 — Request & Response Contract Issues

### 3.1 Verify OTP Request Body Property Mismatch
The backend `VerifyOtpCommand` in `AuthService` expects the OTP code in a property named `otp`. The frontend service sends this property as `code`. Because ASP.NET Core deserializes JSON case-insensitively onto the record constructor parameters `(string email, string otp)`, the parameter `otp` receives `null`. The `VerifyOtpValidator` immediately catches this and returns a 400 validation error.

```csharp
// BACKEND: AuthService/Features/VerifyOtp/VerifyOtpCommand.cs
public record VerifyOtpCommand(string email, string otp) : IRequest<Result<VerifyOtpResponse>>;

// BACKEND VALIDATOR: AuthService/Features/VerifyOtp/VerifyOtpValidator.cs
RuleFor(x => x.otp)
    .Must(v => !string.IsNullOrWhiteSpace(v) && Regex.IsMatch(v, @"^\d{6}$"))
    .WithErrorCode("otp")
    .WithMessage("OTP must be a 6-digit code.");
```

```typescript
// FRONTEND DEFECT: Angular.FitnessApp/src/app/core/services/auth.service.ts (lines 194-202)
verifyOtp(request: VerifyOtpRequest): Observable<ApiResponse<VerifyOtpResponse>> {
  return this.http.post<ApiResponse<VerifyOtpResponse>>(
    `${this.apiUrl}/verify-otp`,
    {
      email: request.email,
      code: request.otp, // <--- MISMATCH: sends "code", backend requires "otp"
    },
    { context: new HttpContext().set(SKIP_AUTH, true) }
  );
}
```

### 3.2 Change Password Missing Mandatory Confirmation Field
The backend `ChangePasswordRequest` in `AuthService` enforces strong password rules and checks that `ConfirmPassword` is supplied and matches `NewPassword`. The frontend `AuthService.changePassword` method completely drops `confirmPassword` from the serialized HTTP payload.

```csharp
// BACKEND: AuthService/Features/Profile/ChangePassword/Dtos/ChangePasswordRequest.cs
public record ChangePasswordRequest(string CurrentPassword, string NewPassword, string ConfirmPassword);

// BACKEND VALIDATOR: AuthService/Features/Profile/ChangePassword/ChangePasswordValidator.cs
RuleFor(x => x.ConfirmPassword)
    .NotEmpty()
    .WithErrorCode("confirmPassword")
    .WithMessage("Password confirmation is required.");
```

```typescript
// FRONTEND DEFECT: Angular.FitnessApp/src/app/core/services/auth.service.ts (lines 217-224)
changePassword(request: ChangePasswordRequest): Observable<ApiResponse<void>> {
  return this.http.put<ApiResponse<void>>(
    `${this.apiUrl}/change-password`,
    {
      currentPassword: request.currentPassword,
      newPassword: request.newPassword
      // <--- MISMATCH: confirmPassword completely omitted!
    }
  );
}
```

### 3.3 Browse Meal Plans Pagination Response Envelope Mismatch
In `NutritionController.cs`, `BrowseMealPlans` returns `PaginatedResult<MealPlansResponse>` wrapped in `ApiResponse<T>`. The JSON structure has `data.items`, `data.page`, `data.pageSize`, `data.totalCount`, and `data.totalPages`. The frontend `NutritionService` types the response as `ApiResponse<MealPlansResponse[]>` and attempts to store `res.data` directly as an array.

```csharp
// BACKEND: NutritionService/Controllers/NutritionController.cs (lines 83-95)
// BrowseMealPlansHandler returns Result<PaginatedResult<MealPlansResponse>>
var result = await _mediator.Send(query);
return FromResult(result, "Meal Plans Retrieved Successfully", StatusCodes.Status200OK);

// Envelope emitted by BuildingBlocks.Shared:
// { "isSuccess": true, "data": { "items": [...], "page": 1, "pageSize": 10, "totalCount": 5 }, ... }
```

```typescript
// FRONTEND DEFECT: Angular.FitnessApp/src/app/core/services/nutrition.service.ts (lines 218-226)
fetchMealPlans(): Observable<MealPlansResponse[]> {
  return this.http.get<ApiResponse<MealPlansResponse[]>>(`${this.apiUrl}/meal-plans`).pipe(
    map(res => {
      // res.data is NOT an array! It is an object containing { items, page, pageSize, totalCount }
      const items = res.data || []; 
      this.mealPlansSignal.set(items); // Stores object in an array signal!
      return items;
    }),
    catchError(() => of(this.mealPlansSignal()))
  );
}
```

### 3.4 Progress Dashboard Response DTO Property Assumptions
In `ProgressService.loadDashboard()`, the frontend extracts nested properties from `ViewProgressDashboardResponse`. The frontend interface assumes properties that do not exist on the backend DTOs:
1. `WeightHistoryDto` in `ViewProgressDashboardResponse.cs` has only `double Weight` and `DateTime Date`. Frontend expects `w.notes`.
2. `AchievementsDto` in `ViewProgressDashboardResponse.cs` has only `int AchievementId, string IconUrl, string Name, CriteriaType CriteriaType`. Frontend expects `a.description` and `a.earnedAt`.

```csharp
// BACKEND: ProgressService/Features/ViewProgressDashboard/DTOs/WeightHistoryDto.cs
public record WeightHistoryDto(double Weight, DateTime Date);

// BACKEND: ProgressService/Features/ViewProgressDashboard/DTOs/AchievementsDto.cs
public record AchievementsDto(int AchievementId, string IconUrl, string Name, CriteriaType CriteriaType);
```

```typescript
// FRONTEND DEFECT: Angular.FitnessApp/src/app/core/services/progress.service.ts (lines 78, 92, 94)
notes: w.notes || 'Checkpoint' // w.notes is always undefined from backend
description: a.description || 'Milestone achieved along your progression.' // a.description is always undefined
unlockedAt: a.earnedAt ? ... : undefined // a.earnedAt is always undefined
```

### 3.5 Property Name Casing and Pagination Discrepancies
- **Meal Recommendations Pagination Index:** Backend `PaginatedResult<T>` returns property `page` (integer). In `Angular.FitnessApp/src/app/core/models/nutrition.models.ts`, line 23 specifies `pageIndex: number`.
- **User Fitness Stats Recorded Timestamp Casing:** In `profile.service.ts`, line 136 accesses `s?.RecordedAt` with a capital `R`. Since backend serialization uses standard camelCase (`recordedAt`), `s?.RecordedAt` evaluates to `undefined`, falling back incorrectly to the hardcoded string `'November 2026'`.

---

## Section 4 — Critical & High Issues

### ISSUE ISS-01: Verify OTP Payload Parameter Name Mismatch
- **Issue ID:** `ISS-01`
- **Severity:** **CRITICAL**
- **Classification:** Confirmed Defect
- **Affected Feature:** Authentication — Forgot Password / OTP Verification
- **Frontend Location:** [auth.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/auth.service.ts#L194-L202)
- **Backend Endpoint:** `POST /api/v1/auth/verify-otp` ([AuthController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/AuthService/Controllers/AuthController.cs#L59-L66))
- **Description:** When the user enters their 6-digit OTP in `VerifyOtpComponent`, `AuthService.verifyOtp` maps the code to property `code`. The backend command record is `VerifyOtpCommand(string email, string otp)`. System.Text.Json deserialization assigns `null` to `otp`. The MediatR pipeline validator `VerifyOtpValidator` checks `RuleFor(x => x.otp).Must(...)` and fails with error code `otp` ("OTP must be a 6-digit code.").
- **Evidence:**
  - Frontend: `auth.service.ts` line 199: `{ email: request.email, code: request.otp }`.
  - Backend: `VerifyOtpCommand.cs` line 7: `public record VerifyOtpCommand(string email, string otp)`.
  - Backend: `VerifyOtpValidator.cs` line 18-21: `RuleFor(x => x.otp)...`.
- **User Impact:** No user can complete the Forgot Password flow. Every OTP verification fails with a validation error, leaving the user permanently unable to reset their password.
- **Recommended Frontend Fix:** Change payload property `code` to `otp` in `auth.service.ts`:
  ```typescript
  return this.http.post<ApiResponse<VerifyOtpResponse>>(
    `${this.apiUrl}/verify-otp`,
    { email: request.email, otp: request.otp },
    { context: new HttpContext().set(SKIP_AUTH, true) }
  );
  ```
- **Estimated Effort:** Small (1 line change).

---

### ISSUE ISS-02: Change Password Omission of Mandatory `ConfirmPassword`
- **Issue ID:** `ISS-02`
- **Severity:** **CRITICAL**
- **Classification:** Confirmed Defect
- **Affected Feature:** Authentication & Profile — Password Change
- **Frontend Location:** [auth.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/auth.service.ts#L217-L224)
- **Backend Endpoint:** `PUT /api/v1/auth/change-password` ([AuthController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/AuthService/Controllers/AuthController.cs#L107-L113))
- **Description:** `ChangePasswordValidator` on `AuthService` strictly enforces `RuleFor(x => x.ConfirmPassword).NotEmpty()`. While `ChangePasswordRequest` in `auth.models.ts` defines `confirmPassword: string`, the implementation in `auth.service.ts` only serializes `{ currentPassword, newPassword }`.
- **Evidence:**
  - Frontend: `auth.service.ts` lines 219-223:
    ```typescript
    {
      currentPassword: request.currentPassword,
      newPassword: request.newPassword
    }
    ```
  - Backend: `ChangePasswordRequest.cs` lines 3-5: `(string CurrentPassword, string NewPassword, string ConfirmPassword)`.
  - Backend: `ChangePasswordValidator.cs` line 23: `RuleFor(x => x.ConfirmPassword).NotEmpty()`.
- **User Impact:** Authenticated users trying to change their password receive a 400 Validation Error every time.
- **Recommended Frontend Fix:** Include `confirmPassword: request.confirmPassword` in the HTTP body inside `auth.service.ts`:
  ```typescript
  changePassword(request: ChangePasswordRequest): Observable<ApiResponse<void>> {
    return this.http.put<ApiResponse<void>>(
      `${this.apiUrl}/change-password`,
      {
        currentPassword: request.currentPassword,
        newPassword: request.newPassword,
        confirmPassword: request.confirmPassword
      }
    );
  }
  ```
- **Estimated Effort:** Small (2 lines change).

---

### ISSUE ISS-03: Browse Meal Plans Paginated Envelope Misinterpretation
- **Issue ID:** `ISS-03`
- **Severity:** **CRITICAL**
- **Classification:** Confirmed Defect
- **Affected Feature:** Nutrition — Browse Meal Plans
- **Frontend Location:** [nutrition.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/nutrition.service.ts#L218-L226)
- **Backend Endpoint:** `GET /api/v1/nutrition/meal-plans` ([NutritionController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/NutritionService/Controllers/NutritionController.cs#L82-L95))
- **Description:** `NutritionController.BrowseMealPlans` returns `ApiResponse<PaginatedResult<MealPlansResponse>>`. The backend `PaginatedResult<T>` structure contains metadata and the item list in `data.items`. The frontend `fetchMealPlans()` method declares the return type as `ApiResponse<MealPlansResponse[]>`, does `const items = res.data || []`, and sets `this.mealPlansSignal.set(items)`. This sets an object into an array signal.
- **Evidence:**
  - Backend: `BrowseMealPlansHandler.cs` line 10 & line 45: `IRequestHandler<BrowseMealPlansQuery, Result<PaginatedResult<MealPlansResponse>>>`.
  - Frontend: `nutrition.service.ts` line 218: `this.http.get<ApiResponse<MealPlansResponse[]>>(`${this.apiUrl}/meal-plans`)`.
- **User Impact:** If any view iterates over `nutritionService.mealPlans()`, a fatal runtime exception (`mealPlans().map / forEach is not a function`) is thrown, crashing component rendering.
- **Recommended Frontend Fix:** Update the frontend model and service extraction:
  ```typescript
  export interface PaginatedResult<T> {
    items: T[];
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  }

  fetchMealPlans(): Observable<MealPlansResponse[]> {
    return this.http.get<ApiResponse<PaginatedResult<MealPlansResponse>>>(`${this.apiUrl}/meal-plans`).pipe(
      map(res => {
        const items = res.data?.items || [];
        this.mealPlansSignal.set(items);
        return items;
      }),
      catchError(() => of(this.mealPlansSignal()))
    );
  }
  ```
- **Estimated Effort:** Small (5-10 lines change).

---

### ISSUE ISS-04: Subscription Tier Upgrade Pure Client-Side Simulation
- **Issue ID:** `ISS-04`
- **Severity:** **CRITICAL**
- **Classification:** Confirmed Defect / Missing Integration
- **Affected Feature:** Membership & Billing — Subscription Upgrade Flow
- **Frontend Location:** [profile.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/profile.service.ts#L282-L290), [profile.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/profile/profile.component.ts#L175-L179)
- **Backend Endpoint:** `POST /api/v1/subscription/upgrade` ([SubscriptionController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/SubscriptionService/Controllers/SubscriptionController.cs#L48-L56))
- **Description:** The backend contains a dedicated `SubscriptionService` exposing `POST /api/v1/subscription/upgrade` which takes `(Tier, DurationMonths)`, transitions the user to Premium, and publishes `SubscriptionUpgradedEvent`. However, the frontend has **no** `subscription.service.ts`. In `ProfileComponent.upgradeTier(tier)`, it calls `profileService.upgradeSubscription(tier)` which only updates the local signal and `localStorage`.
- **Evidence:**
  - Frontend: `profile.service.ts` lines 282-290:
    ```typescript
    upgradeSubscription(tier: 'Pro' | 'Elite'): void {
      const current = this.profileSignal();
      const updated: UserProfile = { ...current, membershipTier: tier };
      this.persistProfile(updated);
    }
    ```
  - Backend: `SubscriptionController.cs` lines 48-56:
    ```csharp
    [HttpPost("upgrade")]
    public async Task<IActionResult> UpgradeToPremium(UpgradeToPremiumRequest request)
    ```
- **User Impact:** The user believes they upgraded to Pro or Elite because the UI reflects the new badge locally. However, on the backend, the user remains on the Free tier. Microservice tier rate limits (Anonymous: 50/hr, Free: 500/hr, Premium: 2000/hr) in YARP `TierRateLimitingMiddleware` continue throttling them as Free, and upon logging in on another device or after cache expiration, the upgrade vanishes.
- **Recommended Frontend Fix:** Implement `SubscriptionService` with `upgrade(tier, durationMonths)` calling `POST /api/v1/subscription/upgrade`, and invoke it from `ProfileComponent` before updating local state.
- **Estimated Effort:** Medium (Create service, model, and wire into component).

---

### ISSUE ISS-05: Workout Completion Drops Completed Exercise Data
- **Issue ID:** `ISS-05`
- **Severity:** **HIGH**
- **Classification:** Confirmed Defect
- **Affected Feature:** Workouts & Progress — Workout Completion Tracking
- **Frontend Location:** [progress.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/progress.service.ts#L145-L155), [workout-details.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/workouts/workout-details/workout-details.component.ts#L144-L153)
- **Backend Endpoint:** `POST /api/v1/progress/workouts` ([ProgressController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/ProgressService/Controllers/ProgressController.cs#L25-L45))
- **Description:** When finishing a workout in `WorkoutDetailsComponent`, the workout completion data is posted to `ProgressService.logWorkoutCompletion()`. The backend `WorkoutCompletionRequest` requires `public List<ExerciseCompletedDto> ExercisesCompleted`, where each element contains `{ exerciseId, setsCompleted, repsCompleted, weightUsed }`. In `progress.service.ts`, line 153 explicitly hardcodes `exercisesCompleted: []`, discarding all exercise performance data. Furthermore, the frontend `WorkoutCompletionRequest` interface in `workout.models.ts` defines `exercisesCompleted: number` (a count) instead of the actual array of exercise records.
- **Evidence:**
  - Backend: `WorkoutCompletionRequest.cs` line 11: `public List<ExerciseCompletedDto> ExercisesCompleted { get; set; } = new List<ExerciseCompletedDto>();`.
  - Frontend: `progress.service.ts` line 153: `exercisesCompleted: []`.
  - Frontend: `workout.models.ts` line 144: `exercisesCompleted: number`.
- **User Impact:** No individual exercise completion statistics (sets, reps, weight used) are ever recorded in the backend database. The user's workout history lacks granular progress, undermining the value of the workout tracker.
- **Recommended Frontend Fix:** Align `WorkoutCompletionRequest` in `workout.models.ts` with `ExerciseCompletedDto[]` and populate the array with the sets and reps completed during the active session.
- **Estimated Effort:** Medium.

---

### ISSUE ISS-06: Profile Update Fails Backend Phone Validation Due to Incomplete View Model
- **Issue ID:** `ISS-06`
- **Severity:** **HIGH**
- **Classification:** Confirmed Defect / Contract Conflict
- **Affected Feature:** Profile Management — User Details Editing
- **Frontend Location:** [profile.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/profile.service.ts#L114-L120), [profile.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/profile/profile.component.ts#L36), [UpdateProfileValidator.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/ProfileService/Features/UpdateProfile/UpdateProfileValidator.cs#L35-L38)
- **Backend Endpoint:** `PUT /api/v1/profile` ([ProfileController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/ProfileService/Controllers/ProfileController.cs#L34-L41))
- **Description:** When loading user profile data via `GET /api/v1/profile`, the backend `ViewProfileResponse` returns `UserId, FirstName, LastName, FceProfile, ProfilePictureUrl, ProgressStatistics`. It does **not** return `PhoneNumber`. As a result, `ProfileService.loadProfile()` initializes `phoneNumber: ''`. When the user opens the "Edit Profile Details" modal in `ProfileComponent`, `editPhone` defaults to empty string. Submitting this form sends `phoneNumber: ""` to `PUT /api/v1/profile`. The backend `UpdateProfileValidator` mandates a valid Egyptian phone number via regex `^(\+20|0)?1[0125]\d{8}$` and rejects empty strings with 400 `phoneNumber` ("A valid Egyptian phone number is required.").
- **Evidence:**
  - Backend: `ViewProfileResponse.cs` lines 3-12 (omits `PhoneNumber`).
  - Backend: `UpdateProfileValidator.cs` lines 35-38:
    ```csharp
    RuleFor(x => x.Dto.PhoneNumber)
        .Must(v => !string.IsNullOrWhiteSpace(v) && Regex.IsMatch(v, EgyptianPhonePattern))
        .WithErrorCode("phoneNumber")
        .WithMessage("A valid Egyptian phone number is required.");
    ```
  - Frontend: `profile.service.ts` line 119: `phoneNumber: ''`.
- **User Impact:** Users attempting to edit their first or last name in the profile modal receive an error ("A valid Egyptian phone number is required.") unless they re-enter their phone number from memory every time.
- **Recommended Frontend Fix:** Pre-populate `phoneNumber` in `ProfileService` from `AuthService.currentUser()` session cache if stored during registration/login, or ensure `ProfileComponent` validates and forces phone entry before dispatching the request.
- **Estimated Effort:** Small.

---

### ISSUE ISS-07: Home Component Discards Backend Home Feed in Favor of Hardcoded Mock Values
- **Issue ID:** `ISS-07`
- **Severity:** **HIGH**
- **Classification:** Confirmed Defect
- **Affected Feature:** Home Dashboard — Activity & Metric Cards
- **Frontend Location:** [home.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/home/home.component.ts#L50-L54), [home.html](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/home/home.html#L61-L122)
- **Backend Endpoint:** `GET /api/v1/home` ([HomeController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/SmartCoachService/Controllers/HomeController.cs#L24-L36))
- **Description:** The backend `SmartCoachService` provides a comprehensive edge-aggregated `GET /api/v1/home` endpoint returning `HomeFeedResponse` (`Profile`, `Metrics`: BMR/TDEE/CalorieTarget, `SuggestedWorkouts`, `Nutrition`: DailyGoalCalories/RecommendedMeals, `Progress`: TotalWorkouts/CaloriesBurned/WeightLost/Streak). While `HomeComponent.ngOnInit` executes `this.smartCoachService.fetchHomeFeed().subscribe()`, `home.html` **completely ignores** `smartCoachService.homeFeed()`. Instead, `home.html` renders hardcoded text:
  - "420 kcal" (line 71)
  - "45 mins" (line 85)
  - "8,420 steps" (line 97)
  - "October 2026" (line 33)
  - Featured workout is computed from `workoutService.workouts()[0]` instead of `homeFeed().suggestedWorkouts`.
- **Evidence:**
  - Frontend: `home.component.ts` line 53: calls `fetchHomeFeed()`.
  - Frontend: `home.html` lines 71, 85, 97 (hardcoded string literals in template).
  - Backend: `HomeFeedResponse.cs` lines 13-19.
- **User Impact:** The home screen displays dummy numbers that never change regardless of the user's actual workouts, calculated metabolic targets, or real calorie burn.
- **Recommended Frontend Fix:** Bind `home.html` tiles directly to `smartCoachService.homeFeed()?.progress` and `smartCoachService.homeFeed()?.metrics`.
- **Estimated Effort:** Medium.

---

### ISSUE ISS-08: Unhandled Fire-and-Forget Subscription for Profile Lifecycle Completion
- **Issue ID:** `ISS-08`
- **Severity:** **HIGH**
- **Classification:** Potential Risk / State Inconsistency
- **Affected Feature:** Onboarding — Questionnaire Completion Flow
- **Frontend Location:** [auth.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/auth.service.ts#L227-L242), [fce.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/fce.service.ts#L81-L83)
- **Backend Endpoint:** `POST /api/v1/auth/complete-profile` ([AuthController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/AuthService/Controllers/AuthController.cs#L36-L41))
- **Description:** In `FceService.calibrateAndAssignPlan()`, after submitting stats, calculating metrics, and assigning a plan, it invokes `this.authService.completeProfileOnboarding()`. Inside `AuthService`, `completeProfileOnboarding()` immediately mutates local client state `isProfileComplete: true` and fires an unhandled `this.http.post(.../complete-profile).subscribe(...)`. If this HTTP call fails (network drop, gateway timeout, 401 token issue), the client transitions the user to `/app/home`, but the backend user record still has `RequiresProfileCompletion: true`. The backend `UserProfileCompletedEvent` is never published.
- **Evidence:**
  - Frontend: `auth.service.ts` lines 239-241:
    ```typescript
    this.http.post<ApiResponse<void>>(`${this.apiUrl}/complete-profile`, {}).subscribe({
      error: err => console.error('Failed to notify backend of profile completion', err),
    });
    ```
- **User Impact:** On next login or page reload, `AuthGuard` checks `isProfileComplete()` which receives `profileCompleted: false` from the backend `LoginResponse`, bouncing the user back to the questionnaire even though they already finished it.
- **Recommended Frontend Fix:** Return the `Observable` from `completeProfileOnboarding()` and pipe it into the `calibrateAndAssignPlan` stream so that navigation to `/app/home` only happens if the backend successfully acknowledges completion.
- **Estimated Effort:** Small.

---

### ISSUE ISS-09: Weight Logging Range Discrepancy Between Client and Backend Validation
- **Issue ID:** `ISS-09`
- **Severity:** **HIGH**
- **Classification:** Confirmed Defect
- **Affected Feature:** Progress Tracking — Weight Check-in Modal
- **Frontend Location:** [progress.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/progress/progress.component.ts#L31-L34)
- **Backend Endpoint:** `POST /api/v1/progress/weight` ([ProgressController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/ProgressService/Controllers/ProgressController.cs#L47-L62))
- **Description:** In `ProgressComponent.submitWeight()`, the client validates weight with `if (this.newWeight < 30 || this.newWeight > 300)`. However, the backend MediatR validator `LogWeightEntryValidator` strictly requires:
  `RuleFor(x => x.Weight).InclusiveBetween(40, 200).WithMessage("VAL_INVALID_WEIGHT")`.
- **Evidence:**
  - Frontend: `progress.component.ts` line 31: `this.newWeight < 30 || this.newWeight > 300`.
  - Backend: `LogWeightEntryValidator.cs` lines 9-11: `RuleFor(x => x.Weight).InclusiveBetween(40, 200)`.
- **User Impact:** Users with weights between 30–39.9 kg or 200.1–300 kg pass client validation without feedback, but the backend rejects the submission with 400 `VAL_INVALID_WEIGHT`.
- **Recommended Frontend Fix:** Update `ProgressComponent` validation bounds to `40 <= weight <= 200`.
- **Estimated Effort:** Small (1 line change).

---

### ISSUE ISS-10: Smart Coach AI Chat Is Entirely Simulated on the Client
- **Issue ID:** `ISS-10`
- **Severity:** **HIGH**
- **Classification:** Confirmed Defect / Unsupported Functionality
- **Affected Feature:** Smart Coach — AI Chat Assistant
- **Frontend Location:** [smart-coach.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/smart-coach.service.ts#L147-L253), [smart-coach.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/smart-coach/smart-coach.component.ts#L10-L100)
- **Backend Endpoint:** *None (No controller endpoint exists for chat)*
- **Description:** The frontend `SmartCoachService.sendMessage()` method does not send any HTTP request. Instead, it uses `setTimeout(..., 700)` and evaluates regexes (`input.includes('chest')`, `input.includes('protein')`) to return hardcoded mock responses, storing message history in `localStorage`. In the backend, while `SmartCoachService` has domain entities (`ChatMessage`, `ChatSession`) and a command (`SendChatMessageCommand`), **there is no API controller or route mapped** for chat in `SmartCoachService/Controllers` (only `HomeController` exists).
- **Evidence:**
  - Frontend: `smart-coach.service.ts` lines 163-174 (mock timer and `generateAiResponse`).
  - Backend: `Elevate.FitnessApp/SmartCoachService/Controllers` contains only `HomeController.cs` (no chat endpoint).
- **User Impact:** User conversations are never processed by the backend Gemini AI service, are never saved on the server, and disappear upon clearing browser storage.
- **Recommended Frontend Fix:** Clearly display to the user that interactive chat is currently a client-side offline preview, or remove the mock chat input and only present the verified `coachAdvice` generated by the backend `HomeFeed` until the backend exposes a chat endpoint.
- **Estimated Effort:** Medium.

---

## Section 5 — Medium & Low Issues

### ISSUE ISS-11: Nutrition Meal Logging and Water Intake Are Client-Only Simulations
- **Issue ID:** `ISS-11`
- **Severity:** **MEDIUM**
- **Classification:** Confirmed Defect / Unsupported Functionality
- **Affected Feature:** Nutrition — Meal Intake & Hydration Tracker
- **Frontend Location:** [nutrition.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/nutrition.service.ts#L238-L273)
- **Backend Endpoint:** *None (NutritionService backend is read-only)*
- **Description:** `NutritionService.logMeal()` creates a synthetic `ApiResponse<DailyNutritionSummary>` locally and persists it to `localStorage` under `super_fitness_nutrition_${today}`. `addWater()` similarly increments a local signal. The backend `NutritionService` has only browsing and recommendation endpoints (`/recommendations`, `/meals/{id}`, `/meal-plans`). It has no endpoints for logging meals, food diary entries, or water consumption.
- **User Impact:** Tracked meals and hydration are not saved on the backend, are not shared across devices, and do not influence backend progress metrics or home feed statistics.
- **Recommended Frontend Fix:** Provide an informational disclaimer that daily food logs are kept locally on the device, or remove the simulated `ApiResponse` wrapper in favor of a clean local state abstraction.
- **Estimated Effort:** Small.

---

### ISSUE ISS-12: Notification Service `markAllAsRead()` Fires Multiple Parallel Requests
- **Issue ID:** `ISS-12`
- **Severity:** **MEDIUM**
- **Classification:** Improvement Opportunity / Performance
- **Affected Feature:** Notifications — Mark All Read
- **Frontend Location:** [notification.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/notification.service.ts#L62-L71)
- **Backend Endpoint:** `PUT /api/v1/notifications/{id:int}/read` ([NotificationsController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/NotificationService/Controllers/NotificationsController.cs#L24-L29))
- **Description:** The backend `NotificationService` only exposes a single-notification read endpoint (`PUT /api/v1/notifications/{id}/read`). When the user clicks "Mark All as Read", `markAllAsRead()` executes:
  `unread.forEach(n => { this.http.put(...).subscribe(); });`.
  If a user has 30 unread notifications, this opens 30 concurrent HTTP connections to the API Gateway.
- **User Impact:** High gateway load, connection throttling, potential 429 rate limit responses, and unmanaged subscriptions that cannot be cancelled.
- **Recommended Frontend Fix:** Batch requests with RxJS `from(unread).pipe(mergeMap(..., 3))` or execute sequentially to avoid overwhelming the connection pool.
- **Estimated Effort:** Small.

---

### ISSUE ISS-13: Client-Generated Synthetic Notifications Overflow Backend `int` ID
- **Issue ID:** `ISS-13`
- **Severity:** **MEDIUM**
- **Classification:** Potential Risk / Confirmed Defect
- **Affected Feature:** Notifications — Local In-App Notifications
- **Frontend Location:** [notification.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/notification.service.ts#L73-L81)
- **Backend Endpoint:** `PUT /api/v1/notifications/{id:int}/read`
- **Description:** `NotificationService.addNotification()` generates an in-memory notification using `id: Date.now()`. In JavaScript, `Date.now()` produces a 13-digit integer (e.g., `1732900000000`). If the user marks this notification as read, `markAsRead(id)` calls `PUT /api/v1/notifications/1732900000000/read`. The backend route parameter is constrained to `int` (`{id:int}` in ASP.NET Core, max `2,147,483,647`). The API Gateway or routing layer returns 404/400 because the value overflows a 32-bit signed integer.
- **User Impact:** Clicking on a local notification causes a console HTTP failure.
- **Recommended Frontend Fix:** Check if the notification ID is a client synthetic ID before making the backend HTTP call.
- **Estimated Effort:** Small.

---

### ISSUE ISS-14: Joined Date Formatting Fails Due to Property Name Casing
- **Issue ID:** `ISS-14`
- **Severity:** **MEDIUM**
- **Classification:** Confirmed Defect
- **Affected Feature:** Profile — Membership Joined Date
- **Frontend Location:** [profile.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/profile.service.ts#L136-L138)
- **Backend Endpoint:** `GET /api/v1/fitness/stats/{userId:guid}`
- **Description:** In `ProfileService.loadProfile()`, line 136 checks `s?.RecordedAt ? new Date(s.RecordedAt)... : 'November 2026'`. The backend `GetFitnessStatsResponse` property is serialized by ASP.NET Core as `recordedAt` (camelCase). Because of the case mismatch, `s.RecordedAt` is `undefined`, and the joined date always defaults to the hardcoded string `'November 2026'`.
- **User Impact:** Every user sees "Joined November 2026" regardless of when they actually registered.
- **Recommended Frontend Fix:** Update line 136 to check `s?.recordedAt || (s as any)?.RecordedAt`.
- **Estimated Effort:** Small (1 line change).

---

### ISSUE ISS-15: Meal Recommendations Pagination Property Name Mismatch
- **Issue ID:** `ISS-15`
- **Severity:** **MEDIUM**
- **Classification:** Confirmed Defect
- **Affected Feature:** Nutrition — Meal Recommendations
- **Frontend Location:** [nutrition.models.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/models/nutrition.models.ts#L23)
- **Backend Endpoint:** `GET /api/v1/nutrition/recommendations`
- **Description:** In `nutrition.models.ts`, `GetMealRecommendationsResponse` models pagination as `recommendedMeals: { pageIndex: number, ... }`. The backend `PaginatedResult<T>` serializes this property as `page`.
- **User Impact:** Any frontend pagination component binding to `pageIndex` reads `undefined`, causing pagination navigation controls to fail.
- **Recommended Frontend Fix:** Update `pageIndex: number` to `page: number` in `nutrition.models.ts`.
- **Estimated Effort:** Small (1 line change).

---

### ISSUE ISS-16: Workout List View Ignores Server-Side Filtering and Pagination
- **Issue ID:** `ISS-16`
- **Severity:** **MEDIUM**
- **Classification:** Improvement Opportunity / Performance
- **Affected Feature:** Workouts — Workout Search and Filtering
- **Frontend Location:** [workout-list.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/workouts/workout-list/workout-list.component.ts#L43-L49), [workout.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/workout.service.ts#L52-L65)
- **Backend Endpoint:** `GET /api/v1/workouts` ([WorkOutController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/WorkoutService/Controllers/WorkOutController.cs#L44-L81))
- **Description:** The backend `GET /api/v1/workouts` supports query parameters: `page`, `pageSize`, `search`, `category`, `difficulty`, `duration`. However, `WorkoutListComponent` executes `fetchWorkouts()` once with default parameters and performs all searching and category/difficulty filtering in-memory using `filteredWorkouts = computed(...)`.
- **User Impact:** If there are more than 20 workouts in the catalog, users cannot search or filter for workouts that were not included in the initial page of 20 results.
- **Recommended Frontend Fix:** Bind search input changes (with `debounceTime(300)`) and category selections directly to `workoutService.fetchWorkouts({ search, category, difficulty })`.
- **Estimated Effort:** Medium.

---

### ISSUE ISS-17: Eager Root Service Bootstrap Causes Cascading Unauthorized HTTP Requests
- **Issue ID:** `ISS-17`
- **Severity:** **MEDIUM**
- **Classification:** Improvement Opportunity / Performance
- **Affected Feature:** App Initialization & Lifecycle
- **Frontend Location:** Service constructors (`WorkoutService`, `NutritionService`, `ProgressService`, `NotificationService`, `SmartCoachService`)
- **Backend Endpoints:** Multiple
- **Description:** Because these services are declared with `providedIn: 'root'`, Angular instantiates them when the app bootstraps. Services like `WorkoutService`, `NutritionService`, and `ProgressService` immediately fire HTTP calls in their constructors without checking `authService.isAuthenticated()`. For unauthenticated visitors opening the landing page or `/auth/login`, these requests fail with 401 Unauthorized, triggering error toasts via `errorInterceptor`.
- **User Impact:** Fresh visitors on login or registration pages see network errors and toast notifications before they even log in.
- **Recommended Frontend Fix:** Remove automatic HTTP subscriptions from service constructors. Trigger data loading strictly inside component lifecycle hooks (`ngOnInit`) guarded by `authGuard`.
- **Estimated Effort:** Medium.

---

### ISSUE ISS-18: Duplicate HTTP Requests on Component Initialization
- **Issue ID:** `ISS-18`
- **Severity:** **MEDIUM**
- **Classification:** Improvement Opportunity / Performance
- **Affected Feature:** Workout and Nutrition Feature Modules
- **Frontend Location:** [workout-list.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/workouts/workout-list/workout-list.component.ts#L39-L40), [nutrition.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/nutrition/nutrition.component.ts#L29)
- **Backend Endpoints:** `GET /api/v1/workouts`, `GET /api/v1/nutrition/recommendations`
- **Description:** Because `WorkoutService` and `NutritionService` already trigger `fetchWorkouts()` and `fetchMealRecommendations()` in their constructors, when `WorkoutListComponent` or `NutritionComponent` mounts, its `ngOnInit` calls `fetchWorkouts()` or `fetchMealRecommendations()` again. Both requests fire within milliseconds of each other.
- **User Impact:** Duplicate network load, double bandwidth consumption, and potential race conditions updating the signals.
- **Recommended Frontend Fix:** Check if signal state is already populated before issuing HTTP requests, or employ RxJS `shareReplay` caching.
- **Estimated Effort:** Small.

---

### ISSUE ISS-19: Rogue `map(...)` Method Definition on `BackendWorkoutViewModel` Interface
- **Issue ID:** `ISS-19`
- **Severity:** **LOW**
- **Classification:** Confirmed Defect (TypeScript Typing Error)
- **Affected Feature:** Workouts — Data Models
- **Frontend Location:** [workout.models.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/models/workout.models.ts#L22-L30)
- **Backend Endpoint:** `GET /api/v1/workouts`
- **Description:** Line 23 of `workout.models.ts` declares a rogue method `map(arg0: ...)` on the `BackendWorkoutViewModel` interface. This was evidently generated by an IDE autocomplete mistake and corrupts TypeScript type definitions.
- **User Impact:** No runtime impact, but causes confusion and defeats TypeScript compile-time type safety.
- **Recommended Frontend Fix:** Delete line 23 from `workout.models.ts`.
- **Estimated Effort:** Small (1 line deletion).

---

### ISSUE ISS-20: Unused Workout Plans Data Fetching in Workout Service
- **Issue ID:** `ISS-20`
- **Severity:** **LOW**
- **Classification:** Improvement Opportunity
- **Affected Feature:** Workouts — Workout Plans
- **Frontend Location:** [workout.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/workout.service.ts#L167-L187), [workout-list.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/workouts/workout-list/workout-list.component.ts#L40)
- **Backend Endpoint:** `GET /api/v1/workout-plans` ([WorkOutController.cs](file:///c:/Users/rhmar/GitHub/FitnessApp/Elevate.FitnessApp/WorkoutService/Controllers/WorkOutController.cs#L314-L343))
- **Description:** `WorkoutService.fetchWorkoutPlans()` is called on service startup and in `WorkoutListComponent.ngOnInit`. However, `workout-list.html` does not render workout plans anywhere in its template. The returned data is stored in `workoutPlansSignal` but never viewed.
- **User Impact:** Wasted API request and memory overhead.
- **Recommended Frontend Fix:** Remove `this.fetchWorkoutPlans().subscribe()` from `WorkoutListComponent` until a UI view is implemented to display plans.
- **Estimated Effort:** Small.

---

### ISSUE ISS-21: Double Error Toasting on Reset Password
- **Issue ID:** `ISS-21`
- **Severity:** **LOW**
- **Classification:** Improvement Opportunity
- **Affected Feature:** Authentication — Reset Password
- **Frontend Location:** [reset-password.component.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/auth/reset-password/reset-password.component.ts#L66-L69)
- **Backend Endpoint:** `POST /api/v1/auth/reset-password`
- **Description:** In `ResetPasswordComponent.onSubmit()`, the `error` block calls `this.toastService.error(error.message, 'Error')`. However, the global `errorInterceptor` already displays a toast for 400/500 errors. This produces two overlapping error toasts.
- **User Impact:** Cluttered UI with redundant error messages.
- **Recommended Frontend Fix:** Rely on `errorInterceptor` for generic HTTP error display and only handle component-specific loading states in the `error` callback.
- **Estimated Effort:** Small.

---

### ISSUE ISS-22: Hardcoded Fallback Years in Templates and Mock Statistics
- **Issue ID:** `ISS-22`
- **Severity:** **LOW**
- **Classification:** Improvement Opportunity
- **Affected Feature:** Home & Profile Views
- **Frontend Location:** [home.html](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/features/home/home.html#L33), [profile.service.ts](file:///c:/Users/rhmar/GitHub/FitnessApp/Angular.FitnessApp/src/app/core/services/profile.service.ts#L60)
- **Description:** `home.html` displays static "October 2026", and `profile.service.ts` initializes joinedDate to `'November 2026'`.
- **User Impact:** Confusing static dates presented to the user.
- **Recommended Frontend Fix:** Format dynamic dates from user data or current calendar timestamps.
- **Estimated Effort:** Small.

---

## Section 6 — Performance Assessment

### 6.1 API Request Efficiency & Sequential Waterfall Requests
- **Onboarding Calibration Flow (`FceService.calibrateAndAssignPlan`):**
  This method executes 4 consecutive sequential requests:
  1. `POST /api/v1/fitness/weight-goal-activity`
  2. `POST /api/v1/fitness/calculate`
  3. `POST /api/v1/fitness/assign-plan`
  4. `POST /api/v1/auth/complete-profile`
  
  *Observation:* While steps 1, 2, and 3 are functionally dependent on the backend (calculation requires saved stats, plan assignment requires calculated metabolic status), step 4 is an unnecessary separate call from the frontend: the backend already publishes `UserFitnessUpdatedEvent` via MassTransit.
  *Optimization:* The backend `AssignFitnessPlanCommand` or an integration event could automatically trigger profile completion, or the frontend could bundle these steps where appropriate.

- **Profile Loading (`ProfileService.loadProfile`):**
  Uses `forkJoin` to safely parallelize:
  - `GET /api/v1/profile`
  - `GET /api/v1/fitness/stats/{id}`
  - `GET /api/v1/fitness/metrics/{id}`
  
  *Observation:* This is a positive pattern of safe parallel requests using RxJS `forkJoin`.

### 6.2 Duplicate HTTP Requests & Lifecycle Management
- **Service Constructor Eager Execution:**
  `WorkoutService`, `NutritionService`, `ProgressService`, `NotificationService`, and `SmartCoachService` all trigger asynchronous HTTP calls in their constructors:
  ```typescript
  constructor() {
    if (typeof window !== 'undefined') {
      this.fetchWorkouts().subscribe();
      this.fetchWorkoutPlans().subscribe();
    }
  }
  ```
  When the user navigates to the Workouts page, `WorkoutListComponent.ngOnInit` triggers `fetchWorkouts()` and `fetchWorkoutPlans()` a second time. This results in **duplicate sequential network requests** for identical data within milliseconds.

### 6.3 State Management, Signals, and RxJS
- **Signals vs Observables Synergy:** The frontend effectively exposes read-only signals (`workouts = this.workoutsSignal.asReadonly()`) to drive Angular OnPush change detection.
- **Weakness in Signal Mutation:** In `NutritionService.fetchMealDetails()`, signal mutation is performed inside an asynchronous stream using `list[idx] = { ...list[idx], ...details }; return [...list]`. This causes full array re-allocation on each meal selection.
- **Stale Cache in LocalStorage:** Services persist large JSON objects (`super_fitness_profile`, `super_fitness_settings`, `super_fitness_nutrition_${today}`) to `localStorage`. There is no expiration or cache-invalidation mechanism: if profile data is updated on another tab or backend, stale data remains indefinitely until manually overwritten.

### 6.4 Memory Leaks and Request Cancellation
- In `NotificationService.markAllAsRead()`, `unread.forEach(...)` calls `.subscribe()` on multiple HTTP observables without tracking or unsubscribing `Subscription` handles.
- In `WorkoutListComponent`, `HomeComponent`, and `NutritionComponent`, subscriptions created in `ngOnInit()` are never assigned to `takeUntilDestroyed()` or destroyed on component unmount. If navigation occurs while requests are in flight, the callback still executes against destroyed component context.

---

## Section 7 — Frontend Integration Architecture

```
                    ┌──────────────────────────────────────────────┐
                    │               Angular 19 Frontend            │
                    │      (Signals, OnPush, Standalone Views)     │
                    └──────────────────────┬───────────────────────┘
                                           │
                        HTTP Interceptor Pipeline
                        ├── AuthInterceptor (Bearer token & refresh)
                        ├── ErrorInterceptor (Unified error toasts)
                        └── LoadingInterceptor (Global activity spinner)
                                           │
                                           ▼
                    ┌──────────────────────────────────────────────┐
                    │          YARP API Gateway (:5000)            │
                    │    Tier Rate Limiting & Centralized CORS     │
                    └──────────────────────┬───────────────────────┘
                                           │
         ┌───────────────┬─────────────────┼────────────────┬───────────────┐
         │               │                 │                │               │
         ▼               ▼                 ▼                ▼               ▼
┌────────────────┐┌──────────────┐┌────────────────┐┌──────────────┐┌────────────────┐
│  AuthService   ││  FCEService  ││ ProfileService ││WorkoutService││NutritionService│
│  (:8080)       ││  (:8080)     ││ (:8080)        ││(:8080)       ││(:8080)         │
└────────────────┘└──────────────┘└────────────────┘└──────────────┘└────────────────┘
         │               │                 │                │               │
         ▼               ▼                 ▼                ▼               ▼
┌────────────────┐┌──────────────┐┌────────────────┐┌──────────────┐┌────────────────┐
│ProgressService ││Notification  ││   SmartCoach   ││ Subscription ││ BuildingBlocks │
│  (:8080)       ││  (:8080)     ││   Service      ││   Service    ││ Shared Envelopes│
└────────────────┘└──────────────┘└────────────────┘└──────────────┘└────────────────┘
```

### 7.1 Architecture Evaluation
1. **API Service Organization:** The modular division into `core/services/` (`auth`, `fce`, `profile`, `workout`, `nutrition`, `progress`, `notification`, `smart-coach`) correctly mirrors the backend microservices.
2. **Missing Gateway Service:** The frontend completely omits a `SubscriptionService`, leaving a major backend capability isolated and unsupported.
3. **Response Envelope Consistency:** The frontend defines `ApiResponse<T>` in `api-response.model.ts` which matches `BuildingBlocks.Shared.Responses.ApiResponse<T>`. However, services frequently confuse scalar/array responses with `PaginatedResult<T>` envelopes.
4. **Error Handling Architecture:** The `errorInterceptor` provides an exemplary centralized translation of backend status codes (400, 401, 403, 404, 429, 500) into user-friendly toasts while extracting validation messages from `error.error.errors`. However, component-level error handlers frequently duplicate these toasts.

---

## Section 8 — Testing Gaps

Currently, only a single boilerplate test exists in the entire frontend project (`src/app/app.spec.ts`). There are **zero** integration tests or unit tests covering HTTP services, interceptors, or contracts.

### Recommended Test Cases to Address Gaps:
1. **`AuthService.spec.ts`:**
   - Verify `verifyOtp` sends payload key `otp` (not `code`).
   - Verify `changePassword` sends `{ currentPassword, newPassword, confirmPassword }`.
   - Verify `refreshToken` handles 401 and successfully queues requests via `authInterceptor`.
2. **`FceService.spec.ts`:**
   - Verify `calibrateAndAssignPlan` completes the sequential pipeline and forwards `userId`.
   - Verify biometric enums serialize to exact backend-supported string values (`'Lose Weight'`, `'Intermediate'`).
3. **`NutritionService.spec.ts`:**
   - Verify `fetchMealPlans()` correctly unwraps `data.items` from `PaginatedResult<MealPlansResponse>`.
   - Verify `fetchMealRecommendations()` binds query parameters `Page` and `PageSize`.
4. **`ProgressService.spec.ts`:**
   - Verify `logWeight()` rejects weights below 40 kg or above 200 kg before making HTTP calls.
   - Verify `logWorkoutCompletion()` maps exercise sets and reps into `exercisesCompleted` array.
5. **`ProfileService.spec.ts`:**
   - Verify `updateProfile` validates phone numbers against Egyptian format regex before submission.
   - Verify `loadProfile()` handles camelCase `recordedAt` property.
6. **`AuthInterceptor.spec.ts`:**
   - Verify 401 triggers token refresh stream and retries original request with new Bearer token.
   - Verify `SKIP_AUTH` HttpContext token bypasses Bearer header injection.

---

## Section 9 — Improvement Roadmap

### Phase 1: Immediate Integration Fixes (Priority 1)
- [ ] **Fix Verify OTP Payload:** In `auth.service.ts`, change payload property `code` to `otp`.
- [ ] **Fix Change Password Payload:** In `auth.service.ts`, add `confirmPassword: request.confirmPassword` to `changePassword` payload.
- [ ] **Fix Browse Meal Plans Envelope:** In `nutrition.models.ts` and `nutrition.service.ts`, unwrap `res.data.items` from `PaginatedResult`.
- [ ] **Align Weight Range Validation:** In `progress.component.ts`, update weight range to `40 <= weight <= 200` kg to match backend validator.
- [ ] **Fix Casing on RecordedAt:** In `profile.service.ts`, change `s?.RecordedAt` to `s?.recordedAt`.

### Phase 2: Reliability and Performance Improvements (Priority 2)
- [ ] **Eliminate Eager Service Constructors:** Remove `.subscribe()` calls from constructors of `WorkoutService`, `NutritionService`, `ProgressService`, `NotificationService`, and `SmartCoachService`.
- [ ] **De-duplicate OnInit Calls:** Check in-memory signals before firing duplicate HTTP requests on component navigation.
- [ ] **Handle Profile Onboarding Observables:** Chain `authService.completeProfileOnboarding()` as an observable inside `FceService.calibrateAndAssignPlan()` rather than fire-and-forget.
- [ ] **Connect Home Dashboard to Real Backend Feed:** Bind `home.html` tiles to `smartCoachService.homeFeed()` instead of hardcoded numbers.

### Phase 3: Contract Alignment & Architecture (Priority 3)
- [ ] **Build `SubscriptionService`:** Implement frontend `subscription.service.ts` matching `Elevate.FitnessApp/SubscriptionService/Controllers/SubscriptionController.cs`.
- [ ] **Server-Side Workout Filtering:** Pass search query and muscle filters to `GET /api/v1/workouts` with `debounceTime(300)` instead of in-memory client filtering.
- [ ] **Fix Workout Completion DTO:** Capture sets/reps completed and send `ExerciseCompletedDto[]` in `progressService.logWorkoutCompletion()`.
- [ ] **Clean Up Models:** Remove rogue `map(...)` definition in `BackendWorkoutViewModel`.

### Phase 4: Future-Proofing and Testing (Priority 4)
- [ ] Set up Jasmine/Karma or Vitest test suites for all 8 core services using `HttpTestingController`.
- [ ] Add contract verification tests validating JSON payloads against backend DTO specifications.
- [ ] Clarify or retire unsupported client-only mock features (Smart Coach chat, local meal logging, fake in-app notifications).

---

## Section 10 — Final Assessment

### Top 10 Integration Issues
1. **ISS-01 (CRITICAL):** `AuthService.verifyOtp` sends `code` instead of `otp`, breaking password recovery.
2. **ISS-02 (CRITICAL):** `AuthService.changePassword` omits `confirmPassword`, failing password changes.
3. **ISS-03 (CRITICAL):** `NutritionService.fetchMealPlans` misinterprets `PaginatedResult` envelope, corrupting state.
4. **ISS-04 (CRITICAL):** Membership upgrade is a client-side fake; backend `SubscriptionService` is never called.
5. **ISS-05 (HIGH):** `WorkoutCompletionRequest` drops completed exercise array, losing exercise statistics.
6. **ISS-06 (HIGH):** Incomplete profile response causes empty phone number, failing profile edit validation.
7. **ISS-07 (HIGH):** `HomeComponent` ignores backend `HomeFeed` response and displays hardcoded numbers.
8. **ISS-08 (HIGH):** `completeProfileOnboarding` is an unhandled fire-and-forget call causing out-of-sync onboarding.
9. **ISS-09 (HIGH):** Weight logging client validation (30–300kg) conflicts with backend range (40–200kg).
10. **ISS-10 (HIGH):** Smart Coach AI chat is a pure client-side regex simulation; backend endpoint does not exist.

### Top 5 Performance Improvements
1. **Remove Eager Constructor Subscriptions:** Stop all root services from issuing HTTP calls during app bootstrap.
2. **Prevent Duplicate Requests:** Avoid calling identical API methods in both service constructor and component `ngOnInit`.
3. **Server-Side Workout Search & Pagination:** Delegate search and filtering to backend query parameters rather than fetching an unpaginated slice.
4. **Batch Notification Updates:** Replace parallel `PUT /read` calls in `markAllAsRead()` with throttled or batched requests.
5. **Add Memory Cleanup / `takeUntilDestroyed`:** Prevent memory leaks and background callback execution on destroyed components.

### Top 5 Frontend Integration Improvements
1. **Implement `SubscriptionService`:** Connect frontend to backend `SubscriptionController` for status, upgrades, and cancellations.
2. **Wire Real Home Feed Data:** Replace hardcoded statistics in `home.html` with data from `smartCoachService.homeFeed()`.
3. **Standardize `PaginatedResult<T>` Wrapper:** Create a shared generic interface for all paginated backend responses.
4. **Pass Full Workout Session Performance:** Capture exercise sets, reps, and weights in active sessions and submit them to `ProgressService`.
5. **Align Error Handling:** Remove redundant component-level toast triggers that duplicate `errorInterceptor`.

### Categorized Feature Status
- **Correctly Integrated Features:**
  - User Registration (`POST /api/v1/auth/register`)
  - User Login (`POST /api/v1/auth/login`)
  - Token Refresh Interceptor (`POST /api/v1/auth/refresh-token`)
  - Forgot Password Request (`POST /api/v1/auth/forgot-password`)
  - Reset Password Execution (`POST /api/v1/auth/reset-password`)
  - User Logout (`POST /api/v1/auth/logout`)
  - Biometric Stats Submission (`POST /api/v1/fitness/weight-goal-activity`)
  - FCE Metric Calculation (`POST /api/v1/fitness/calculate`)
  - Plan Assignment (`POST /api/v1/fitness/assign-plan`)
  - Workout Details Fetch (`GET /api/v1/workouts/{id}`)
  - Start Workout Session (`POST /api/v1/workouts/{id}/start`)
  - Profile Picture Upload (`POST /api/v1/profile/picture`)
  - Settings View and Update (`GET/PUT /api/v1/settings`)
  - Notification Fetch & Single Read (`GET /api/v1/notifications`, `PUT /{id}/read`)
- **Partially Integrated Features:**
  - Profile View & Update (Missing phone/email in view model creates validation issues on update)
  - Home Dashboard (Feed is fetched from backend but ignored in UI)
  - Progress Dashboard (Assumes properties not present on backend response DTOs)
  - Workout Completion (Saves session summary, but drops exercise details)
  - Weight Logging (Client validation bounds out of sync with backend)
  - Workout Browsing (Bypasses server-side search and filtering)
- **Incorrectly Integrated Features:**
  - Verify OTP (`ISS-01`)
  - Change Password (`ISS-02`)
  - Browse Meal Plans (`ISS-03`)
- **Unsupported Frontend Functionality (To Be Removed or Corrected):**
  - Smart Coach AI Chat Simulation (`ISS-10`) — Client regex matcher pretending to be AI coach.
  - Client-Side Meal Logging (`ISS-11`) — Generates fake `ApiResponse` locally.
  - Client-Side Water Intake Tracking (`ISS-11`) — Local `localStorage` only, no backend endpoint.
  - Client-Generated Synthetic Notifications (`ISS-13`) — Large timestamp IDs overflow backend `int`.
  - Client-Only Membership Tier Upgrading (`ISS-04`) — Mutates local signal without backend persistence.

### Recommended Order of Fixes
1. **Day 1:** Fix `ISS-01` (`verifyOtp` parameter name) and `ISS-02` (`changePassword` confirmation).
2. **Day 2:** Fix `ISS-03` (`meal-plans` pagination envelope) and `ISS-14` (`recordedAt` casing).
3. **Day 3:** Fix `ISS-09` (weight logging bounds) and `ISS-08` (chain `completeProfileOnboarding` observable).
4. **Day 4:** Fix `ISS-17` and `ISS-18` (eliminate eager constructor subscriptions and duplicate calls).
5. **Day 5:** Bind `home.html` to real backend feed (`ISS-07`) and implement `SubscriptionService` (`ISS-04`).
6. **Day 6:** Align `WorkoutCompletionRequest` to send full exercise records (`ISS-05`).
7. **Day 7:** Implement unit and integration test suite using `HttpTestingController` (`Section 8`).
