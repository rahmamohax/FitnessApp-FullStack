# Fitness App — Independent Quality Assessment

**Assessment date:** 2026-12-04
**Assessed commit:** `0aaa9a7` (main) plus uncommitted local changes in `environment*.ts` (API URL `:5050`) and the `Elevate.FitnessApp` submodule.
**Overall rating:** **Not ready for production** (justification in §12).

Companion reports:
- [FITNESS_API_CONSISTENCY_REPORT.md](FITNESS_API_CONSISTENCY_REPORT.md) — endpoint matrix, contracts, data sync
- [FITNESS_PERFORMANCE_REPORT.md](FITNESS_PERFORMANCE_REPORT.md) — measured frontend/backend performance
- [FITNESS_TEST_RESULTS.md](FITNESS_TEST_RESULTS.md) — every test executed, pass/fail/blocked, repro steps
- `qa-evidence/` — redacted API call log (861 calls), latency data, test scripts, compose override used

**How to read the evidence labels**
- **Runtime (API)** — reproduced with real HTTP calls against the running backend; logged in `qa-evidence/api-calls.jsonl`.
- **Runtime (browser)** — observed in the running Angular app.
- **Code** — found by reading source; not reproduced at runtime.
- **Confirmed** = reproduced or unambiguous in code. **Potential** = plausible from code/environment but not proven.

Earlier documents (`FITNESS_FRONTEND_INTEGRATION_AUDIT.md`, `FITNESS_IMPLEMENTATION_PROGRESS.md`, `FITNESS_IMPLEMENTATION_SUMMARY.md`) were treated as claims, not evidence. Several of their claims were found to be untrue (see QA-022).

---

## 1. Executive summary

The application looks complete and the happy path mostly works: registration, login, onboarding, workouts, nutrition and the dashboards all load real data from the backend, and backend latency is very low (single-digit milliseconds warm). The frontend production bundle is small (≈101 kB transferred for the initial load).

However, testing found **2 Critical** and **13 High** severity defects that would hurt real users, their money or their data:

- **Any logged-in user can read and overwrite any other user's fitness data** (FCE service has no ownership checks). Confirmed with two test accounts.
- **"Extend subscription" shortens the subscription** (a 12-month plan extended by 1 month ended up expiring 11 months earlier, and both payments were logged).
- **Subscriptions can never be cancelled**, and **upgrading to Premium never actually makes the user Premium** (the flag is never propagated to the Auth service or the token).
- **Editing goal/activity level on the profile always fails** because the backend rejects the enum values it itself returns.
- **Workout completions never show up in the weekly/monthly dashboard** (`CompletedAt` is never set).
- **Refreshing or deep-linking any protected page sends the user to Home** (SSR prerenders protected routes as a redirect to login).
- **The gateway rate limiter trusts unsigned JWTs**, so anyone can bypass it or claim the Premium tier.
- **Every token refresh logs the user out of all other devices/tabs.**
- **The automated tests claimed in the implementation summary do not exist**: the frontend has exactly one test (`app.spec.ts`).

Backend latency is not the problem; correctness, authorization and cross-service data synchronization are.

## 2. Overall application health

| Dimension | Rating | Basis |
|---|---|---|
| Frontend ↔ backend consistency | **Poor** | Enum round-trip failure, plan ID spaces differ, inconsistent error envelopes, validation mismatches (API report). |
| Functional correctness | **Poor** | 41 of 89 executed checks failed; 5 more were blocked (test results). |
| Security / authorization | **Poor** | IDOR on FCE, rate-limit bypass, permissive CORS, account enumeration. |
| Reliability | **Fair–Poor** | Good service isolation at the gateway, but non-transactional multi-step flows, a 1 h stale cache, and a whole-feed 503 when one dependency fails. |
| Backend performance | **Good** | Warm p95 ≤ 4.4 ms direct, ≤ ~22 ms max through gateway, 0 errors under a 25-request burst (small dataset). |
| Frontend performance | **Good** | 389 kB raw / 101 kB transferred initial JS; LCP 80 ms locally; CLS 0. |
| Maintainability | **Fair** | Strict TypeScript, no `any`, consistent `takeUntilDestroyed`; but dead code, fabricated UI values and inaccurate docs. |
| Test coverage | **Very poor** | 1 frontend test; 22 backend tests could not be run here (no .NET SDK). |

## 3. Frontend–backend consistency assessment

Detailed matrix in [FITNESS_API_CONSISTENCY_REPORT.md](FITNESS_API_CONSISTENCY_REPORT.md). Headlines:

1. **Enums**: backend serializes names (`GetFitter`) but deserializes only EnumMember values (`"Get Fitter"`). Any screen that sends back what it received fails (QA-005).
2. **Plan identifiers**: FCE plan IDs (`get-fitter-hard`) and Workout plan IDs (`plan-core-conditioning`) are different ID spaces; plan details screens break whichever way you enter them (QA-009).
3. **Error envelope**: four different error shapes reach the frontend (ApiResponse, ProblemDetails, empty 401, empty 502). The UI shows raw codes such as `RES_ALREADY_CANCELED` or the misleading "The command field is required." (QA-024).
4. **Validation**: height min 130 (UI) vs 140 (API); upload 10 MB/any image (UI) vs 5 MB JPG/PNG (API); subscription duration not validated server-side (QA-029/030/031).
5. **Cross-service sync**: premium flag, home feed cache, weight → FCE, workout completion time are all not synchronized (QA-004/006/007/026).
6. **Values invented by the frontend**: exercise counts, workout counts, plan duration, calories, target weight, reps and weight used are hard-coded or estimated in the client and presented as real data (QA-027/034/035).

