# Test Inventory — FR-025 baseline (Phase 1, T001–T004)

Recorded 2026-12-10 on branch `002-maintenance-only` at `e75e000` (code tree equivalent to
main @ `9ce3067`; commits since are spec docs only), before any deletion.

Extraction method (research R9 amendment): expanded names via `vitest list` in `server/`
plus declaration grep `^\s*(it|test)(\.each|\.skip|\.only)?\s*\(` over all 20 suites.
Declaration counts differ from expanded counts where `it.each` is used
(day3, day4 ×2, i18n-phase8, workOrder.sm).

**Totals: 20 suites, 190 declarations, 205 expanded tests.**

## Per-suite counts

| Suite | Declarations | Expanded |
| --- | ---: | ---: |
| `server/tests/integration/ai-cache-migration.test.ts` | 1 | 1 |
| `server/tests/integration/day1.test.ts` | 13 | 13 |
| `server/tests/integration/day2.test.ts` | 35 | 35 |
| `server/tests/integration/day3.test.ts` | 17 | 18 |
| `server/tests/integration/day4.test.ts` | 7 | 10 |
| `server/tests/integration/day5.test.ts` | 4 | 4 |
| `server/tests/integration/day6.test.ts` | 17 | 17 |
| `server/tests/integration/demo-off.test.ts` | 2 | 2 |
| `server/tests/integration/public-items.test.ts` | 10 | 10 |
| `server/tests/unit/dateLocale.test.ts` | 7 | 7 |
| `server/tests/unit/i18n-phase5.test.ts` | 12 | 12 |
| `server/tests/unit/i18n-phase7.test.ts` | 11 | 11 |
| `server/tests/unit/i18n-phase8.test.ts` | 4 | 8 |
| `server/tests/unit/item-claim.sm.test.ts` | 10 | 10 |
| `server/tests/unit/matching.test.ts` | 9 | 9 |
| `server/tests/unit/notification-localization.test.ts` | 9 | 9 |
| `server/tests/unit/projection.test.ts` | 3 | 3 |
| `server/tests/unit/recurrence.test.ts` | 10 | 10 |
| `server/tests/unit/request.sm.test.ts` | 5 | 5 |
| `server/tests/unit/workOrder.sm.test.ts` | 4 | 11 |

## Baseline results (T002)

- Server typecheck (`npm run typecheck -w server`, src + tests): **pass, 0 errors**.
- Client typecheck (`npm run typecheck -w client`): **pass, 0 errors**.
- Full server suite (`npm test -w server`, sequential, fileParallelism off):
  **204 passed, 1 failed, 205 total; 19/20 files passed** (duration ~203 s).
- The single failure is **pre-existing** at the pre-removal tree:
  `tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language >
  maintenanceInsights.service system instruction and cache scoping >
  queries and saves cache scoped by period AND lang` — the test expects
  `AiInsightCache.findOne({ period, lang, promptVersion })` but the service also passes
  `scope: 'MAINTENANCE'` (cache scoping added without updating this expectation).
  Not caused by spec 002; recorded here per T004. Phase 2 (T007/T011) touches this
  surface and updates the expectation to the scoped query.
- Environment note: integration suites use mongodb-memory-server; on this machine
  `/tmp` is a 512 MB tmpfs and mongod refuses to start below 500 MB free
  (`available disk space ... less than required minimum of 524288000`). Baseline was
  run with `TMPDIR` pointed at the home filesystem; with default `/tmp`, 8 integration
  files fail to start and their 107 tests are skipped. Also `npm ci` omitted the
  optional `@rollup/rollup-linux-x64-gnu` binary (npm optional-deps bug); installed
  `--no-save` at the lockfile rollup version, no lockfile change.

## Former-URL test list (T003, SC-002)

### API routes (from contracts/api.md removed-endpoints table, verified against
`server/src/modules/lost-found/{items,claims,matches}/*.routes.ts` + `server/src/routes.ts`)

Contracts amendment says "11 API routes"; enumerating method+path pairs from the table
and the routers gives **12**. All 12 are recorded so SC-002 coverage is a superset;
the contracts count appears to be a miscount (no route is omitted to match it).
Parameterized variants use a sample id; unknown sub-paths under `/lost-found/*` also 404.

- `POST /api/v1/lost-found/items`
- `GET /api/v1/lost-found/items`
- `GET /api/v1/lost-found/items/:id`
- `PATCH /api/v1/lost-found/items/:id`
- `POST /api/v1/lost-found/items/:id/recalculate`
- `GET /api/v1/lost-found/matches`
- `PATCH /api/v1/lost-found/matches/:id`
- `POST /api/v1/lost-found/claims`
- `GET /api/v1/lost-found/claims`
- `GET /api/v1/lost-found/claims/:id`
- `PATCH /api/v1/lost-found/claims/:id/review`
- `POST /api/v1/lost-found/claims/:id/handover`

### Client routes (11, from `client/src/routes/router.tsx` at baseline)

Signed-in former URLs → standard NotFound; signed-out → login redirect (FR-002 amended).

- `/lost-found`
- `/lost-found/report`
- `/lost-found/my-reports`
- `/lost-found/items`
- `/lost-found/items/:id`
- `/lost-found/archived`
- `/lost-found/claims`
- `/lost-found/claims/new`
- `/lost-found/claims/:id`
- `/lost-found/matches`
- `/lost-found/handovers`

## Old → new rename map (FR-025 amended)

Initially empty. Every later test rename is recorded here; every other
non-Lost-&-Found test must survive by name.

| Phase | Suite | Old name | New name | Reason |
| --- | --- | --- | --- | --- |
| 2 | `server/tests/integration/day2.test.ts` | returns categories, priorities, statuses and matching thresholds to any user | returns maintenance categories, priorities and statuses to any user | `/meta` Lost & Found fields + matching removed (T005) |
| 3 | `server/tests/integration/day1.test.ts` | creates the 13 collections with all required unique indexes | creates the 10 collections with all required unique indexes | Seed creates 10 maintenance collections (T013/T014) |
| 3 | `server/tests/integration/day6.test.ts` | seeds the full cross-module demo dataset | seeds the full maintenance demo dataset | Demo dataset is maintenance-only (T013/T014) |

