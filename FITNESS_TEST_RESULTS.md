# Fitness App — Test Results

**Executed:** 2026-12-04 · **Commit:** `0aaa9a7` (main) with uncommitted local environment changes
Issue IDs (QA-xxx) refer to the register in [FITNESS_QUALITY_ASSESSMENT.md](FITNESS_QUALITY_ASSESSMENT.md).

---

## 1. Test environment

| Component | Details |
|---|---|
| Host | macOS (Darwin 27.2), Docker Desktop |
| Backend | `Elevate.FitnessApp` microservices in Docker (Auth, FCE, Workout, Progress, Profile, Nutrition, Notification, Subscription, SmartCoach), YARP gateway on `:5050`, SQL Server, Redis, RabbitMQ |
| Compose | `docker-compose.yml` + `docker-compose.override.yml` + `docker-compose.mac.yml` + a QA-only override (`qa-evidence/qa-ports.override.yml`) |
| Why a QA override | During the session the running stack was removed (not by this assessment) and the checked-out override could not start it: Auth mapped to host port 5000 (macOS AirPlay) and 5001 (also the gateway), and services could not reach RabbitMQ. The QA override only remaps ports and sets `RabbitMQ__Host=rabbitmq`; **no repository file was changed**. After restart, logs showed 0 broker connection failures. |
| Direct service ports (QA override) | FCE 5002, Notification 5004, Nutrition 5006, Profile 5008, Progress 5010, SmartCoach 5012, Subscription 5014, Workout 5016, Auth 5018 |
| Frontend (dev) | Angular dev server with SSR on `:4200` (already running; not restarted) |
| Frontend (prod) | `ng build` output served temporarily with the Angular SSR node server (`NG_ALLOWED_HOSTS=localhost`); stopped afterwards |
| Browser | Claude desktop built-in browser (Chromium) |
| API harness | Python standard-library script (`qa-evidence/scripts/api.py`) logging every call to `qa-evidence/api-calls.jsonl` with tokens and test e-mails redacted |
| Not available | .NET SDK (backend tests not runnable); e-mail inbox (OTP flows) |

## 2. Test accounts and data

- Two throwaway accounts (**User A**, **User B**) were registered during the session with `@example.com` addresses. Credentials are not reproduced in any report.
- One pre-existing user was present in the local DB; it was **not** used or modified.
- Seed data: 12 workouts, 16 meals, 4 meal plans; achievements table empty; no notifications.
- Data created by the tests (local DB only): 2 users, FCE stats/metrics/plan assignments (including a deliberate cross-user overwrite of User A by User B), 1 workout session + completion, 4 weight entries, subscription rows and 2+ billing log rows, 1 uploaded profile picture, settings changes. Nothing was run against production.

## 3. Summary

| Result | Count |
|---|---|
| Pass | 48 |
| Fail | 41 |
| Blocked / not executed | 5 |
| **Total** | **94** |

API call log: 861 calls — 200 ×802, 201 ×10, 400 ×14, 401 ×9, 403 ×3, 404 ×13, 409 ×4, 500 ×4, 502 ×1, 503 ×1. The non-2xx responses are almost all deliberate negative tests (see `tag` in the log).

Evidence type: **API** = HTTP call (tag in `api-calls.jsonl`), **UI** = observed in the browser, **Code** = source reading, **Build** = CLI output.

## 4. Results