## 4. Functional testing results (summary)

Full list in [FITNESS_TEST_RESULTS.md](FITNESS_TEST_RESULTS.md).

| Workflow | Result |
|---|---|
| Register / login / logout | ✔ works (validation feedback incomplete) |
| Forgot password → OTP → reset | Partially tested; OTP/reset success path blocked (no mailbox) |
| Token refresh | ✔ refreshes, ✘ revokes all other sessions |
| Onboarding questionnaire (first time) | ✔ |
| Re-running onboarding / reassigning plan | ✘ 500 after stats already saved |
| Profile view | ✔ loads; ✘ BMI category, target weight, goal label, avatar wrong |
| Profile edit name | ✔ saved; ✘ Home shows old name ≤1 h |
| Profile edit weight/goal/activity | ✘ always 400 |
| Change password | ✔ correct current password; ✘ wrong current password handled as session expiry |
| Profile picture upload | ✔ upload; ✘ image never displays |
| Workouts list / detail / start | ✔ |
| Workout completion | ✔ saved; ✘ missing from weekly/monthly stats; reps/weight not real |
| Plan details | ✘ "Not found" or empty depending on entry point |
| Nutrition recommendations, meal plans, meal details | ✔ (meal type shown inconsistently; calorie range shows 1.79e+308) |
| Progress dashboard / weight log / history | ✔ loads; ✘ weekly/monthly empty, training time 0.0 h |
| Achievements / notifications | Empty — nothing in the system ever creates them |
| Subscription upgrade | ✔ subscription row; ✘ user never becomes Premium |
| Subscription extend | ✘ shortens expiry |
| Subscription cancel | ✘ always 409 |
| Home feed | ✔ loads; ✘ stale, suggested workouts always empty, 503 if any dependency down |
| Deep link / browser refresh on protected pages | ✘ lands on Home |

## 5. Performance results (summary)

Full data in [FITNESS_PERFORMANCE_REPORT.md](FITNESS_PERFORMANCE_REPORT.md). All numbers measured locally on one machine with a tiny dataset (12 workouts, 16 meals, 4 meal plans, 3 users); they show relative cost, not production capacity.

- Initial JS: **388.89 kB raw / ≈100.8 kB transferred**; largest lazy chunk (profile) 41.4 kB.
- `/auth/login` (production SSR build, local): TTFB 2 ms, FCP/LCP 80 ms, CLS 0, 10 requests, 515 kB transferred because the SSR server sends no compression.
- Backend warm latency (direct, n=35): every endpoint average ≤ 3.3 ms, p95 ≤ 4.4 ms; via gateway averages 1.6–4.9 ms.
- Cold first calls 100–420 ms; Home feed on cache miss 213–417 ms.
- No caching across navigation: a 5-route tour costs ~16 API calls each time; every call is preceded by a CORS preflight. Free tier (500 req/h) ≈ 150–160 page views per hour.

## 6. API reliability results

| Check | Result | Evidence |
|---|---|---|
| Error rate during latency runs | 0 errors in 632 timed requests (13 endpoints × 35 direct, 6 × 17 via gateway, 3 × 25 concurrent) | `qa-evidence/backend-latency.json` |
| Burst of 25 concurrent requests per endpoint | 0 errors; wall time 23–54 ms | Runtime (API) |
| Progress service stopped | `/progress` → 502 (empty body); `/profile` still 200 (isolation ✔); `/home` → 503 on cache miss (✘) | Runtime (API) |
| Status codes for business errors | Mostly correct (403 ownership, 404, 409); some 500s for client errors (assign-plan twice, invalid duration) | Runtime (API) |
| Idempotency / double submit | Completing the same workout twice correctly rejected (404); no in-flight guards on start session / upgrade buttons | Runtime (API) + Code |
| Multi-step transactions | Onboarding chain and upgrade not transactional | Runtime (API) |
| Eventual consistency | Workout session reaches Progress via RabbitMQ; frontend falls back to a fake `sess_<timestamp>` ID that always 404s | Runtime (API) + Code |

Status distribution of all 861 logged calls: 200 ×802, 201 ×10, 400 ×14, 401 ×9, 403 ×3, 404 ×13, 409 ×4, 500 ×4, 502 ×1, 503 ×1 (most 4xx/5xx were deliberate negative tests).

## 7. Security and reliability observations

| ID | Issue | Severity | Confidence |
|---|---|---|---|
| QA-001 | FCE endpoints trust `userId` from route/body: read, write and recalculate other users' data | Critical | Confirmed |
| QA-015 | Gateway rate limiter reads JWT claims without validating the signature → forged tokens get fresh buckets and Premium limits | High | Confirmed |
| QA-011 | Refresh/logout revoke every session of the user | High | Confirmed |
| QA-018 | CORS reflects any origin with `AllowCredentials` | Medium | Confirmed |
| QA-016 | Forgot-password returns 404 for unknown e-mails (account enumeration) | Medium | Confirmed |
| QA-017 | OTP verification has no attempt limit; combined with QA-015 enables brute force of password reset | Medium | Potential (not attempted) |
| QA-020 | Access token stays valid for up to 60 min after logout | Low | Confirmed |
| QA-019 | Access and refresh tokens stored in `localStorage` (XSS exposure) | Low | Confirmed (code) |
| QA-021 | Anonymous clients behind one NAT/proxy share one 50 req/h bucket | Medium | Potential |
| — | Progress correctly returns 403 for another user's stats/weight history/achievements and 404 for completing another user's session (Subscription/Nutrition user-ID routes not probed) | — | Pass |