## Expanded test names (`vitest list`, 205)

### `server/tests/integration/ai-cache-migration.test.ts` (1 expanded)

- tests/integration/ai-cache-migration.test.ts > AI insight cache index migration > replaces the legacy period-only unique index and keeps both languages
### `server/tests/integration/day1.test.ts` (13 expanded)

- tests/integration/day1.test.ts > Day 1 seed data and indexes > creates the 13 collections with all required unique indexes
- tests/integration/day1.test.ts > Day 1 seed data and indexes > creates one demo account per role, five technicians and four buildings
- tests/integration/day1.test.ts > Day 1 seed data and indexes > generates sequential human-readable numbers
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > signs in every seeded role and never returns a password hash
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > returns the current user for a valid bearer token
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > rejects a missing or invalid token with 401
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > supports one-click demo login for every role
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > returns 400 when login input is invalid
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > refuses a deactivated user at login and with an existing session
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > gives a Student 403 on an Admin-only route while an Admin is allowed
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > changes a password and requires the new password next time
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > refuses an incorrect current password with 400
- tests/integration/day1.test.ts > Day 1 authentication and RBAC > refuses to seed when NODE_ENV=production
### `server/tests/integration/day2.test.ts` (35 expanded)

- tests/integration/day2.test.ts > Day 2 locations > lists active locations for any signed-in user
- tests/integration/day2.test.ts > Day 2 locations > refuses location management to a student
- tests/integration/day2.test.ts > Day 2 locations > creates a location as Admin and refuses a duplicate combination
- tests/integration/day2.test.ts > Day 2 locations > edits a location and deactivates it instead of removing the record
- tests/integration/day2.test.ts > Day 2 locations > hides inactive locations from non-admins and includes them for Admin when requested
- tests/integration/day2.test.ts > Day 2 locations > records location changes in the immutable activity log
- tests/integration/day2.test.ts > Day 2 users > lets Admin list users without password hashes and refuses a student
- tests/integration/day2.test.ts > Day 2 users > creates and edits a technician account as Admin
- tests/integration/day2.test.ts > Day 2 users > creates a second student for ownership checks
- tests/integration/day2.test.ts > Day 2 users > refuses a duplicate email address
- tests/integration/day2.test.ts > Day 2 users > deactivates and reactivates an account through the status endpoint
- tests/integration/day2.test.ts > Day 2 users > logs every user change
- tests/integration/day2.test.ts > Day 2 reference data > returns categories, priorities, statuses and matching thresholds to any user
- tests/integration/day2.test.ts > Day 2 reference data > requires authentication for reference data
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > issues a session for the second student
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > rejects an unsupported upload type before creating a request
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > rejects an image larger than 5 MB
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > submits a request with an image, notifies managers and logs the action
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > serves local uploads with a cross-origin resource policy for the SPA
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > refuses a request against an inactive location
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > creates a second request and orders HIGH/CRITICAL first by default
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > supports search and filters on the request list
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > enforces request detail ownership and role access
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > refuses review actions from the wrong roles and a rejection without notes
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > moves a request under review and notifies the requester
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > rejects a request with notes and keeps it terminal
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > approves a request inside a transaction and creates exactly one work order
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > approves a SUBMITTED request directly and creates its work order
- tests/integration/day2.test.ts > Day 2 maintenance requests and review workflow > links the approved work order in request detail
- tests/integration/day2.test.ts > Day 2 notifications > lists only the signed-in user notifications with an unread count
- tests/integration/day2.test.ts > Day 2 notifications > marks one notification as read for its owner only
- tests/integration/day2.test.ts > Day 2 notifications > marks all notifications as read and updates the unread count
- tests/integration/day2.test.ts > Day 2 notifications > returns 400 for an invalid notification id
- tests/integration/day2.test.ts > Day 2 notifications > stores notifications with links the client can follow
- tests/integration/day2.test.ts > Day 2 persistence checks > keeps request statuses consistent after the review workflow
### `server/tests/integration/day3.test.ts` (18 expanded)

- tests/integration/day3.test.ts > Day 3 — Technicians slice (US5) > places technicians who match the category before the others when MAINTENANCE_MANAGER lists them
- tests/integration/day3.test.ts > Day 3 — Technicians slice (US5) > places technicians who match the category before the others when SUPER_ADMIN lists them
- tests/integration/day3.test.ts > Day 3 — Technicians slice (US5) > returns live workload, rating, and resolution hours for a technician
- tests/integration/day3.test.ts > Day 3 — Technicians slice (US5) > stores a new account as a technician when the client sends another role
- tests/integration/day3.test.ts > Day 3 — Technicians slice (US5) > refuses access to technicians endpoint for Student role
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > refuses a technician start while the work order is still unassigned
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > notifies the assigned technician when a manager assigns the work order
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > refuses start by a technician who is not assigned to the work order
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > moves the request to in progress when the assigned technician starts
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > keeps a note added by the assigned technician
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > completes the work order and moves the request to completed
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > closes the request when the requester confirms the resolution
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > accepts one feedback rating from the requester and refuses a second
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > returns the requester feedback when filtered by that request
- tests/integration/day3.test.ts > Day 3 — Maintenance full lifecycle (US2) > refuses feedback from someone who did not submit the request
- tests/integration/day3.test.ts > Day 3 — Reopen and cancel workflows (US2) > reopens a completed request and returns the work order to assigned with the old resolution as a system note
- tests/integration/day3.test.ts > Day 3 — Reopen and cancel workflows (US2) > lets a manager close a request after it was reopened
- tests/integration/day3.test.ts > Day 3 — Reopen and cancel workflows (US2) > cancels a work order, returns the request to review, and creates a new work order on re-approval
### `server/tests/integration/day4.test.ts` (10 expanded)

