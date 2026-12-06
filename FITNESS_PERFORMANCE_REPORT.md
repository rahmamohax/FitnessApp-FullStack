# Fitness App — Performance Report

**Measured:** 2026-12-04 on a single macOS machine (Docker Desktop, local SQL Server/Redis/RabbitMQ), commit `0aaa9a7`.
Issue IDs refer to [FITNESS_QUALITY_ASSESSMENT.md](FITNESS_QUALITY_ASSESSMENT.md).

**Read this first — limits of the measurements**
- Everything ran on one laptop over loopback: no real network latency, no TLS, no CDN. Absolute times are best-case.
- The dataset is tiny (12 workouts, 16 meals, 4 meal plans, 3 users, a handful of logs). Query cost at production volume is **not** known.
- No sustained load test was run (the gateway's per-user hourly limit and the instruction not to stress shared resources); only short bursts of 25 concurrent requests.
- Sections are labelled **Measured** (numbers from tools) or **Code-level** (inferred from source, not measured).

---

## 1. Frontend performance

### 1.1 Bundle analysis — Measured (`ng build`, production configuration)

| Item | Raw | Estimated transfer |
|---|---|---|
| Initial total | **388.89 kB** | **100.83 kB** |
| Largest initial chunk (vendor/framework) | 317,863 B | 100,993 B (gzip, measured with `gzip -c`) |
| Lazy: profile | 41.36 kB | — |
| Lazy: workout-list | 26.67 kB | — |
| Lazy: nutrition | 25.52 kB | — |
| Prerendered routes | 21 | — |
| Budgets (`angular.json`) | warning 500 kB / error 1 MB initial | within budget |

Assessment: good. Feature routes are lazy-loaded and the initial payload is well under budget.

### 1.2 Page load — Measured (production SSR server, `/auth/login`, built-in browser, Performance API)

| Metric | Value |
|---|---|
| TTFB | 2 ms |
| FCP | 80 ms |
| LCP | 80 ms (element: H1) |
| CLS | 0 |
| Load event | 202 ms |
| Requests | 10 |
| Bytes transferred | 515,179 B — **uncompressed** (the SSR server sends no `Content-Encoding`) |
| Static asset caching | `Cache-Control` 1 year on hashed assets ✔ |
| Google Fonts (external) | 162 ms — the slowest single resource |
| JS heap after load | 4.2 MB |

INP was not measured (needs real user interaction sampling); interactions observed manually responded without visible delay.

### 1.3 Authenticated pages — Measured (dev server `:4200`, built-in browser)

- **Login → Home:** 1 login POST + 6 parallel API GETs; all complete ≈150 ms after the click.
- **Every API call is preceded by a CORS preflight** (`OPTIONS`) because the frontend (`:4200`) and gateway (`:5050`) are different origins and the gateway sends no `Access-Control-Max-Age`.
- **Navigation loop** (Home → Workouts → Nutrition → Progress → Profile, repeated 6 times): **91 API calls**, ≈16 per tour; first-visit cost per route: Home 1, Nutrition 4, Profile 5, Progress 4, Workouts 2. Revisiting a route refetches everything — no cross-navigation reuse.
- **Memory:** DOM node count stable at ≈402 across loops; JS heap 4.8 → 10.6 MB without a forced GC — **inconclusive**, not evidence of a leak.
- **Deep links:** refreshing any protected page triggers a redirect chain to `/auth/login` and then `/app/home` (QA-014), an extra round-trip and lost context.

### 1.4 Frontend — Code-level observations

| Observation | Effect |
|---|---|
| No HTTP response caching or request de-duplication across routes (services refetch on each component init) | Extra requests; quick consumption of the hourly rate limit (QA-045) |
| Nutrition "All" tab issues 4 requests (one per meal type) | 4× requests where 1 would do (QA-037) |
| `markAllAsRead` issues one PUT per notification (concurrency 3) | N requests (QA-049) |
| Profile load = profile + FCE stats + metrics (+ settings, subscription) | 5 requests per visit |
| `progress.service.ts` writes the same signals from 4 concurrent requests | Possible flicker / mixed data, not a CPU cost (QA-036) |
| 58 `takeUntilDestroyed` usages; signals; lazy routes | No leak pattern found in code |
| `**` routes prerendered including authenticated ones | Wasted build output and broken deep links (QA-014) |

## 2. Backend API performance

### 2.1 Warm latency — direct to each service — Measured (n = 35 after 5 warm-up calls, sequential)

| Endpoint | avg ms | median | p95 | max | response bytes | errors |
|---|---|---|---|---|---|---|
| GET /profile | 2.4 | 2.3 | 3.4 | 4.3 | 497 | 0 |
| GET /fitness/metrics/{id} | 1.4 | 1.3 | 2.0 | 2.1 | 311 | 0 |
| GET /fitness/plan-configs | 2.6 | 1.8 | 2.8 | 22.7 | 3,912 | 0 |
| GET /progress?Period=Monthly | 3.3 | 3.2 | 4.4 | 5.2 | 569 | 0 |
| GET /progress/stats/{id} | 1.9 | 1.9 | 2.1 | 2.3 | 311 | 0 |
| GET /home (cached) | 1.0 | 1.0 | 1.4 | 1.6 | 895 | 0 |
| GET /workouts | 2.3 | 2.2 | 3.0 | 3.5 | 1,816 | 0 |
| GET /workouts/{id} | 2.0 | 1.9 | 2.7 | 2.8 | 1,782 | 0 |
| GET /exercises | 2.0 | 1.9 | 2.5 | 4.3 | 2,470 | 0 |
| GET /nutrition/recommendations (1 type) | 3.2 | 3.1 | 3.6 | 4.3 | 971 | 0 |
| GET /nutrition/meal-plans | 2.2 | 2.1 | 2.5 | 3.4 | 2,817 | 0 |
| GET /notifications | 2.0 | 1.9 | 2.6 | 2.9 | 148 | 0 |
| GET /subscription/status | 2.0 | 1.9 | 2.7 | 2.8 | 272 | 0 |

### 2.2 Warm latency — through the YARP gateway — Measured (n = 17)

| Endpoint | avg | median | p95 | max | errors |
|---|---|---|---|---|---|
| GET /profile | 2.8 | 2.7 | 3.4 | 4.0 | 0 |
| GET /fitness/metrics/{id} | 2.1 | 2.1 | 2.3 | 2.4 | 0 |
| GET /progress?Period=Monthly | 4.9 | 4.7 | 5.6 | 8.2 | 0 |
| GET /home | 1.6 | 1.5 | 1.7 | 1.8 | 0 |
| GET /workouts | 4.7 | 3.6 | 4.6 | 21.8 | 0 |
| GET /nutrition/recommendations (1 type) | 4.3 | 4.4 | 6.0 | 6.2 | 0 |

Gateway overhead (rate-limit Redis round-trip + proxy): roughly +0.5 to +2.5 ms average.

### 2.3 Concurrency burst — Measured (25 simultaneous requests, direct)

| Endpoint | wall time | avg | p95 | max | errors |
|---|---|---|---|---|---|
| GET /progress | 54 ms | 22.3 | 32.7 | 34.4 | 0 |
| GET /workouts | 23 ms | 14.0 | 17.5 | 19.6 | 0 |
| GET /fitness/plan-configs | 31 ms | 16.0 | 25.9 | 26.8 | 0 |

### 2.4 Cold and cache-miss paths — Measured (single samples)

| Call | Time |
|---|---|
| First call after container start (various endpoints) | 100–420 ms |
| POST /auth/register | 411 ms (password hashing + DB insert + event) |
| GET /home on cache miss | 417 ms and 213 ms (fans out to Profile, FCE, Progress, Nutrition, Workout) |

### 2.5 Network request analysis — Measured

| Pattern | Finding |
|---|---|
| Preflights | One `OPTIONS` per API call (no `Access-Control-Max-Age`) — doubles request count on a cross-origin deployment |
| Payload sizes | Small (148 B – 3.9 kB); no over-fetching found at this dataset size |
| Error bodies | 401 and 502 bodies empty; no wasted bytes but no diagnostic value |
| Rate limit budget | Free tier 500 req/h ÷ ≈3.0 API requests per page view (91 calls over 30 page views in the navigation loop) ≈ **150–160 page views per hour** before 429. Anonymous tier 50/h shared per client address (QA-021) |
| Static assets | 1-year caching on hashed files ✔; no compression ✘ |

## 3. Performance bottlenecks

None of the measured backend endpoints is a bottleneck at this data size. The real costs found are request volume and cold paths:

1. **Request volume from the frontend** — no reuse across navigation, preflight per call, 4-way Nutrition fan-out, 5-call Profile load. This also interacts with the hourly rate limit (a functional limit, not just speed).
2. **Home feed on cache miss** — 213–417 ms because SmartCoach calls five services; and a single failing dependency turns the whole feed into a 503 (QA-008).
3. **Uncompressed SSR responses** — 515 kB on first load where ≈150 kB is achievable.
4. **Cold starts** — 100–420 ms first calls after container start (EF Core model build, JIT); relevant for scale-to-zero hosting.
5. **Unknown at scale** — `ViewProgressDashboard` and nutrition recommendation queries were the slowest (3.2–3.3 ms) on tiny tables; they should be profiled with realistic data before launch (Potential).

## 4. Optimization opportunities (prioritized)

| # | Change | Expected effect | Basis |
|---|---|---|---|
| 1 | Cache API data in the frontend across navigation (`shareReplay` with explicit invalidation, or a query cache) and set `Access-Control-Max-Age` on the gateway (or serve frontend and API from one origin) | ~50% fewer requests from preflights alone; repeat visits near-zero network | Measured request counts |
| 2 | Enable gzip/brotli compression in the SSR server / reverse proxy | First-load transfer ≈515 kB → ≈150 kB | Measured vendor chunk 318 kB raw → 101 kB gzip |
| 3 | Single Nutrition query for "All"; bulk mark-all-read endpoint; trim the Profile load to the calls actually rendered | Fewer requests per page | Code + measured counts |
| 4 | Home feed: cache per section with event-driven invalidation and return partial results on dependency failure | Lower miss cost, fresher data, no whole-page 503 | Measured 213–417 ms miss, 503 |
| 5 | Self-host fonts and stop prerendering authenticated routes | −162 ms external font request; no redirect chain on refresh | Measured |
| 6 | Load-test with realistic data volume (and a raised rate limit in the test environment) before launch | Unknown risks become known | Gap |