## 8. Maintainability assessment

Strengths (Code): `strict: true` TypeScript; 0 uses of `any`; no `console.log`; standalone components with signals; 58 `takeUntilDestroyed` usages; functional interceptors with a shared refresh stream; lazy-loaded feature routes.

Weaknesses:
- **Fabricated data** in services (`workout.service.ts` hard-codes `exercisesCount: 4`, `workoutsCount: 16`, `durationWeeks: 4`, calories = duration × 8.5; `profile.service.ts` target weight = weight × 0.95; `progress.service.ts` falls back to `sess_${Date.now()}`). These hide integration gaps instead of surfacing them.
- **Dead code**: `AuthService.changePassword`, `WorkoutService.fetchWorkoutPlanById`, `WorkoutService.finishSession`, `FceService.calculateMetrics`.
- **Duplicate integration logic**: both `AuthService` and `ProfileService` implement change-password against different endpoints.
- **Backend**: stale inter-service path in `SmartCoachService/.../WorkoutClient.cs:7`; record/constructor argument order mismatch in `AchievementsDto`; `ReasonForChange: null` inserted into a non-nullable column (`AssignFitnessPlanOrchestartor.cs:69`).
- **Documentation accuracy**: the implementation progress/summary documents claim 7 service spec files and 23 passing tests; none exist and none ever existed in git history (QA-022).
- **Environment**: the submodule's working-copy `docker-compose.override.yml` maps the Auth service to host port 5000 (taken by macOS AirPlay) and 5001 (also used by the gateway), and services cannot reach RabbitMQ with the default host settings — the stack does not start as checked out (QA-050).

## 9. Testing coverage gaps

| Layer | What exists | Gap |
|---|---|---|
| Frontend unit | `src/app/app.spec.ts` — 1 test, passes (`npx ng test --watch=false`) | No service, guard, interceptor or component tests. The auth interceptor's refresh logic, the onboarding chain and all mapping code are untested. |
| Frontend E2E | none | No Playwright/Cypress suite. |
| Backend | `Elevate.FitnessApp.Tests` — 22 `[Fact]` tests (Security, Integration, ApiContracts, BusinessLogic, GatewayRateLimiting) | **Not run** (no .NET SDK on this machine). None of them caught QA-001, QA-002, QA-003, QA-004, QA-005, QA-006 or QA-015 — those defects exist in the tested code paths, so either the tests do not cover them or they do not run in CI. |
| Contract | none | No shared schema/OpenAPI check between frontend models and backend DTOs; this is how QA-005 and QA-009 slipped through. |
| Cross-service | none | No test that an upgrade changes `isPremium`, or that a completed workout appears in the weekly dashboard. |

---

## 10. Complete issue register

Severity: **Critical** = security breach or financial/data loss for users; **High** = core feature broken or wrong for all users; **Medium** = wrong data or degraded experience with workaround; **Low** = polish, inefficiency or minor risk.

### QA-001 — Any user can read and modify any other user's fitness data (IDOR)
- **Severity:** Critical · **Category:** Security / Authorization · **Feature:** Onboarding, Profile, Metrics
- **Frontend evidence:** `FceService` and `ProfileService` put the current user's ID in the URL/body; nothing prevents a different ID.
- **Backend evidence:** `FCEService/Controllers` routes `stats/{userId}`, `metrics/{userId}`, `recalculate/{userId}` and body `userId` in `weight-goal-activity`; handlers never compare with the token's `sub`. Runtime (API): with user B's token, GET A's stats → 200, GET A's metrics → 200, POST stats with A's `userId` → 201, PUT recalculate A → 200. A's profile then showed the weight B injected (150 kg).
- **Reproduction:** 1) Register users A and B. 2) Log in as B. 3) `GET /api/v1/fitness/stats/{A-id}`. 4) `POST /api/v1/fitness/weight-goal-activity` with `userId` = A. 5) Log in as A; GET `/profile`.
- **Expected:** 403 for any ID other than the caller's. **Actual:** 200/201; A's data overwritten.
- **User impact:** Any account can read health data (weight, height, age, goal) of others and corrupt their metrics and plans. User IDs are GUIDs, which limits blind guessing, but they are exposed in tokens and API responses.
- **Root cause:** Ownership check missing in FCE (Progress has one and returned 403 in the same test).
- **Recommendation:** Derive `userId` from the token in every FCE endpoint, or enforce `userId == sub` (admin role excepted). Add negative authorization tests.
- **Confidence:** Confirmed.

### QA-002 — "Extend subscription" shortens the subscription and charges again
- **Severity:** Critical · **Category:** Business logic / Billing · **Feature:** Subscription
- **Frontend evidence:** `profile.component.html` "Extend 1 Month" calls `SubscriptionService.upgrade(1)`.
- **Backend evidence:** `UpgradeToPremiumHandler.cs:45` `expiresAt = now.AddMonths(request.DurationMonths)` overwrites the existing expiry. Runtime (API): upgrade 12 months → `expiresAt 2027-12-04`; upgrade 1 month → `expiresAt 2027-01-04`; two billing log rows.
- **Reproduction:** Upgrade 12 months; then click "Extend 1 Month"; GET `/subscription/status`.
- **Expected:** expiry 2028-01-04. **Actual:** 2027-01-04 (11 months lost), user billed twice.
- **User impact:** Paying users lose paid time.
- **Root cause:** Extension computed from `now` instead of `max(now, currentExpiry)`.
- **Recommendation:** Extend from the current expiry; make extension idempotent per payment; add test.
- **Confidence:** Confirmed.