- tests/integration/day4.test.ts > Day 4 — AI work order summary (US6) > returns the configured fallback when Gemini is not configured and changes nothing
- tests/integration/day4.test.ts > Day 4 — AI work order summary (US6) > returns a saved summary without calling the AI service again
- tests/integration/day4.test.ts > Day 4 — AI work order summary (US6) > rejects an invalid work order id
- tests/integration/day4.test.ts > Day 4 — AI work order summary (US6) > AI summary authorization > refuses an unassigned technician
- tests/integration/day4.test.ts > Day 4 — AI work order summary (US6) > AI summary authorization > refuses a student
- tests/integration/day4.test.ts > Day 4 — Maintenance calendar (US10) > returns positioned work orders with an overdue flag and role scoping
- tests/integration/day4.test.ts > Day 4 — Maintenance calendar (US10) > filters calendar rows by status
- tests/integration/day4.test.ts > Day 4 — Maintenance calendar (US10) > handles an admin
- tests/integration/day4.test.ts > Day 4 — Maintenance calendar (US10) > handles a student
- tests/integration/day4.test.ts > Day 4 — Maintenance calendar (US10) > handles a manager with an inverted range
### `server/tests/integration/day5.test.ts` (4 expanded)

- tests/integration/day5.test.ts > Day 5 — Lost & Found matching, claims and handover (US3) > runs lost → match → confirm → claim → verify → approve → handover
- tests/integration/day5.test.ts > Day 5 — Lost & Found matching, claims and handover (US3) > returns the found item to OPEN when its only claim is rejected
- tests/integration/day5.test.ts > Day 5 — Lost & Found matching, claims and handover (US3) > enforces claim eligibility, linkage and role rules
- tests/integration/day5.test.ts > Day 5 — Lost & Found matching, claims and handover (US3) > never resurrects a dismissed match when recalculation runs
### `server/tests/integration/day6.test.ts` (17 expanded)

- tests/integration/day6.test.ts > Day 6 — demo seed (T067) > seeds the full cross-module demo dataset
- tests/integration/day6.test.ts > Day 6 — demo seed (T067) > seeds demo numbers separately and leaves counters zeroed
- tests/integration/day6.test.ts > Day 6 — dashboard (T060) > returns a manager payload with the section 5.8 metrics
- tests/integration/day6.test.ts > Day 6 — dashboard (T060) > returns role-specific payloads for every role
- tests/integration/day6.test.ts > Day 6 — dashboard (T060) > takes the role from the JWT only and validates the period
- tests/integration/day6.test.ts > Day 6 — activity logs (T062) > restricts the audit trail to administrators
- tests/integration/day6.test.ts > Day 6 — activity logs (T062) > returns paginated entries with populated actor details
- tests/integration/day6.test.ts > Day 6 — activity logs (T062) > filters by entity type, actor and date range
- tests/integration/day6.test.ts > Day 6 — preventive maintenance (T064–T066) > lets managers and admins read plans but only managers change them
- tests/integration/day6.test.ts > Day 6 — preventive maintenance (T064–T066) > creates, updates and toggles a plan
- tests/integration/day6.test.ts > Day 6 — preventive maintenance (T064–T066) > generates due work orders once, skips misses and never runs automatically
- tests/integration/day6.test.ts > Day 6 — preventive maintenance (T064–T066) > rejects invalid plans and missing ids
- tests/integration/day6.test.ts > Day 6 — AI maintenance insights (T063) > is manager-only and validates the period
- tests/integration/day6.test.ts > Day 6 — AI maintenance insights (T063) > serves the seeded cache and falls back gracefully without Gemini
- tests/integration/day6.test.ts > Day 6 — AI maintenance insights (T063) > parses wrapped insight JSON and rejects unreadable payloads
- tests/integration/day6.test.ts > Day 6 — AI maintenance insights (T063) > caches generated insights, serves the cache and supports regeneration
- tests/integration/day6.test.ts > Day 6 — AI maintenance insights (T063) > refuses non-manager service calls
### `server/tests/integration/demo-off.test.ts` (2 expanded)

- tests/integration/demo-off.test.ts > Demo mode disabled > keeps the public health check available
- tests/integration/demo-off.test.ts > Demo mode disabled > does not register the demo-login route
### `server/tests/integration/public-items.test.ts` (10 expanded)

- tests/integration/public-items.test.ts > Day 4 — Lost & Found public privacy (US4) > reports an item and returns its private details to the reporter
- tests/integration/public-items.test.ts > Day 4 — Lost & Found public privacy (US4) > never leaks private details or reporter contact through list, search or detail
- tests/integration/public-items.test.ts > Day 4 — Lost & Found public privacy (US4) > shows private details to the reporter, officer and admin
- tests/integration/public-items.test.ts > Day 4 — Lost & Found public privacy (US4) > filters items by type, category, colour, brand, building, date and status
- tests/integration/public-items.test.ts > Day 4 — Lost & Found public privacy (US4) > lists only the current user reports when mine=true
- tests/integration/public-items.test.ts > Day 4 — Lost & Found edits and closing (US4) > lets the reporter edit an open report and close their own LOST report
- tests/integration/public-items.test.ts > Day 4 — Lost & Found edits and closing (US4) > refuses a reporter closing a FOUND report
- tests/integration/public-items.test.ts > Day 4 — Lost & Found edits and closing (US4) > refuses editing a report by a user who does not own it
- tests/integration/public-items.test.ts > Day 4 — Lost & Found edits and closing (US4) > lets an officer edit and close any non-returned item
- tests/integration/public-items.test.ts > Day 4 — Lost & Found edits and closing (US4) > validates report fields before creating an item
### `server/tests/unit/dateLocale.test.ts` (7 expanded)

- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > toWesternDigits > converts Eastern Arabic numerals to Western digits
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Intl locale formatting (ar-EG-u-nu-latn vs en-US) > formats dates in ar-EG-u-nu-latn with Western digits
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Intl locale formatting (ar-EG-u-nu-latn vs en-US) > formats dates in en-US with Western digits
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Intl locale formatting (ar-EG-u-nu-latn vs en-US) > formats numbers in ar-EG-u-nu-latn with Western digits
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Calendar Saturday week start (weekStartsOn: 6) > starts the week on Saturday (day 6 of week)
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Calendar Saturday week start (weekStartsOn: 6) > ends the week on Friday (day 5 of week)
- tests/unit/dateLocale.test.ts > Phase 4: Dates and numbers (i18n) > Calendar Saturday week start (weekStartsOn: 6) > generates the 7 weekdays starting Saturday in Arabic and English
### `server/tests/unit/i18n-phase5.test.ts` (12 expanded)

- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > requestContext and getRequestLang > defaults to "ar" when not in a request context
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > requestContext and getRequestLang > returns the language set in request context
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > languageMiddleware > parses en from Accept-Language and sets req.lang and context
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > languageMiddleware > parses ar from Accept-Language and sets req.lang and context
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > languageMiddleware > defaults to ar when Accept-Language is missing or unsupported
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > ApiError with messageKey and params > stores messageKey and params on instance
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > ApiError with messageKey and params > factory badRequest passes messageKey and params
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > ApiError with messageKey and params > factory notFound defaults to notFound key if omitted
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > ApiError with messageKey and params > factory unauthorized defaults to unauthorized key
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > ApiError with messageKey and params > factory forbidden defaults to forbidden key
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > buildErrorBody in errorHandler > includes messageKey and params in response body
- tests/unit/i18n-phase5.test.ts > Phase 5: Server I18n Infrastructure > buildErrorBody in errorHandler > omits messageKey and params when not provided
### `server/tests/unit/i18n-phase7.test.ts` (11 expanded)

- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > Schema and index updates > AiInsightCache includes lang field with default "ar" and enum validation
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > Schema and index updates > AiInsightCache defines a unique compound index on { period: 1, lang: 1 }
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > Schema and index updates > AiInsightCache tracks the prompt version used to generate each cache entry
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > Schema and index updates > WorkOrder includes aiSummaries for en and ar alongside legacy aiSummary
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > maintenanceInsights.service system instruction and cache scoping > appends Arabic instruction when lang is ar
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > maintenanceInsights.service system instruction and cache scoping > appends English instruction when lang is en
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > maintenanceInsights.service system instruction and cache scoping > queries and saves cache scoped by period AND lang
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > workOrderSummary.service multilingual storage and retrieval > returns existing aiSummaries[lang] without invoking Gemini
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > workOrderSummary.service multilingual storage and retrieval > maps legacy aiSummary to en on read for backward compatibility
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > WorkOrder serializer language selection > serializes aiSummary based on active request language
- tests/unit/i18n-phase7.test.ts > Phase 7: AI in the current language > WorkOrder serializer language selection > maps legacy aiSummary to en during serialization when lang is en
### `server/tests/unit/i18n-phase8.test.ts` (8 expanded)

- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > Bilingual model schema validation (Phase 6 requirements) > test_location_schema_defines_arabic_and_english_fields
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > Bilingual model schema validation (Phase 6 requirements) > test_user_schema_includes_departmentAr_and_nameAr
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > Bilingual model schema validation (Phase 6 requirements) > test_preventive_plan_schema_defines_titleAr_and_descriptionAr
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > ApiError messageKey propagation > test_apierror_notFound_factory_carries_default_or_explicit_messageKey
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > ApiError messageKey propagation > test_apierror_unauthorized_factory_carries_default_or_explicit_messageKey
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > ApiError messageKey propagation > test_apierror_forbidden_factory_carries_default_or_explicit_messageKey
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > ApiError messageKey propagation > test_apierror_badRequest_factory_carries_default_or_explicit_messageKey
- tests/unit/i18n-phase8.test.ts > Phase 8: I18n Checks and Schema Integrity > ApiError messageKey propagation > test_apierror_conflict_factory_carries_default_or_explicit_messageKey
### `server/tests/unit/item-claim.sm.test.ts` (10 expanded)

- tests/unit/item-claim.sm.test.ts > Item state machine (MASTER_SPEC 6.2) > allows every transition in the table for each listed actor
- tests/unit/item-claim.sm.test.ts > Item state machine (MASTER_SPEC 6.2) > allows the documented match, claim, handover and close transitions
- tests/unit/item-claim.sm.test.ts > Item state machine (MASTER_SPEC 6.2) > refuses transitions that skip workflow steps
- tests/unit/item-claim.sm.test.ts > Item state machine (MASTER_SPEC 6.2) > restricts the handover side effect on a linked lost item to SYSTEM
- tests/unit/item-claim.sm.test.ts > Item state machine (MASTER_SPEC 6.2) > uses a 409 conflict error for illegal item transitions
- tests/unit/item-claim.sm.test.ts > Claim state machine (MASTER_SPEC 6.4) > allows every transition in the table for each listed actor
- tests/unit/item-claim.sm.test.ts > Claim state machine (MASTER_SPEC 6.4) > allows verification, approval, rejection and completion
- tests/unit/item-claim.sm.test.ts > Claim state machine (MASTER_SPEC 6.4) > refuses transitions that skip verification or reopen terminal claims
- tests/unit/item-claim.sm.test.ts > Claim state machine (MASTER_SPEC 6.4) > restricts actors for sensitive transitions
- tests/unit/item-claim.sm.test.ts > Claim state machine (MASTER_SPEC 6.4) > uses a 409 conflict error for illegal claim transitions
### `server/tests/unit/matching.test.ts` (9 expanded)

- tests/unit/matching.test.ts > Lost & Found deterministic matching > scores an identical pair as a strong match
- tests/unit/matching.test.ts > Lost & Found deterministic matching > scores a same-building, same-category pair as a possible match
- tests/unit/matching.test.ts > Lost & Found deterministic matching > does not store a pair below the possible threshold
- tests/unit/matching.test.ts > Lost & Found deterministic matching > does not penalize missing colour or brand
- tests/unit/matching.test.ts > Lost & Found deterministic matching > skips incompatible categories unless one side is Other
- tests/unit/matching.test.ts > Lost & Found deterministic matching > skips a found item dated more than 24 hours before the lost item
- tests/unit/matching.test.ts > Lost & Found deterministic matching > never refreshes a confirmed or dismissed match
- tests/unit/matching.test.ts > Lost & Found deterministic matching > uses configurable weights and thresholds
- tests/unit/matching.test.ts > Lost & Found deterministic matching > applies the documented date proximity bands
### `server/tests/unit/notification-localization.test.ts` (9 expanded)