### 4.1 Authentication

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-01 | Register valid user | API `auth.register` 201 | Pass | |
| T-02 | Register duplicate e-mail → 409 | API `auth.register.dup` 409 | Pass | |
| T-03 | Register with 5 invalid fields → all 5 errors | API 400 lists 2 errors | Fail | QA-041 |
| T-04 | Login valid | API 200 | Pass | |
| T-05 | Login wrong password → 401 | API `auth.login.invalid` 401 (empty body) | Pass | QA-024 |
| T-06 | Refresh token returns new pair | API 200 | Pass | |
| T-07 | Reusing a rotated refresh token → 401 | API `auth.refresh.reuse` 401 | Pass | |
| T-08 | Device 2 stays logged in after device 1 refreshes | API `auth.refresh.otherdevice` 401 | Fail | QA-011 |
| T-09 | Logout on device 2 keeps device 1 session | API `auth.refresh.after-logout` 401 | Fail | QA-011 |
| T-10 | Access token rejected after logout | API: still accepted until expiry | Fail | QA-020 |
| T-11 | Forgot password, known e-mail | API 200 | Pass | |
| T-12 | Forgot password, unknown e-mail returns same response | API `auth.forgot.unknown` 404 `USER_NOT_FOUND` | Fail | QA-016 |
| T-13 | Verify OTP with wrong code → 400 | API 400 | Pass | |
| T-14 | Verify OTP / reset password success path | needs e-mailed OTP | Blocked | |
| T-15 | Change password, wrong current password → clear error | API `profile.chpw.wrongcurrent` 401; Code: interceptor refreshes, no toast | Fail | QA-012 |
| T-16 | Change password success | not executed (would change the test account mid-run) | Blocked | |
| T-17 | Protected endpoint without / with invalid token → 401 | API `unauth.profile`, `badtoken.profile`, `sec.anon` 401 | Pass | |
| T-18 | Forged unsigned JWT rejected by the service | API `sec.forged-jwt` 401 | Pass | |

### 4.2 Authorization (two users)

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-19 | B reads A's FCE stats → 403 | API 200 | Fail | QA-001 |
| T-20 | B reads A's FCE metrics → 403 | API 200 | Fail | QA-001 |
| T-21 | B submits stats with A's `userId` → 403 | API 201; A's profile then shows 150 kg | Fail | QA-001 |
| T-22 | B recalculates A's metrics → 403 | API 200 | Fail | QA-001 |
| T-23 | B reads A's progress stats → 403 | API `idor.progress.stats` 403 | Pass | |
| T-24 | B reads A's weight history → 403 | API `idor.progress.wh` 403 | Pass | |
| T-25 | B reads A's achievements → 403 | API `idor.progress.ach` 403 | Pass | |
| T-26 | B completes A's workout session → rejected | API `idor.progress.complete` 404 | Pass | |

### 4.3 Onboarding (FCE)

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-27 | Submit stats (first time) | API 201 | Pass | |
| T-28 | Height 135 cm (allowed by UI slider) accepted | API 400 (backend min 140) | Fail | QA-030 |
| T-29 | Calculate metrics | API 200 | Pass | |
| T-30 | Assign plan (first time) | API 200 | Pass | |
| T-31 | Assign plan again (re-run questionnaire) | API `fce.assign` 500 | Fail | QA-010 |
| T-32 | Complete profile | API 200 | Pass | |
| T-33 | Send back goal value received from API (`GetFitter`) | API 400 ProblemDetails | Fail | QA-005 |
| T-34 | Plan config / plan by ID / unknown plan → 404 | API 200 / 200 / 404 | Pass | |

### 4.4 Profile and settings

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-35 | Load profile | API 200, UI | Pass | |
| T-36 | Update name | API 200 | Pass | |
| T-37 | Update e-mail to an existing one → 409 | API `profile.put.dupemail` 409 | Pass | |
| T-38 | Updated name shown on Home | UI: Home greeting still old name | Fail | QA-007 |
| T-39 | Edit weight/goal/activity from Profile | UI toast "Validation Error — The command field is required." | Fail | QA-005 |
| T-40 | Upload profile picture | API 200 | Pass | |
| T-41 | Uploaded picture displayed | API `profile.picture.fetch` 404 via gateway; UI `naturalWidth 0` | Fail | QA-013 |
| T-42 | BMI category / target weight correct | UI shows metabolic status "(Hard)" and computed "Target: 78 kg" | Fail | QA-027 |
| T-43 | Profile weight matches latest weight log | UI 82.5 kg vs logged 79.5 kg | Fail | QA-026 |
| T-44 | Get / update settings; invalid value → 400 | API 200 / 200 / 400 | Pass | |
| T-45 | Unit preference applied to displayed values | UI still metric | Fail | QA-040 |