### QA-003 — Subscriptions cannot be cancelled
- **Severity:** High · **Category:** Business logic · **Feature:** Subscription
- **Frontend evidence:** Cancel button shows the toast "RES_ALREADY_CANCELED".
- **Backend evidence:** `UserSubscription.AutoRenew` defaults to `false` (`UserSubscription.cs:13`); upgrade never sets it; `CancelSubscriptionHandler.cs:22-23` returns 409 when `AutoRenew` is false. Runtime (API): cancel → 409 twice; status stays `Active`.
- **Reproduction:** Upgrade; POST `/subscription/cancel`.
- **Expected:** 200, auto-renew off. **Actual:** 409 `RES_ALREADY_CANCELED`.
- **User impact:** Users cannot stop renewal; likely a consumer-law/billing problem.
- **Root cause:** Missing `AutoRenew = true` on upgrade; cancel logic keyed on the wrong flag.
- **Recommendation:** Set `AutoRenew` on upgrade or track cancellation with its own state; map the error to a readable message.
- **Confidence:** Confirmed.

### QA-004 — Upgrading to Premium never makes the user Premium
- **Severity:** High · **Category:** Cross-service sync · **Feature:** Subscription, Home, Rate limiting
- **Frontend evidence:** `auth.service.ts` reads `isPremium` from the JWT; `refreshToken()` keeps the old `current.user`, so even a corrected token would not update the UI. Runtime (browser): Home shows "Free Member" for an active Premium subscriber.
- **Backend evidence:** `SubscriptionUpgradedEvent` is published but no consumer exists in AuthService; DB `IsPremium = 0` after upgrade; new login and refresh tokens carry `isPremium: False`; gateway `X-RateLimit-Limit` stays at the Free value (500).
- **Reproduction:** Upgrade; log out/in; inspect Home badge and `X-RateLimit-Limit`.
- **Expected:** Premium everywhere after payment. **Actual:** Free everywhere except the subscription status endpoint.
- **User impact:** Paid entitlements are never delivered.
- **Root cause:** Missing event consumer; frontend does not re-read user state on refresh.
- **Recommendation:** Add an Auth consumer (or have the token service query Subscription); update `currentUser` from the refresh response.
- **Confidence:** Confirmed.

### QA-005 — Profile weight/goal/activity edits always fail (enum round-trip)
- **Severity:** High · **Category:** Contract · **Feature:** Profile edit, re-onboarding
- **Frontend evidence:** `profile.service.ts updateMetrics` merges the `goal` it received (`"GetFitter"`) and posts it. Runtime (browser): toast "Validation Error — The command field is required."; goal label displayed as "GetFitter".
- **Backend evidence:** Enums carry `[EnumMember(Value = "Get Fitter")]`; responses serialize names, input accepts only EnumMember values. Runtime (API): POST with `"GetFitter"` → 400 ProblemDetails (`$.goal` conversion error + "command field is required"); with `"Get Fitter"` → 201.
- **Reproduction:** Profile → edit weight → Save.
- **Expected:** Saved. **Actual:** 400.
- **User impact:** Users cannot update weight, goal or activity level from the profile.
- **Root cause:** Asymmetric JSON enum converter configuration.
- **Recommendation:** Use one converter for both directions (and accept both forms during migration); add a round-trip contract test.
- **Confidence:** Confirmed.

### QA-006 — Completed workouts never appear in weekly/monthly progress
- **Severity:** High · **Category:** Data integrity · **Feature:** Progress dashboard, Home stats
- **Frontend evidence:** Runtime (browser): Progress shows "Training Time 0.0 hrs", week comparison 0 vs 0; "All" period shows a year-1 date.
- **Backend evidence:** `ProgressService/Features/WorkoutCompletion/WorkoutCompletionHandler.cs` never assigns `CompletedAt`; DB value `0001-01-01`; dashboard filters by date range. `statisticsSummary.updatedAt` also `0001-01-01`.
- **Reproduction:** Start a workout, complete it, open Progress → Weekly.
- **Expected:** Workout counted this week. **Actual:** 0.
- **User impact:** The core motivation loop of the app shows nothing.
- **Root cause:** Missing timestamp assignment.
- **Recommendation:** Set `CompletedAt = UtcNow` (or client-supplied, validated); backfill existing rows.
- **Confidence:** Confirmed.

### QA-007 — Home feed is cached for 1 hour with no invalidation
- **Severity:** Medium · **Category:** Stale data · **Feature:** Home
- **Frontend evidence:** Runtime (browser): greeting "Qa UserA2" while the header showed the updated "UserA3".
- **Backend evidence:** SmartCoach `GetHomeFeedQueryHandler` caches per user for 1 h via `RedisCacheService.cs:41`; no consumer removes the key on profile/weight/workout changes.
- **Reproduction:** Load Home; change name or log weight; reload Home.
- **Expected:** New values. **Actual:** Old values for up to 1 h.
- **User impact:** Dashboard contradicts other screens.
- **Root cause:** Cache without event-driven invalidation.
- **Recommendation:** Invalidate on relevant events or reduce TTL to seconds; cache per-section rather than the whole feed.
- **Confidence:** Confirmed.