- tests/unit/notification-localization.test.ts > legacy notification localization > derives request-submitted keys and params from the stored English message
- tests/unit/notification-localization.test.ts > legacy notification localization > uses the generic request-submitted message when the old notification has no code
- tests/unit/notification-localization.test.ts > legacy notification localization > derives request-approved keys for messages with and without a work-order code
- tests/unit/notification-localization.test.ts > legacy notification localization > derives overdue work-order keys
- tests/unit/notification-localization.test.ts > legacy notification localization > derives claim, handover and match keys
- tests/unit/notification-localization.test.ts > legacy notification localization > leaves notifications that already have keys untouched
- tests/unit/notification-localization.test.ts > legacy notification localization > derives work-order-completed keys and enriches known building/floor params
- tests/unit/notification-localization.test.ts > legacy notification localization > preserves prototype-getter fields (type, title, message) when spreading Mongoose-like documents
- tests/unit/notification-localization.test.ts > legacy notification localization > returns the original notification when the type has no known mapping
### `server/tests/unit/projection.test.ts` (3 expanded)

- tests/unit/projection.test.ts > toPublicItem projection > returns exactly the public fields and nothing private
- tests/unit/projection.test.ts > toPublicItem projection > serializes a populated location and copies image fields only
- tests/unit/projection.test.ts > toPublicItem projection > returns a null location when the reference is not populated
### `server/tests/unit/recurrence.test.ts` (10 expanded)

- tests/unit/recurrence.test.ts > preventive recurrence > adds one day for DAILY plans
- tests/unit/recurrence.test.ts > preventive recurrence > adds seven days for WEEKLY plans
- tests/unit/recurrence.test.ts > preventive recurrence > adds one calendar month for MONTHLY plans
- tests/unit/recurrence.test.ts > preventive recurrence > clamps MONTHLY month-end dates to the last day of the next month
- tests/unit/recurrence.test.ts > preventive recurrence > uses recurrenceIntervalDays for CUSTOM_DAYS plans
- tests/unit/recurrence.test.ts > preventive recurrence > rejects a CUSTOM_DAYS plan without a positive interval
- tests/unit/recurrence.test.ts > preventive recurrence > skips missed occurrences until the next date is in the future
- tests/unit/recurrence.test.ts > preventive recurrence > returns the current date when it is already in the future
- tests/unit/recurrence.test.ts > preventive recurrence > advances month-end occurrences without backfilling
- tests/unit/recurrence.test.ts > preventive recurrence > skips multiple missed custom intervals
### `server/tests/unit/request.sm.test.ts` (5 expanded)

- tests/unit/request.sm.test.ts > Request state machine > allows every transition in the specification for each listed actor
- tests/unit/request.sm.test.ts > Request state machine > allows requested transitions only through a permitted actor
- tests/unit/request.sm.test.ts > Request state machine > refuses transitions that are absent from the table
- tests/unit/request.sm.test.ts > Request state machine > refuses a valid transition performed by the wrong actor
- tests/unit/request.sm.test.ts > Request state machine > uses a 409 conflict error for illegal transitions
### `server/tests/unit/workOrder.sm.test.ts` (11 expanded)

- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows PENDING_ASSIGNMENT → ASSIGNED by MAINTENANCE_MANAGER
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows ASSIGNED → ASSIGNED by MAINTENANCE_MANAGER
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows ASSIGNED → IN_PROGRESS by TECHNICIAN
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows IN_PROGRESS → COMPLETED by TECHNICIAN
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows PENDING_ASSIGNMENT → CANCELLED by MAINTENANCE_MANAGER
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows ASSIGNED → CANCELLED by MAINTENANCE_MANAGER
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows IN_PROGRESS → CANCELLED by MAINTENANCE_MANAGER
- tests/unit/workOrder.sm.test.ts > Work Order state machine > allows COMPLETED → ASSIGNED by SYSTEM
- tests/unit/workOrder.sm.test.ts > Work Order state machine > refuses transitions that are absent from the table
- tests/unit/workOrder.sm.test.ts > Work Order state machine > refuses an otherwise valid transition when performed by the wrong actor
- tests/unit/workOrder.sm.test.ts > Work Order state machine > throws a 409 CONFLICT ApiError on illegal transitions

## Declaration grep (190 declarations, all 20 suites)

### `server/tests/integration/ai-cache-migration.test.ts` (1 declarations)

```text
48: it('replaces the legacy period-only unique index and keeps both languages', async () => {
```

### `server/tests/integration/day1.test.ts` (13 declarations)

```text
79: it('creates the 13 collections with all required unique indexes', async () => {
134: it('creates one demo account per role, five technicians and four buildings', async () => {
150: it('generates sequential human-readable numbers', async () => {
160: it('signs in every seeded role and never returns a password hash', async () => {
174: it('returns the current user for a valid bearer token', async () => {
184: it('rejects a missing or invalid token with 401', async () => {
192: it('supports one-click demo login for every role', async () => {
204: it('returns 400 when login input is invalid', async () => {
213: it('refuses a deactivated user at login and with an existing session', async () => {
238: it('gives a Student 403 on an Admin-only route while an Admin is allowed', async () => {
260: it('changes a password and requires the new password next time', async () => {
279: it('refuses an incorrect current password with 400', async () => {
287: it('refuses to seed when NODE_ENV=production', async () => {
```

### `server/tests/integration/day2.test.ts` (35 declarations)

```text
101: it('lists active locations for any signed-in user', async () => {
113: it('refuses location management to a student', async () => {
126: it('creates a location as Admin and refuses a duplicate combination', async () => {
156: it('edits a location and deactivates it instead of removing the record', async () => {
174: it('hides inactive locations from non-admins and includes them for Admin when requested', async () => {
194: it('records location changes in the immutable activity log', async () => {
206: it('lets Admin list users without password hashes and refuses a student', async () => {
230: it('creates and edits a technician account as Admin', async () => {
262: it('creates a second student for ownership checks', async () => {
279: it('refuses a duplicate email address', async () => {
292: it('deactivates and reactivates an account through the status endpoint', async () => {
310: it('logs every user change', async () => {
319: it('returns categories, priorities, statuses and matching thresholds to any user', async () => {
333: it('requires authentication for reference data', async () => {
345: it('issues a session for the second student', async () => {
350: it('rejects an unsupported upload type before creating a request', async () => {
371: it('rejects an image larger than 5 MB', async () => {
391: it('submits a request with an image, notifies managers and logs the action', async () => {
439: it('serves local uploads with a cross-origin resource policy for the SPA', async () => {
448: it('refuses a request against an inactive location', async () => {
463: it('creates a second request and orders HIGH/CRITICAL first by default', async () => {
497: it('supports search and filters on the request list', async () => {
515: it('enforces request detail ownership and role access', async () => {
547: it('refuses review actions from the wrong roles and a rejection without notes', async () => {
569: it('moves a request under review and notifies the requester', async () => {
591: it('rejects a request with notes and keeps it terminal', async () => {
608: it('approves a request inside a transaction and creates exactly one work order', async () => {
653: it('approves a SUBMITTED request directly and creates its work order', async () => {
681: it('links the approved work order in request detail', async () => {
702: it('lists only the signed-in user notifications with an unread count', async () => {
726: it('marks one notification as read for its owner only', async () => {
740: it('marks all notifications as read and updates the unread count', async () => {
764: it('returns 400 for an invalid notification id', async () => {
771: it('stores notifications with links the client can follow', async () => {
782: it('keeps request statuses consistent after the review workflow', async () => {
```