### 4.5 Workouts

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-46 | List workouts | API 200, UI | Pass | |
| T-47 | Workout detail; unknown ID → 404 | API 200 / `wo.get.404` 404 | Pass | |
| T-48 | Exercises list / detail / unknown → 404 | API 200 / 200 / 404 | Pass | |
| T-49 | Start session | API 200 | Pass | |
| T-50 | Complete workout | API 201 | Pass | |
| T-51 | Complete same session twice → rejected | API `progress.complete.dup` 404 | Pass | |
| T-52 | Completion with frontend fallback session ID | API `progress.complete.fakesid` 404 | Fail | QA-035 |
| T-53 | Completion records real reps/weight | Code: `weightUsed: 0`, default reps | Fail | QA-035 |
| T-54 | Plan details opened from Workouts tab | UI "NOT FOUND" toast, title "PLAN PLAN-CORE-CONDITIONING" | Fail | QA-009 |
| T-55 | Plan details for assigned FCE plan show workouts | API `/workouts/by-plan/get-fitter-hard` → `[]`; `/workout-plans/get-fitter-hard` 404 | Fail | QA-009 |
| T-56 | `pageSize=1000` honoured or limit signalled | API returns 10, no indication | Fail | QA-043 |
| T-57 | Workout card metadata from backend | Code: hard-coded counts/duration/calories | Fail | QA-034 |

### 4.6 Progress

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-58 | Dashboard loads for Weekly/Monthly/All | API 200 | Pass | |
| T-59 | Completed workout counted in Weekly/Monthly | API totals 0; DB `CompletedAt 0001-01-01`; UI "Training Time 0.0 hrs" | Fail | QA-006 |
| T-60 | Log weight | API 201 | Pass | |
| T-61 | Invalid weight → 400 | API 400 | Pass | |
| T-62 | Logged weight propagates to FCE/BMR | API: FCE unchanged | Fail | QA-026 |
| T-63 | Achievements available | API 200 `[]`; table empty | Fail | QA-028 |

### 4.7 Nutrition and notifications

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-64 | Recommendations per meal type | API 200, UI | Pass | |
| T-65 | Invalid meal type → 400 | API `nut.rec.bad` 400 | Pass | |
| T-66 | Meal plans / by calories / negative calories → 400 | API 200 / 200 / 400 | Pass | |
| T-67 | Meal details / unknown → 404 | API 200 / 404 | Pass | |
| T-68 | Calorie range displayed sensibly | UI "2501–1.7976931348623157e+308 kcal" | Fail | QA-025 |
| T-69 | Meal type format consistent | API `type: 0` vs `"Breakfast"` | Fail | QA-038 |
| T-70 | List notifications | API 200 | Pass | |
| T-71 | Mark read with unknown / malformed ID → 404 / 400 | API 404, 400, 404 | Pass | |
| T-72 | Notification created by a user action and marked read | no producer fires (no achievements) | Blocked | QA-028 |

### 4.8 Subscription

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-73 | Status | API 200 | Pass | |
| T-74 | Cancel as Free user → error | API `sub.cancel.free` 404 | Pass | |
| T-75 | Upgrade creates subscription | API 200 | Pass | |
| T-76 | Upgrade makes user Premium (DB, token, UI) | DB `IsPremium=0`; token `False`; UI "Free Member" | Fail | QA-004 |
| T-77 | Extend 1 month adds to current expiry | API 2027-12-04 → 2027-01-04 | Fail | QA-002 |
| T-78 | Cancel active subscription | API `sub.cancel` 409 `RES_ALREADY_CANCELED` | Fail | QA-003 |
| T-79 | Upgrade with 0 / negative months → 400 | API `sub.upgrade.zero/neg` 500 | Fail | QA-029 |

### 4.9 Home, SSR and frontend build

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-80 | Home loads | API 200, UI | Pass | |
| T-81 | Home suggested workouts present | API `suggestedWorkouts: []` always | Fail | QA-008 |
| T-82 | Home figures consistent (calories, weight lost, weekly days) | UI 2792.32 vs "0 / 2200"; 0.29999999999999716 kg | Fail | QA-032/033 |
| T-83 | Home survives one dependency down (cache miss) | API `resilience.home.miss` 503 | Fail | QA-008 |
| T-84 | Gateway isolates a stopped service | API `/progress` 502, `/profile` 200 | Pass | |
| T-85 | Deep link / refresh on `/app/profile` | Dev: 302 → login → Home (UI); prod: prerendered meta-refresh | Fail | QA-014 |
| T-86 | Production build within budgets | Build: initial 388.89 kB < 500 kB warning | Pass | |
| T-87 | Production SSR serves on configured host | rejected until `NG_ALLOWED_HOSTS` set | Fail | QA-044 |
| T-88 | Frontend unit tests | `npx ng test --watch=false`: 1/1 passed | Pass (coverage gap QA-022) | |
| T-89 | Backend tests (22 `[Fact]`) | .NET SDK not installed | Blocked | |