### QA-008 — Home suggested workouts always empty; whole feed fails if one dependency fails
- **Severity:** High · **Category:** Integration / Resilience · **Feature:** Home
- **Backend evidence:** `SmartCoachService/Infrastructure/Persistence/Integrations/WorkoutClient.cs:7` calls `/api/v1/WorkOut/GetWorkOuts`, which does not exist (Workout service serves `/api/v1/workouts`) → `suggestedWorkouts: []` in every response. `Task.WhenAll` over downstream clients → Runtime (API): with Progress stopped and cache cleared, `/home` → 503.
- **Reproduction:** GET `/home` (suggestedWorkouts empty). Stop Progress, delete the user's home-feed key, GET `/home`.
- **Expected:** Suggestions shown; partial feed if one source fails. **Actual:** Never any suggestions; whole Home page errors.
- **User impact:** Landing page loses content or fails completely.
- **Recommendation:** Fix the path; degrade per section on downstream failure.
- **Confidence:** Confirmed.

### QA-009 — Plan details break: FCE and Workout services use different plan IDs
- **Severity:** High · **Category:** Contract · **Feature:** Workout plans
- **Frontend evidence:** `workout-plan-details.component.ts` forkJoins FCE plan config + `/workouts/by-plan/{id}`. Runtime (browser): from the workouts tab → "NOT FOUND" toast and title "PLAN PLAN-CORE-CONDITIONING"; from the recommended plan → no workouts.
- **Backend evidence:** Runtime (API): `/workout-plans/get-fitter-hard` → 404; `/workouts/by-plan/get-fitter-hard` → `[]`; `/workout-plans/plan-core-conditioning` → 200.
- **User impact:** The user's assigned plan has no workouts.
- **Root cause:** No shared plan identifier between services.
- **Recommendation:** Add a mapping (FCE plan → Workout plan IDs) owned by one service; frontend should use one source per screen.
- **Confidence:** Confirmed.

### QA-010 — Re-assigning a plan returns 500; onboarding chain is not transactional
- **Severity:** High · **Category:** Reliability · **Feature:** Onboarding, plan change
- **Frontend evidence:** `fce.service.ts calibrateAndAssignPlan` chains 4 calls; a failure after step 1 leaves partial state and the questionnaire cannot be completed again.
- **Backend evidence:** `AssignFitnessPlanOrchestartor.cs:69` inserts `ReasonForChange: null` into a non-null column when a previous plan exists → Runtime (API): second `/fitness/assign-plan` → 500 (twice).
- **Reproduction:** Complete onboarding; run the questionnaire again.
- **Expected:** New plan assigned. **Actual:** 500 after new stats were saved.
- **Recommendation:** Supply a reason or make the column nullable; move the chain to a single backend operation or make each step idempotent.
- **Confidence:** Confirmed.

### QA-011 — Token refresh and logout end every session of the user
- **Severity:** High · **Category:** Auth / Reliability · **Feature:** Session management
- **Frontend evidence:** `auth.interceptor.ts` keeps auth state in memory; no `storage` event listener, so a second tab uses a stale refresh token.
- **Backend evidence:** `RefreshTokenHandler.cs:43-47` revokes all of the user's active refresh tokens; `LogoutCommandHandler.cs:29` likewise. Runtime (API): device 1 refresh → device 2 refresh 401; device 2 logout → device 1 refresh 401.
- **User impact:** Using the app on phone + laptop, or two tabs, logs the user out roughly every hour.
- **Recommendation:** Revoke only the presented token (rotate per device/family); sync tabs via `storage` events or a BroadcastChannel.
- **Confidence:** Confirmed.

### QA-012 — Wrong current password is treated as an expired session
- **Severity:** Medium · **Category:** Error handling · **Feature:** Change password
- **Frontend evidence:** `profile.component.ts:390` → `profile.service.ts:383`; the 401 is caught by `auth.interceptor.ts` which refreshes tokens and retries; `error.interceptor.ts` shows no toast for non-`SKIP_AUTH` 401s.
- **Backend evidence:** Runtime (API): PUT `/profile/change-password` with wrong current password → 401.
- **Expected:** "Current password is incorrect." **Actual:** silent failure, tokens rotated, possible logout.
- **Recommendation:** Return 400/422 for wrong current password, or mark the request `SKIP_AUTH`.
- **Confidence:** Confirmed (API status) / Code (interceptor path).

### QA-013 — Uploaded profile pictures never display
- **Severity:** Medium · **Category:** Integration · **Feature:** Profile picture
- **Frontend evidence:** `<img [src]>` uses the relative URL; Runtime (browser): `naturalWidth = 0`; `:4200/uploads/...` returns the app HTML.
- **Backend evidence:** `FileStorageService` returns `/uploads/profile-pictures/{id}.png`; gateway has no `/uploads` route → 404; direct service port serves it.
- **Recommendation:** Return absolute URLs or add a gateway route and prefix with `apiUrl`'s origin.
- **Confidence:** Confirmed.

### QA-014 — Refreshing or deep-linking any protected page lands on Home
- **Severity:** High · **Category:** SSR / Routing · **Feature:** All authenticated pages
- **Frontend evidence:** `app.routes.server.ts:21-22` prerenders `**`; at build time `authGuard` has no token, so each protected route is prerendered as a 255-byte meta-refresh to `/auth/login`, and `guestGuard` then forwards logged-in users to `/app/home`. Dev server: `/app/profile` → 302 to `/auth/login`; Runtime (browser): ends on `/app/home`. Only `app/workouts/plans/:planId` (RenderMode.Client) works.
- **User impact:** Browser refresh, bookmarks, shared links and notification links all lose the page.
- **Recommendation:** Use `RenderMode.Client` (or Server with cookie-based auth) for authenticated routes; prerender only public pages.
- **Confidence:** Confirmed.