### `server/tests/integration/day3.test.ts` (17 declarations)

```text
201: it.each(['MAINTENANCE_MANAGER', 'SUPER_ADMIN'] as const)(
223: it('returns live workload, rating, and resolution hours for a technician', async () => {
339: it('stores a new account as a technician when the client sends another role', async () => {
361: it('refuses access to technicians endpoint for Student role', async () => {
370: it('refuses a technician start while the work order is still unassigned', async () => {
382: it('notifies the assigned technician when a manager assigns the work order', async () => {
396: it('refuses start by a technician who is not assigned to the work order', async () => {
408: it('moves the request to in progress when the assigned technician starts', async () => {
426: it('keeps a note added by the assigned technician', async () => {
443: it('completes the work order and moves the request to completed', async () => {
462: it('closes the request when the requester confirms the resolution', async () => {
476: it('accepts one feedback rating from the requester and refuses a second', async () => {
502: it('returns the requester feedback when filtered by that request', async () => {
524: it('refuses feedback from someone who did not submit the request', async () => {
539: it('reopens a completed request and returns the work order to assigned with the old resolution as a system note', async () => {
565: it('lets a manager close a request after it was reopened', async () => {
585: it('cancels a work order, returns the request to review, and creates a new work order on re-approval', async () => {
```

### `server/tests/integration/day4.test.ts` (7 declarations)

```text
162: it('returns the configured fallback when Gemini is not configured and changes nothing', async () => {
192: it('returns a saved summary without calling the AI service again', async () => {
226: it('rejects an invalid work order id', async () => {
248: it.each([
262: it('returns positioned work orders with an overdue flag and role scoping', async () => {
347: it('filters calendar rows by status', async () => {
376: it.each([
```

### `server/tests/integration/day5.test.ts` (4 declarations)

```text
183: it('runs lost → match → confirm → claim → verify → approve → handover', async () => {
398: it('returns the found item to OPEN when its only claim is rejected', async () => {
438: it('enforces claim eligibility, linkage and role rules', async () => {
479: it('never resurrects a dismissed match when recalculation runs', async () => {
```

### `server/tests/integration/day6.test.ts` (17 declarations)

```text
126: it('seeds the full cross-module demo dataset', async () => {
137: it('seeds demo numbers separately and leaves counters zeroed', async () => {
150: it('returns a manager payload with the section 5.8 metrics', async () => {
210: it('returns role-specific payloads for every role', async () => {
275: it('takes the role from the JWT only and validates the period', async () => {
295: it('restricts the audit trail to administrators', async () => {
309: it('returns paginated entries with populated actor details', async () => {
345: it('filters by entity type, actor and date range', async () => {
413: it('lets managers and admins read plans but only managers change them', async () => {
444: it('creates, updates and toggles a plan', async () => {
514: it('generates due work orders once, skips misses and never runs automatically', async () => {
601: it('rejects invalid plans and missing ids', async () => {
629: it('is manager-only and validates the period', async () => {
649: it('serves the seeded cache and falls back gracefully without Gemini', async () => {
677: it('parses wrapped insight JSON and rejects unreadable payloads', () => {
690: it('caches generated insights, serves the cache and supports regeneration', async () => {
791: it('refuses non-manager service calls', async () => {
```

### `server/tests/integration/demo-off.test.ts` (2 declarations)

```text
21: it('keeps the public health check available', async () => {
26: it('does not register the demo-login route', async () => {
```

### `server/tests/integration/public-items.test.ts` (10 declarations)

```text
142: it('reports an item and returns its private details to the reporter', async () => {
152: it('never leaks private details or reporter contact through list, search or detail', async () => {
184: it('shows private details to the reporter, officer and admin', async () => {
201: it('filters items by type, category, colour, brand, building, date and status', async () => {
246: it('lists only the current user reports when mine=true', async () => {
267: it('lets the reporter edit an open report and close their own LOST report', async () => {
296: it('refuses a reporter closing a FOUND report', async () => {
309: it('refuses editing a report by a user who does not own it', async () => {
322: it('lets an officer edit and close any non-returned item', async () => {
345: it('validates report fields before creating an item', async () => {
```

### `server/tests/unit/dateLocale.test.ts` (7 declarations)

```text
13: it('converts Eastern Arabic numerals to Western digits', () => {
23: it('formats dates in ar-EG-u-nu-latn with Western digits', () => {
29: it('formats dates in en-US with Western digits', () => {
35: it('formats numbers in ar-EG-u-nu-latn with Western digits', () => {
45: it('starts the week on Saturday (day 6 of week)', () => {
50: it('ends the week on Friday (day 5 of week)', () => {
55: it('generates the 7 weekdays starting Saturday in Arabic and English', () => {
```

### `server/tests/unit/i18n-phase5.test.ts` (12 declarations)

```text
30: it('defaults to "ar" when not in a request context', () => {
34: it('returns the language set in request context', () => {
57: it('parses en from Accept-Language and sets req.lang and context', () => {
69: it('parses ar from Accept-Language and sets req.lang and context', () => {
81: it('defaults to ar when Accept-Language is missing or unsupported', () => {
95: it('stores messageKey and params on instance', () => {
104: it('factory badRequest passes messageKey and params', () => {
111: it('factory notFound defaults to notFound key if omitted', () => {
117: it('factory unauthorized defaults to unauthorized key', () => {
123: it('factory forbidden defaults to forbidden key', () => {
131: it('includes messageKey and params in response body', () => {
147: it('omits messageKey and params when not provided', () => {
```

