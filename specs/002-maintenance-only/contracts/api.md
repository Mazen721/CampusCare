# API Contract Deltas: Maintenance-Only Conversion (`/api/v1`)

Baseline: specs/001 contracts/api.md. This feature only removes surface; no endpoint is added
and no maintenance endpoint changes behavior (FR-018 enumerated scope; dashboard/`/meta` shape
changes below are the explicit exclusion). Conventions (auth, Zod validation, error shape,
pagination) unchanged. Revised in the Goldfish remediation session 2026-12-10.

## Removed endpoints (return standard 404)

| Method & path | Was |
| --- | --- |
| POST/GET `/lost-found/items`, GET/PATCH `/lost-found/items/:id` | item reports |
| GET `/lost-found/matches`, PATCH `/lost-found/matches/:id`, POST `/lost-found/items/:id/recalculate` | matching |
| POST/GET `/lost-found/claims`, GET `/lost-found/claims/:id`, PATCH `/lost-found/claims/:id/review`, POST `/lost-found/claims/:id/handover` | claims |

The router mounts are deleted from `server/src/routes.ts`; requests fall through to the
standard not-found handler for every role, authenticated or not (FR-011, SC-002).

## Changed payloads

| Endpoint | Change |
| --- | --- |
| `GET /meta` | `roles` = 4 roles; `lostFoundCategories`, `itemStatuses`, `claimStatuses`, `matchStatuses`, `matchLevels`, `reportTypes`, `matching` removed |
| `POST /auth/demo-login` | `{ role }` enum = 4 roles; `LOST_FOUND_OFFICER` → 400 validation |
| `POST /users`, `PATCH /users/:id`, `GET /users?role=` | role enum = 4 roles; removed role → 400 |
| `GET /dashboard` | Officer payload gone; student/admin payloads contain maintenance fields only (data-model.md, composition FR-032) |
| `POST /ai/maintenance-insights` | stats/prompt computed from maintenance data only; response shape unchanged; prose nondeterministic — acceptance is shape + fallback + no Lost & Found content (FR-018) |
| `GET /notifications`, `GET /activity-logs` | no Lost & Found types exist; filter values for them return empty lists, never errors; kept maintenance activity-log entries by a former Officer actor render actor name/role from the snapshot fields (FR-031c) |

## Authorization deltas

- No route authorizes `LOST_FOUND_OFFICER` (role does not exist).
- `authenticate` rejects (401) any user whose stored role ∉ current `ROLES` tuple (FR-007).
  This covers the deploy-before-convert window (FR-029: new code live, Officer documents not
  yet deleted) as well as tokens of deleted accounts. Deleting the documents alone is NOT the
  mechanism relied on. Contract test: pre-conversion Officer token → 401 (never 500) on
  `/meta`, `/locations`, `/notifications`, `/auth/me`, `/dashboard`, before and after
  conversion.
- Permission boundaries among SUPER_ADMIN / MAINTENANCE_MANAGER / TECHNICIAN / STUDENT_EMPLOYEE
  are byte-identical to baseline (FR-019).

## Analyze amendments (2026-12-10)

- `POST /ai/maintenance-insights` response **shape changes**: `stats.lostFound`,
  `locations.activityByBuilding[].lostFoundReports` and Lost & Found module-mix rows are
  removed (client `types/insights.ts`, `InsightsPanel.tsx`, `InsightSections.tsx` updated in
  the same slice). Acceptance remains shape + fallback + zero Lost & Found content.
- SC-002 test list is enumerated from the removed-endpoints table above (11 API routes) plus
  the 11 former client routes in `router.tsx` at baseline; parameterized variants use a
  sample id; unknown sub-paths under `/lost-found/*` also 404.
- `POST /auth/login` for a stored removed-role user → 401 (same body as inactive account);
  `GET /auth/me` likewise. Demo-login/user-management removed-role values → 400 validation
  (unchanged). Notification/activity-log filter values for removed types → empty list, 200.