### QA-015 — Gateway rate limiter accepts forged (unsigned) JWTs
- **Severity:** High · **Category:** Security · **Feature:** API gateway
- **Backend evidence:** `TierRateLimitingMiddleware.cs:82` uses `ReadJwtToken` (no signature check) to pick the bucket and tier. Runtime (API): token with `alg: none`, random `sub`, `isPremium: True` → `X-RateLimit-Limit: 2000` and a fresh bucket; a new `sub` per request gives unlimited requests.
- **User impact:** Rate limiting provides no protection against scripted abuse (credential stuffing, OTP brute force, scraping).
- **Recommendation:** Validate the token (or rate-limit after authentication), and key anonymous limits by client IP from a trusted forwarded header.
- **Confidence:** Confirmed.

### QA-016 — Forgot-password reveals which e-mails are registered
- **Severity:** Medium · **Category:** Security · **Feature:** Password reset
- **Backend evidence:** `ForgotPasswordCommandHandler.cs:34` → 404 `USER_NOT_FOUND`; Runtime (API): known e-mail 200, unknown 404.
- **Recommendation:** Always return 200 with a generic message.
- **Confidence:** Confirmed.

### QA-017 — OTP verification has no attempt limit
- **Severity:** Medium · **Category:** Security · **Feature:** Password reset
- **Backend evidence:** `VerifyOtpCommandHandler` checks code and expiry only. With QA-015 the gateway limit can also be bypassed.
- **Recommendation:** Lock the OTP after N failures; per-account throttling.
- **Confidence:** Potential (brute force not attempted).

### QA-018 — CORS allows any origin with credentials
- **Severity:** Medium · **Category:** Security · **Feature:** Gateway
- **Backend evidence:** `ApiGateway/Program.cs:17` `SetIsOriginAllowed(_ => true)` + `AllowCredentials`; preflight from `https://evil.example` echoed with credentials allowed.
- **Impact:** Limited today because auth uses a header, not cookies, but any future cookie auth would be exposed.
- **Recommendation:** Allow-list known frontend origins per environment.
- **Confidence:** Confirmed.

### QA-019 — Tokens stored in localStorage
- **Severity:** Low · **Category:** Security · `auth.service.ts` key `super_fitness_auth` holds access and refresh tokens; any XSS can steal a 30-day refresh token. **Recommendation:** httpOnly cookie for refresh token. **Confidence:** Confirmed (code).

### QA-020 — Access token valid after logout
- **Severity:** Low · **Category:** Security · Runtime (API): access token still accepted after `/auth/logout` until its 60-minute expiry. **Recommendation:** shorter access-token lifetime or a deny-list for logged-out `jti`. **Confidence:** Confirmed.

### QA-021 — Anonymous rate limit shared by all clients behind one address
- **Severity:** Medium · **Category:** Reliability · Runtime (API): all anonymous calls keyed to `::ffff:192.168.65.1` (Docker NAT). Behind a load balancer without forwarded-header handling, all anonymous users would share 50 req/h → login/register outage. **Recommendation:** configure `ForwardedHeaders` with known proxies. **Confidence:** Potential (depends on production topology).

### QA-022 — Claimed automated tests do not exist
- **Severity:** High · **Category:** Test coverage / Process · **Frontend evidence:** only `src/app/app.spec.ts` (1 test). `FITNESS_IMPLEMENTATION_PROGRESS.md`/`SUMMARY.md` claim 7 service spec files with 23 tests; `git log --all` shows they never existed. **Impact:** regressions in auth, onboarding and mapping logic go undetected; project documentation cannot be trusted. **Recommendation:** add service/interceptor tests and E2E smoke tests; correct the documents. **Confidence:** Confirmed.

### QA-024 — Inconsistent error envelopes reach the UI
- **Severity:** Medium · **Category:** Contract · ProblemDetails for model-binding errors, empty 401, empty 502, `ResponseFactory` errors whose message is the code. UI shows "The command field is required." and raw codes such as `RES_ALREADY_CANCELED`. **Recommendation:** global exception/validation filter producing `ApiResponse`; frontend message map for codes. **Confidence:** Confirmed.

### QA-025 — Calorie range shows 1.7976931348623157e+308
- **Severity:** Medium · **Category:** Data display · **Feature:** Nutrition/Profile · Runtime (browser): "2501–1.7976931348623157e+308 kcal". Backend uses `double.MaxValue` as an open upper bound. **Recommendation:** return `null` and render "2501+ kcal". **Confidence:** Confirmed.

### QA-026 — Weight logs do not update FCE; profile weight and BMR disagree
- **Severity:** Medium · **Category:** Cross-service sync · Runtime: profile shows 82.5 kg (FCE) while the latest logged weight is 79.5 kg; BMR/BMI not recalculated. Duplicate same-day entries accepted. **Recommendation:** publish a weight-logged event consumed by FCE. **Confidence:** Confirmed.

### QA-027 — Profile shows invented or mislabeled health values
- **Severity:** Medium · **Category:** Data correctness · "BMI category" displays the metabolic status ("Hard"); "Target: 78 kg" is `weight × 0.95` computed in `profile.service.ts`; "Joined" date is the latest stats timestamp. Runtime (browser) + Code. **Recommendation:** use backend fields or remove. **Confidence:** Confirmed.