### `server/tests/unit/i18n-phase7.test.ts` (11 declarations)

```text
58: it('AiInsightCache includes lang field with default "ar" and enum validation', () => {
65: it('AiInsightCache defines a unique compound index on { period: 1, lang: 1 }', () => {
74: it('AiInsightCache tracks the prompt version used to generate each cache entry', () => {
79: it('WorkOrder includes aiSummaries for en and ar alongside legacy aiSummary', () => {
95: it('appends Arabic instruction when lang is ar', async () => {
118: it('appends English instruction when lang is en', async () => {
139: it('queries and saves cache scoped by period AND lang', async () => {
181: it('returns existing aiSummaries[lang] without invoking Gemini', async () => {
219: it('maps legacy aiSummary to en on read for backward compatibility', async () => {
249: it('serializes aiSummary based on active request language', async () => {
289: it('maps legacy aiSummary to en during serialization when lang is en', async () => {
```

### `server/tests/unit/i18n-phase8.test.ts` (4 declarations)

```text
27: it('test_location_schema_defines_arabic_and_english_fields', () => {
38: it('test_user_schema_includes_departmentAr_and_nameAr', () => {
46: it('test_preventive_plan_schema_defines_titleAr_and_descriptionAr', () => {
56: it.each([
```

### `server/tests/unit/item-claim.sm.test.ts` (10 declarations)

```text
16: it('allows every transition in the table for each listed actor', () => {
27: it('allows the documented match, claim, handover and close transitions', () => {
51: it('refuses transitions that skip workflow steps', () => {
71: it('restricts the handover side effect on a linked lost item to SYSTEM', () => {
78: it('uses a 409 conflict error for illegal item transitions', () => {
89: it('allows every transition in the table for each listed actor', () => {
100: it('allows verification, approval, rejection and completion', () => {
116: it('refuses transitions that skip verification or reopen terminal claims', () => {
135: it('restricts actors for sensitive transitions', () => {
143: it('uses a 409 conflict error for illegal claim transitions', () => {
```

### `server/tests/unit/matching.test.ts` (9 declarations)

```text
49: it('scores an identical pair as a strong match', () => {
65: it('scores a same-building, same-category pair as a possible match', () => {
90: it('does not store a pair below the possible threshold', () => {
120: it('does not penalize missing colour or brand', () => {
133: it('skips incompatible categories unless one side is Other', () => {
147: it('skips a found item dated more than 24 hours before the lost item', () => {
159: it('never refreshes a confirmed or dismissed match', () => {
165: it('uses configurable weights and thresholds', () => {
198: it('applies the documented date proximity bands', () => {
```

### `server/tests/unit/notification-localization.test.ts` (9 declarations)

```text
8: it('derives request-submitted keys and params from the stored English message', () => {
27: it('uses the generic request-submitted message when the old notification has no code', () => {
36: it('derives request-approved keys for messages with and without a work-order code', () => {
60: it('derives overdue work-order keys', () => {
73: it('derives claim, handover and match keys', () => {
96: it('leaves notifications that already have keys untouched', () => {
109: it('derives work-order-completed keys and enriches known building/floor params', () => {
136: it('preserves prototype-getter fields (type, title, message) when spreading Mongoose-like documents', () => {
163: it('returns the original notification when the type has no known mapping', () => {
```

### `server/tests/unit/projection.test.ts` (3 declarations)

```text
57: it('returns exactly the public fields and nothing private', () => {
74: it('serializes a populated location and copies image fields only', () => {
90: it('returns a null location when the reference is not populated', () => {
```

### `server/tests/unit/recurrence.test.ts` (10 declarations)

```text
15: it('adds one day for DAILY plans', () => {
19: it('adds seven days for WEEKLY plans', () => {
23: it('adds one calendar month for MONTHLY plans', () => {
27: it('clamps MONTHLY month-end dates to the last day of the next month', () => {
33: it('uses recurrenceIntervalDays for CUSTOM_DAYS plans', () => {
43: it('rejects a CUSTOM_DAYS plan without a positive interval', () => {
55: it('skips missed occurrences until the next date is in the future', () => {
64: it('returns the current date when it is already in the future', () => {
73: it('advances month-end occurrences without backfilling', () => {
82: it('skips multiple missed custom intervals', () => {
```

### `server/tests/unit/request.sm.test.ts` (5 declarations)

```text
10: it('allows every transition in the specification for each listed actor', () => {
21: it('allows requested transitions only through a permitted actor', () => {
31: it('refuses transitions that are absent from the table', () => {
51: it('refuses a valid transition performed by the wrong actor', () => {
67: it('uses a 409 conflict error for illegal transitions', () => {
```

### `server/tests/unit/workOrder.sm.test.ts` (4 declarations)

```text
9: it.each([
23: it('refuses transitions that are absent from the table', () => {
53: it('refuses an otherwise valid transition when performed by the wrong actor', () => {
77: it('throws a 409 CONFLICT ApiError on illegal transitions', () => {
```

## Phase 2 diff (T011, shared-surface pruning)

`vitest list` after Phase 2: **206 expanded** (baseline 205). Set diff vs baseline:

- Removed (1, Lost & Found case in a shared suite):
  `tests/unit/notification-localization.test.ts > legacy notification localization >
  derives claim, handover and match keys` — derivation deleted (T008).
- Renamed (1): day2 meta test, see rename map above.
- Added (2): `tests/integration/day6.test.ts > Day 6 — activity logs (T062) >
  renders a historical actor from the conversion snapshot when the account is gone`
  (T010/FR-031c) and `tests/integration/day6.test.ts > Day 6 — AI maintenance
  insights (T063) > builds admin insight stats from maintenance data only` (T007).
- Assertion-only updates (names unchanged): day1 counter numbers (LF/CLM
  assertions dropped, T009), day6 seeded counters (4 → MR/WO only, T009),
  day6 admin/student dashboard payloads (T006),
  i18n-phase7 cache-scope expectation (fixes the pre-existing baseline failure;
  the query also gained the bumped prompt version via the shared constant, T007).
