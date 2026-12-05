# Fitness App — Frontend ↔ Backend API Consistency Report

**Assessment date:** 2026-12-04
**Scope:** Angular 21 frontend (`Angular.FitnessApp`) against the .NET microservices backend (`Elevate.FitnessApp`) reached through the YARP gateway at `http://localhost:5050/api/v1`.
**Method:** Every finding below is based on (a) real HTTP calls against the locally running backend (logged in `qa-evidence/api-calls.jsonl`, tokens and test e-mails redacted), (b) the running Angular app in a browser, and/or (c) reading the source code. Each finding says which. No mocked responses were used as evidence.

Related reports: [FITNESS_QUALITY_ASSESSMENT.md](FITNESS_QUALITY_ASSESSMENT.md) (full issue register), [FITNESS_TEST_RESULTS.md](FITNESS_TEST_RESULTS.md), [FITNESS_PERFORMANCE_REPORT.md](FITNESS_PERFORMANCE_REPORT.md).

---

## 1. Summary

| Area | Result |
|---|---|
| Endpoint paths and HTTP methods used by the frontend | All frontend calls reach an existing backend route **except** cross-service plan IDs (Workout vs FCE) and SmartCoach's internal call to Workout (stale path). |
| Response envelope (`ApiResponse<T>`) | Consistent for handler results. **Inconsistent** for model-binding errors (ASP.NET `ProblemDetails`), 401s (empty body), gateway 502 (empty body) and `ResponseFactory` errors (error *code* used as the message). |
| Enum serialization | **Broken round-trip**: backend returns enum *names* (`GetFitter`, `LoseWeight`) but only accepts *EnumMember values* (`"Get Fitter"`) on input. |
| Validation rules | Frontend and backend disagree on height range, upload size/type, and subscription duration. |
| Authorization | Progress enforces ownership (403 for another user's stats, weight history, achievements; 404 when completing another user's session). **FCE does not** (IDOR, Critical). Subscription/Nutrition user-ID routes were not probed. |
| Cross-service data sync | Several synchronization failures: premium flag never reaches Auth, home feed cache never invalidated, FCE stats not updated by weight logs, workout `CompletedAt` never set. |
| Endpoints that could not be verified | Listed in §7. |

---

## 2. Endpoint verification matrix

Counts are the HTTP statuses actually observed during this session (gateway unless prefixed with a direct service port). Repeated `200`s come mostly from the latency runs.

### Auth service (`/auth`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `AuthService.register` | POST `/auth/register` | 201 ×2, 409 ×1, 400 ×1 | 400 for a 5-error payload listed only 2 errors (QA-041). |
| `AuthService.login` | POST `/auth/login` | 200 ×3, 401 ×1 | 401 body empty (no envelope). `isPremium` claim stays `False` after upgrade (QA-004). |
| `authInterceptor` | POST `/auth/refresh-token` | 200 ×1, 401 ×3 | Refresh revokes **all** of the user's refresh tokens (QA-011). Response user object ignored by frontend. |
| `AuthService.logout` | POST `/auth/logout` | 200 | Revokes every session of the user; access token stays valid until expiry. |
| `AuthService.forgotPassword` | POST `/auth/forgot-password` | 200 ×1, 404 ×1 | 404 `USER_NOT_FOUND` reveals whether an account exists (QA-016). |
| `AuthService.verifyOtp` | POST `/auth/verify-otp` | 400 ×1 (wrong code) | Success path not exercised (no e-mail access). No attempt limit in code (QA-017). |
| `AuthService.resetPassword` | POST `/auth/reset-password` | not called | Requires a valid OTP; blocked (§7). |
| `FceService` (onboarding last step) | POST `/auth/complete-profile` | 200 ×2 | OK. |
| `AuthService.changePassword` | PUT `/auth/change-password` (direct :5018) | 400 ×1 | Dead code in frontend; the UI uses `/profile/change-password`. |