### QA-028 — Achievements and notifications are never produced; achievement mapping wrong
- **Severity:** Medium · **Category:** Feature gap · Achievements table empty → no achievement events → notifications list always empty. `AchievementsDto(Id, IconUrl, Name, …)` is constructed as `(Id, Name, IconUrl, …)` (`ViewProgressDashboardHandler.cs:53`); frontend criteria mapping 0..3 vs backend enum 1..3. **Confidence:** Confirmed (empty data); Potential (swap/mapping — code only).

### QA-029 — Invalid subscription duration returns 500
- **Severity:** Medium · **Category:** Validation · Runtime (API): `durationMonths` 0/negative → 500 `SRV_DATABASE_ERROR`. **Recommendation:** FluentValidation rule; 400. **Confidence:** Confirmed.

### QA-030 — Questionnaire allows heights the backend rejects
- **Severity:** Medium · **Category:** Validation · `questionnaire.html:223` min 130; backend min 140 → Runtime (API) 400 for 135 cm; user is stuck at the end of onboarding. Weight slider max 160 kg excludes heavier users. **Confidence:** Confirmed.

### QA-031 — Upload limits differ (10 MB/any image vs 5 MB JPG/PNG)
- **Severity:** Low · **Category:** Validation · `profile.component.ts:134-138` vs Profile service validator. **Confidence:** Confirmed (code).

### QA-032 — Home calorie and weight figures contradict each other
- **Severity:** Medium · **Category:** Data display · Runtime (browser): calorie card 2792.32 vs ring "0 / 2200"; "Weight Lost 0.29999999999999716 kg" on Home vs 1.7 on Progress. **Confidence:** Confirmed.

### QA-033 — Home weekly calendar marks every past day as completed
- **Severity:** Medium · **Category:** Data correctness · `home.component.ts` sets `completed = day < today` regardless of activity. **Confidence:** Confirmed (code).

### QA-034 — Workout list/plan metadata fabricated by the frontend
- **Severity:** Medium · **Category:** Data correctness · `workout.service.ts`: `exercisesCount 4`, `workoutsCount 16`, `durationWeeks 4`, calories = duration × 8.5. **Confidence:** Confirmed (code).

### QA-035 — Workout completion records fabricated reps/weight and fake session IDs
- **Severity:** Medium · **Category:** Data integrity · `workout-details.component.ts` has no reps/weight inputs, sends `repsDefault` and `weightUsed: 0`; calories estimated client-side and persisted; `progress.service.ts` falls back to `sess_${Date.now()}` which always 404s. **Confidence:** Confirmed (code + API 404).

### QA-036 — Progress analytics signals can be overwritten out of order
- **Severity:** Medium · **Category:** Frontend state · `progress.service.ts loadFullProgressAnalytics` writes the same signals from the dashboard and three secondary calls; switching period quickly can show mixed periods. **Confidence:** Potential (code).

### QA-037 — Nutrition "All" tab issues 4 requests instead of 1
- **Severity:** Low · **Category:** Performance · Backend supports omitting `mealType`. **Confidence:** Confirmed.

### QA-038 — Meal type returned as integer in one endpoint, string elsewhere
- **Severity:** Low · **Category:** Contract · `/nutrition/meals/{id}` `type: 0`. **Confidence:** Confirmed.

### QA-039 — Active workout session lost on navigation/refresh; no double-submit guards
- **Severity:** Medium · **Category:** Reliability · Session state is in memory only; Start session and Upgrade buttons have no in-flight guard. **Confidence:** Confirmed (code; refresh also affected by QA-014).

### QA-040 — Settings: unit preference ignored, language shown raw
- **Severity:** Low · **Category:** UX · Imperial setting saved but all values remain metric; language shows "en". **Confidence:** Confirmed (browser).

### QA-041 — Registration returns only some validation errors
- **Severity:** Low · **Category:** Validation · Payload with 5 invalid fields → 400 listing 2. **Confidence:** Confirmed.

### QA-042 — Workout list "load more" heuristic wrong
- **Severity:** Low · **Category:** Pagination · `hasMore = items.length === 12`: shows "Load more" when exactly 12 remain, hides it if page size differs. **Confidence:** Confirmed (code).

### QA-043 — Large page sizes silently capped
- **Severity:** Low · **Category:** Contract · `pageSize=1000` returns 10 items with no indication. **Confidence:** Confirmed.

### QA-044 — Production SSR host allow-list not configured
- **Severity:** Medium · **Category:** Deployment · Production server rejects unknown hosts and falls back to client rendering unless `NG_ALLOWED_HOSTS`/`allowedHosts` is set (Angular will turn this into a 400 in future versions). **Confidence:** Confirmed.

### QA-045 — No API response reuse across navigation; CORS preflight on every call
- **Severity:** Medium · **Category:** Performance · ~16 API calls per 5-route tour, repeated every tour; no `Access-Control-Max-Age`, so each GET is preceded by OPTIONS. Consumes the Free tier's 500 req/h quickly. **Confidence:** Confirmed.

### QA-046 — SSR server sends uncompressed responses
- **Severity:** Low · **Category:** Performance · 515 kB transferred for `/auth/login` (vendor chunk 318 kB raw, 101 kB gzipped). **Confidence:** Confirmed.

### QA-047 — Datetimes without timezone designator
- **Severity:** Low · **Category:** Contract · Values read back from SQL Server lack `Z`; JavaScript parses them as local time. **Confidence:** Potential.

### QA-048 — Dead / duplicate frontend integration code
- **Severity:** Low · **Category:** Maintainability · `AuthService.changePassword`, `fetchWorkoutPlanById`, `finishSession`, `FceService.calculateMetrics`. **Confidence:** Confirmed.