- 0 non-Lost-&-Found tests lost.

Phase 2 implementation notes / deviations:

- T009: `COUNTER_PREFIXES` is now `['MR', 'WO']` (seed inserts only those), but
  `nextNumber` still accepts the legacy `'LF' | 'CLM'` literals via a
  `LegacyCounterPrefix` type so the still-present Lost & Found module compiles
  until its Phase 4 deletion slice; existing counter rows remain conversion's
  job (Phase 7). Remove the legacy type with the module in Phase 4.
- T008 filter lists: the server offers no notification/activity-log type list
  (activity-log `entityType` is a free-string filter; notifications have no
  type filter), so no server list needed pruning and removed filter values
  already return an empty 200 once the data is converted — naming the removed
  entity types in permanent code to force-empty them would itself be a
  zero-trace hit. Client filter lists are Phase 5 (T032).
- T010 serialization: the historical actor role is passed through from the
  snapshot's `actorRole` (written by conversion) rather than a hard-coded
  removed-role literal in permanent code (zero-trace gate, Phase 6); with a
  conversion-written snapshot the serialized shape is exactly
  `{id: null, name, nameAr, email: null, role: 'LOST_FOUND_OFFICER', historical: true}`,
  proven by the added day6 test.
- T006/T007: admin dashboard `latestInsights` now filters by the current
  `AI_INSIGHTS_PROMPT_VERSION` (bumped 2 → 3) so stale cached prose is not
  served from the dashboard either; seeded cache uses the same constant.

## Phase 3 diff (T013–T015, seed/demo maintenance-only)

Expanded count unchanged: **206** (no test added or removed; 2 renames mapped
above). Assertion-only updates: day1 seeded roles = 4 maintenance roles with
0 Officer accounts and demo sign-in/login loops over the 4 seeded roles;
day6 seeded Lost & Found records 26/9 → 0/0, notifications 14 → 9, activity
logs 16 → 12, student unread 3 → 2, Officer dashboard counts → all zero
(branch itself is deleted in Phase 4).

Phase 3 implementation notes / deviations:

- The seed excludes the Officer via an explicit `SEEDED_ROLES` filter because
  `ROLES`/`DEMO_ACCOUNTS` shrink only in the Phase 4 slice (T016); Phase 4
  replaces the filter with plain `ROLES`. Seeded AI admin insights (ar/en)
  were rewritten maintenance-only so no Lost & Found prose is seeded.
- Suites that still exercise the not-yet-deleted module/role (day2–day6,
  public-items) provision the Officer account as a test fixture after
  seeding, since the seed no longer creates it; the fixture is deleted with
  the module in Phase 4 (T022). Day1 (no fixture) proves 0 seeded Officers.
- Exact 10-collection list: the seed creates/indexes exactly the 10
  maintenance collections, but in the day1 test process the still-present
  module's models auto-create their 3 empty collections (app imported before
  seeding), so day1 asserts the 10 present + any Lost & Found collection
  empty. The exact-list assertion lands in Phase 4 when the models are gone.
- Live gate (owner steering 2026-12-10, retro-covering Phases 1–2 surfaces):
  seeded real stack (memory Mongo + API + Vite), 66 pages walked (login +
  every reachable maintenance route × 4 roles, desktop 1440 + 390px, AR +
  EN dashboard/login spot pass), screenshots + report.json uncommitted in
  `test-artifacts/002/phase-3/` (retro notes in `phase-1/`, `phase-2/`).
  Seed on empty DB: 13 accounts (4 roles, 0 Officer), 34 requests, 30 work
  orders, 5 plans, 12 logs; demo-login ×4 = 200, Officer demo-login = 503
  (account gone; enum shrink to 400 is Phase 4). API smoke 4–67 ms; page
  loads median ~2.0 s in Vite dev (first login 7.0 s cold compile), 0
  horizontal overflow. Known Phase 5-owned client defects documented, not
  fixed early: student dashboard blank crash (Phase 2 payload vs old client
  `claims`/`reports`), admin Lost & Found monitor card rendering NaN
  («ليس رقمًا»), Lost & Found nav/login/demo text on 23 page loads, Google
  Fonts external request failing in this sandbox (font resilience is a
  design-refresh task). Alive-vs-dead: technician mobile focal overdue-job
  card and manager queue rows are alive; admin/manager KPI strips with
  coloured top borders and grey dead space are the refresh target.

## Phase 4 name-level diff (T022/T025, 2026-12-10)

Method: `vitest list` expanded names at Phase 4 tree vs the 205-name baseline
above, rename-map adjusted (3 recorded renames).

- Baseline: 205 expanded tests / 20 suites.
- Current: 176 expanded tests / 16 suites.
- Removed: 37 — the five wholly-Lost-&-Found suites deleted in T022
  (`day5` 4, `public-items` 10, `item-claim.sm` 10, `matching` 9,
  `projection` 3 = 36) plus 1 Lost & Found case pruned in Phase 2
  (`notification-localization > derives claim, handover and match keys`).
- Added: 8 — 6 new Phase 4 tests in `removed-role-auth.test.ts` (T023/T024)
  plus 2 Phase 2 additions (historical-actor rendering, maintenance-only AI
  stats).
- **Non-Lost-&-Found tests lost: 0.** Every other baseline name survives
  verbatim or via the rename map. Shared-suite Officer assertions were
  re-pointed at remaining roles (day2 review → TECHNICIAN, day3 feedback →
  MAINTENANCE_MANAGER) with test names unchanged.

## Phase 8 final diff (T051, 2026-12-10)

- Baseline: 205 expanded tests / 20 suites.
- Final: 190 expanded tests / 18 suites, all passing (root `npm test`:
  gate tests 9/9, zero-trace gate 0 hits over 393 files, server 190/190).
- Removed: 37 (36 from the five deleted wholly-removed-module suites +
  1 pruned localization case, Phase 4 diff above).
- Added: 22 — 6 removed-role-auth + 2 Phase 2 + 11 conversion +
  3 maintenance-mode.
- **Non-removed-module tests lost: 0** (205 − 37 + 22 = 190).
- Server + client typecheck: 0 errors. Root build green (gate first;
  only the pre-existing >500 kB chunk warning).