### FCE service (`/fitness`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `FceService.submitStats` | POST `/fitness/weight-goal-activity` | 201 ×4, 400 ×2 | Body carries `userId`; **not checked against the token** (QA-001). Rejects `GetFitter`/`LoseWeight` that the backend itself returns (QA-005). Height `<140` rejected while UI allows 130 (QA-030). |
| `FceService` / `ProfileService` | GET `/fitness/stats/{userId}` | 200 ×3 | Returns another user's stats (QA-001). |
| `FceService` | POST `/fitness/calculate` | 200 ×2 | OK. |
| `ProfileService.loadProfile` | GET `/fitness/metrics/{userId}` | 200 | Returns another user's metrics (QA-001). `maxCalorie` can be `double.MaxValue` (QA-025). |
| `FceService` | PUT `/fitness/recalculate/{userId}` | 200 ×3 | Any user can recalculate any user (QA-001). |
| `FceService.assignPlan` | POST `/fitness/assign-plan` | 200 ×2, 500 ×2 | Second assignment for the same user → 500 (`ReasonForChange` NULL insert) (QA-010). |
| `WorkoutPlanDetails` | GET `/fitness/plan-configs` | 200, 400 ×1 | IDs (`get-fitter-hard`) do not exist in Workout service (QA-009). |
| — | GET `/fitness/plans/{planId}` | 200, 404 | OK. |

### Workout service (`/workouts`, `/workout-plans`, `/exercises`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `WorkoutService.loadWorkouts` | GET `/workouts?page&pageSize` | 200, 400 ×1, 401 ×2 | `pageSize=1000` silently returns 10 (QA-043). `hasMore = length === 12` heuristic (QA-042). Frontend fabricates `exercisesCount`, `workoutsCount`, `durationWeeks` and calories (QA-034). |
| `WorkoutService.loadWorkout` | GET `/workouts/{id}` | 200, 404 | OK. |
| `WorkoutService.startSession` | POST `/workouts/{id}/start` | 200 | Session reaches Progress only via RabbitMQ (eventual consistency). |
| `WorkoutPlanDetails` | GET `/workouts/by-plan/{planId}` | 200 | Returns `[]` for FCE plan IDs (QA-009). |
| `WorkoutPlanDetails` | GET `/workout-plans/{planId}` | 200 (`plan-core-conditioning`), 404 (`get-fitter-hard`) | ID-space mismatch with FCE (QA-009). |
| `WorkoutService` | GET `/workout-plans` | 200 | OK. |
| `ExerciseService` | GET `/exercises`, `/exercises/{id}` | 200, 404 | OK. |
| `WorkoutService.fetchWorkoutPlanById`, `finishSession` | — | not called | Dead code in frontend. |
| SmartCoach `WorkoutClient` (backend→backend) | GET `/api/v1/WorkOut/GetWorkOuts` | route does not exist | Home `suggestedWorkouts` always `[]` (QA-008). `WorkoutClient.cs:7`. |

### Progress service (`/progress`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `ProgressService.loadDashboard` | GET `/progress?period=` | 200, 400 ×1, 502 ×1 (service stopped) | Weekly/Monthly empty after a completed workout because `CompletedAt` is never set (QA-006). 502 has empty body. |
| `ProgressService` | GET `/progress/stats/{userId}` | 200 own, **403** other | Ownership enforced ✔. `updatedAt` = `0001-01-01`. |
| `ProgressService` | GET `/progress/weight-history/{userId}` | 200 own, **403** other | Ownership enforced ✔. Duplicate same-day entries allowed. |
| `ProgressService` | GET `/progress/achievements` | 200 own, 403 other | Always empty — no achievements seeded (QA-028). |
| `ProgressService.logWeight` | POST `/progress/weight` | 201 ×3, 400 ×1 | Does not update FCE stats; BMR uses a different weight than the profile (QA-026). |
| `ProgressService.logWorkoutCompletion` | POST `/progress/workouts` | 201 ×1, 404 ×3 | 404 for fake `sess_<timestamp>` fallback IDs, for completing twice (correct), and before the RabbitMQ read model arrives. Reps/weight fabricated by UI (QA-035). |