### QA-049 — `markAllAsRead` issues one request per notification
- **Severity:** Low · **Category:** Performance · N PUTs at concurrency 3; notifications `createdAt` shown as "Recently". **Confidence:** Confirmed (code).

### QA-050 — Local backend stack does not start as checked out
- **Severity:** Medium · **Category:** Environment · Working-copy `docker-compose.override.yml` maps Auth to host 5000 (macOS AirPlay) and 5001 (gateway); services default to `localhost`/`host.docker.internal` for RabbitMQ, which is unpublished. Assessment used a separate override (`qa-evidence/qa-ports.override.yml`). **Confidence:** Confirmed.

(There is no QA-023: that number was dropped when the backend-test gap was merged into QA-022 and §9.)

---

## 11. Prioritized recommendations

**Fix before any real users (Critical/High):**
1. QA-001 — enforce ownership in FCE.
2. QA-002 / QA-003 / QA-004 — subscription extend, cancel and premium propagation (one workstream).
3. QA-015 / QA-017 / QA-016 — validate JWT in the rate limiter, OTP attempt limit, generic forgot-password response.
4. QA-005 — symmetric enum serialization + contract test.
5. QA-006 — set `CompletedAt`; backfill.
6. QA-014 — client-render authenticated routes.
7. QA-011 — per-device refresh-token revocation; cross-tab sync.
8. QA-009 / QA-010 / QA-008 — plan ID mapping, assign-plan 500, SmartCoach workout path and partial-failure handling.
9. QA-022 — real tests for auth interceptor, onboarding chain, subscription; E2E smoke suite in CI.

**Next (Medium):** QA-007 cache invalidation, QA-012, QA-013, QA-024 error envelope, QA-025–QA-035 data correctness (remove fabricated values), QA-044, QA-045, QA-050.

**Later (Low):** remaining polish and dead-code removal.

---

## 12. Final assessment summary

1. **Is the frontend fully consistent with the backend?** No. Enum values do not round-trip (QA-005), plan IDs differ between services (QA-009), error envelopes vary (QA-024), and validation limits differ (QA-029–031).
2. **Are all implemented frontend features correctly integrated?** No. Profile metric edits, plan details, subscription cancel/extend, avatar display, home suggestions, deep links and weekly progress are broken; achievements/notifications never receive data.
3. **Are any backend endpoints still incorrectly consumed?** Yes: `/fitness/weight-goal-activity` (wrong enum form), `/workout-plans/{id}` and `/workouts/by-plan/{id}` (wrong ID space), `/subscription/upgrade` used for "extend", `/profile/change-password` 401 handled as expiry, `/uploads/...` resolved against the frontend host, and SmartCoach → Workout uses a non-existent path.
4. **Are there features that display incorrect or stale data?** Yes: Home feed ≤1 h stale, "Free Member" for Premium users, 0 training time, fabricated workout counts/durations/calories/target weight, BMI category, 1.79e+308 kcal, unrounded weight lost, all past days "completed", BMR from a different weight than displayed.
5. **Are there backend APIs causing performance bottlenecks?** Not at the measured scale: warm p95 ≤ 4.4 ms direct; the slowest are cold calls (100–420 ms) and the Home feed on cache miss (213–417 ms). Dataset was tiny, so this does not prove behaviour at production volume.
6. **Are there unnecessary or duplicate API requests?** Yes: no reuse across navigation (~16 calls per route tour), a CORS preflight before every call, Nutrition "All" ×4, `markAllAsRead` N requests, Profile load = 5 calls.
7. **Memory leaks or inefficient Angular patterns?** No leak was proven: DOM stayed at ~402 nodes across 30 navigations; heap grew 4.8→10.6 MB without forced GC (inconclusive). Subscriptions consistently use `takeUntilDestroyed`. Inefficiencies: signal overwrite race in progress analytics, no data caching, SSR prerendering of authenticated routes.
8. **Are important workflows vulnerable to failures?** Yes: onboarding is a non-transactional 4-call chain; plan reassignment 500s; one failing service takes down the whole Home feed; refresh on one device logs out others; active workout sessions live only in memory.
9. **Security or authorization concerns?** Yes: cross-user read/write in FCE (Critical), forgeable rate-limit tier, permissive CORS, account enumeration, unlimited OTP attempts, tokens in localStorage, access tokens valid after logout.
10. **Top 10 issues to fix next:** QA-001, QA-002, QA-004, QA-003, QA-015, QA-005, QA-006, QA-014, QA-011, QA-009 (with QA-010 and QA-022 immediately after).
11. **Top 5 performance improvements:** (1) cache/reuse API data across navigation (e.g. `shareReplay` with invalidation or a query cache) and send `Access-Control-Max-Age` to remove repeated preflights; (2) enable gzip/brotli on the SSR server (≈515 kB → ≈150 kB on first load); (3) single Nutrition "All" query and a batch mark-all-read endpoint; (4) Home feed: per-section caching with event invalidation and parallel partial results, instead of one 1 h blob that fails as a whole; (5) self-host fonts (Google Fonts added 162 ms) and stop prerendering authenticated routes.
12. **Is the application ready for real-world usage?** **No — Not ready for production.** The two Critical defects alone (cross-user data modification, subscription extension losing paid time) are release blockers; in addition, paid Premium is never granted, cancellation is impossible, and core progress tracking shows zero activity. Backend speed and bundle size are good, but they do not offset correctness, authorization and billing failures, and there is almost no automated test coverage to catch regressions.