### 4.10 Security and load

| ID | Test | Evidence | Result | Issue |
|---|---|---|---|---|
| T-90 | Gateway rate limiter ignores forged token claims | API: forged `alg:none` token → `X-RateLimit-Limit: 2000`, fresh bucket | Fail | QA-015 |
| T-91 | CORS rejects unknown origin | API preflight from `https://evil.example` allowed with credentials | Fail | QA-018 |
| T-92 | Burst 25 concurrent requests per endpoint, no errors | API 0 errors, wall 23–54 ms | Pass | |
| T-93 | Warm p95 latency < 200 ms on all tested endpoints | `backend-latency.json` max p95 4.4 ms direct | Pass | |
| T-94 | OTP brute force resistance | not attempted (would require many requests; code shows no attempt limit) | Blocked | QA-017 |

> Counts in §3 are recomputed from these tables.

## 5. Reproduction steps for key failures

**QA-001 (T-19…T-22):** register A and B → log in as B → `GET /api/v1/fitness/stats/{A-id}` and `/fitness/metrics/{A-id}` (200) → `POST /api/v1/fitness/weight-goal-activity` with `userId: A-id`, weight 150 (201) → `PUT /api/v1/fitness/recalculate/{A-id}` (200) → log in as A, `GET /profile` shows 150 kg.

**QA-002 (T-77):** as a Free user `POST /subscription/upgrade {durationMonths: 12}` → status `expiresAt` = today + 12 months → `POST /subscription/upgrade {durationMonths: 1}` (what "Extend 1 Month" sends) → `expiresAt` = today + 1 month.

**QA-003 (T-78):** after upgrade, `POST /subscription/cancel` → 409 `RES_ALREADY_CANCELED`; status still `Active`.

**QA-004 (T-76):** after upgrade, log out and back in → decode token: `isPremium` False; Home badge "Free Member"; response header `X-RateLimit-Limit: 500`.

**QA-005 (T-33, T-39):** `GET /profile` (goal `GetFitter`) → Profile → edit weight → Save → 400 "The command field is required.". Same request with `"Get Fitter"` succeeds.

**QA-006 (T-59):** start a workout → complete it (201) → `GET /progress?period=Weekly` → totals 0; `GET /progress?period=All` shows date `0001-01-01`.

**QA-011 (T-08, T-09):** log in twice (two devices) → refresh on device 1 → refresh on device 2 → 401.

**QA-014 (T-85):** log in at `:4200` → type `http://localhost:4200/app/profile` in the address bar → ends on `/app/home`.

**QA-015 (T-90):** send any request with `Authorization: Bearer <unsigned token, header {"alg":"none"}, payload {"sub":<random guid>,"isPremium":"True"}>` → response headers show `X-RateLimit-Limit: 2000`; a new `sub` each time resets the counter.

**QA-008 (T-83):** stop the Progress container → delete the user's home-feed key in Redis → `GET /home` → 503.

## 6. Evidence files

| File | Contents |
|---|---|
| `qa-evidence/api-calls.jsonl` | Every API call: tag, method, path, status, latency, size, rate-limit remaining, first 1,500 chars of body (tokens → `<redacted>`/`<jwt>`, test e-mails → `<test-user>@example.com`) |
| `qa-evidence/backend-latency.json` | Latency samples and aggregates per endpoint (direct and gateway) |
| `qa-evidence/scripts/` | Harness `api.py` and test scripts `t01`–`t08` (they read credentials from a local `state.json` that is **not** included) |
| `qa-evidence/qa-ports.override.yml` | Compose override used to run the stack for this assessment |

Browser observations (toasts, rendered values, image `naturalWidth`, redirects) were taken in the built-in browser and are described in the tables above; screenshots were not saved to disk.