### Profile service (`/profile`, `/settings`, `/uploads`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `ProfileService.loadProfile` | GET `/profile` | 200, 401 ×2 | Goal shown as enum name `GetFitter`. |
| `ProfileService.updateProfile` | PUT `/profile` | 200 ×2, 400, 409 | Name change not reflected on Home for up to 1 h (QA-007). |
| `ProfileService.updateMetrics` | POST `/fitness/weight-goal-activity` | 400 | Sends back the goal string it received (`GetFitter`) → 400 "The command field is required." (QA-005). |
| `ProfileService.changePassword` | PUT `/profile/change-password` | 401 (wrong current password) | 401 is treated by the interceptor as token expiry (QA-012). |
| `ProfileService.uploadPicture` | POST `/profile/picture` | 200 | Returns relative `/uploads/profile-pictures/{id}.png`; frontend resolves it against `:4200` → not an image (QA-013). Frontend allows 10 MB/any image, backend 5 MB JPG/PNG (QA-031). |
| `<img>` avatar | GET `/uploads/profile-pictures/{id}.png` | gateway 404; `:4200` returns HTML; direct service 200 | No gateway route for `/uploads` (QA-013). |
| `SettingsService` | GET/PUT `/settings` | 200, 400 ×1 | Units preference stored but not applied; language shown raw (`en`). |

### Subscription service (`/subscription`)

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `SubscriptionService.status` | GET `/subscription/status` | 200 | OK. |
| `SubscriptionService.upgrade` | POST `/subscription/upgrade` | 200 ×3, 500 ×2 | "Extend" **replaces** expiry with `now + months` (QA-002). Invalid `durationMonths` → 500 `SRV_DATABASE_ERROR` (QA-029). `UpgradeToPremiumHandler.cs:45`. |
| `SubscriptionService.cancel` | POST `/subscription/cancel` | 409 ×2, 404 ×1 | Always 409 `RES_ALREADY_CANCELED` because `AutoRenew` defaults to `false` and upgrade never sets it (QA-003). Frontend toasts the raw code. |

### Nutrition, Notifications, Home

| Frontend caller | Method & path | Observed | Contract notes |
|---|---|---|---|
| `NutritionService` | GET `/nutrition/recommendations?mealType=` | 200, 400 ×1 | "All" tab fans out 4 requests although the backend supports a single query without `mealType` (QA-037). |
| `NutritionService` | GET `/nutrition/meal-plans`, `/meal-plans/by-calories` | 200, 400 | OK. |
| `NutritionService` | GET `/nutrition/meals/{id}` | 200, 404 | `type` returned as integer `0` here, string `"Breakfast"` elsewhere (QA-038). |
| `NotificationService` | GET `/notifications` | 200 | Always empty: no notification producer fires in normal use (no achievements). |
| `NotificationService.markRead` | PUT `/notifications/{id}/read` | 404 / 400 / 404 for invalid IDs | Error paths correct. Success path not verifiable (no notifications). `markAllAsRead` issues N PUTs. |
| `HomeService` | GET `/home` | 200, 503 ×1 | 1 h Redis cache, no invalidation (QA-007). 503 for the whole feed if one dependency is down on a cache miss (QA-008). |

---

## 3. Response envelope consistency

| Source of response | Shape observed | Consistent with `ApiResponse<T>`? |
|---|---|---|
| Handler success / handler error | `{isSuccess, message, data, errors, statusCode, timestamp}` | ✔ |
| `ResponseFactory` errors | `errors` is `{ "RES_NOT_FOUND": ["RES_NOT_FOUND"] }` — the *code* is repeated as the message | Shape ✔, content ✘ — the UI shows codes like `RES_ALREADY_CANCELED` to users |
| ASP.NET model binding / JSON conversion failure | RFC 7807 `ProblemDetails` (`title`, `errors.command`, `errors.$.goal`) | ✘ — frontend error interceptor reads the first `errors` entry and shows "The command field is required." |
| JWT middleware 401 | empty body | ✘ |
| Gateway when a service is down | 502, empty body | ✘ |
| Unhandled exception (assign-plan, upgrade with bad duration) | 500 `SRV_DATABASE_ERROR` | Shape ✔, but leaks that it is a DB error and should have been a 400/409 |

## 4. Enum and type contract

| Field | Backend output | Backend accepted input | Frontend sends | Result |
|---|---|---|---|---|
| `goal` | `"GetFitter"`, `"LoseWeight"` (enum name) | `"Get Fitter"`, `"Lose Weight"` (EnumMember) | Value it previously received | **400** (Confirmed, API + browser) |
| `activityLevel` | enum name | EnumMember value | Value it previously received | **400** |
| Meal `type` | `0` in meal details; `"Breakfast"` in lists | — | — | Inconsistent display |
| Achievement `criteriaType` | enum 1..3 | — | Frontend maps 0..3 | Wrong description (code) |
| `AchievementsDto` | record is `(Id, IconUrl, Name, …)`; handler constructs `(Id, Name, IconUrl, …)` | — | — | Name and icon swapped (code, `ViewProgressDashboardHandler.cs:53` vs `AchievementsDto.cs:5`; not runtime-verifiable — no achievements exist) |
| DateTimes | Values read back from SQL Server have no `Z` suffix | — | Parsed as local time | Off-by-timezone risk (Potential) |
| `maxCalorie` | `1.7976931348623157e+308` (`double.MaxValue`) | — | Rendered verbatim | "2501–1.7976931348623157e+308 kcal" in UI |

## 5. Validation rule alignment

| Rule | Frontend | Backend | Status |
|---|---|---|---|
| Height | slider min 130 cm (`questionnaire.html:223`) | min 140 | **Mismatch** — 400 confirmed with 135 cm |
| Weight | slider max 160 kg | larger range accepted | Frontend narrower (users >160 kg cannot onboard) |
| Profile picture | any `image/*`, ≤10 MB (`profile.component.ts:134-138`) | JPG/PNG, ≤5 MB | **Mismatch** (code) |
| Subscription duration | free number from UI options | not validated → 500 | **Missing backend validation** |
| Registration | per-field client validation | returns only 2 of 5 errors | Partial |

## 6. Feature traceability and data synchronization

| Feature | Data flow | Verified result |
|---|---|---|
| Onboarding questionnaire | submit stats → calculate → assign plan → complete profile (4 sequential calls, non-transactional) | Works first time. Re-running fails at assign-plan (500) after stats were already saved (QA-010). |
| Profile edit (weight/goal/activity) | `PUT /fitness/weight-goal-activity` | **Fails** — enum round-trip (QA-005). |
| Profile name edit → Home greeting | Profile DB → SmartCoach cache | Home shows old name up to 1 h (QA-007). |
| Weight log → BMR/profile | Progress DB only | FCE weight and BMR not updated; profile shows 82.5 kg while BMR uses 79.5 kg (QA-026). |
| Workout completion → dashboard | Workout → RabbitMQ → Progress read model → `WorkoutLog` | Log saved but `CompletedAt = 0001-01-01` → Weekly/Monthly totals 0 (QA-006). |
| Premium upgrade → entitlements | Subscription DB → (expected) Auth `IsPremium` → JWT claim | **No consumer**; `IsPremium` stays false; tokens say `False`; Home shows "Free Member" (QA-004). |
| Plan selection → plan details | FCE plan IDs → Workout plan IDs | ID spaces do not match → 404 / empty (QA-009). |
| Home suggested workouts | SmartCoach → Workout | Stale route → always empty (QA-008). |
| Achievements/notifications | Progress achievements → Notification events | Achievements table empty → nothing ever produced (QA-028). |

## 7. Endpoints not verified (and why)

| Endpoint / path | Reason |
|---|---|
| POST `/auth/verify-otp` success, POST `/auth/reset-password` | Needs the OTP sent by e-mail; no mailbox access in this environment. |
| GET `/workouts/category/{name}` | Not called by any frontend screen exercised; no test written. |
| Admin/`{userId}` mirror routes in Nutrition/Subscription | Not probed with another user's ID in this run. |
| Notification mark-read success | No notifications exist (no producer fires). |
| Achievements payload mapping | No achievements seeded. |
| SmartCoach chat endpoints | Not used by the frontend. |
| Any backend unit/integration tests | `dotnet` SDK not installed on this machine. |
