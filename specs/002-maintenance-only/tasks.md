# Tasks: Maintenance-Only Conversion (Complete Lost & Found Removal)

**Input**: Design documents from `/specs/002-maintenance-only/` (spec, plan, research,
data-model, contracts, quickstart — all incl. Analyze amendments 2026-12-10, which win on
conflict) + constitution v2.0.0.

**Prerequisites**: Analyze amendments committed. Spec 003 code MUST NOT start until this spec's
Phase 8 gate passes (zero-trace gate green + conversion rehearsal). Shared-file collisions with
003 are listed in plan.md; 002 edits those files first.

**Organization**: Deletion slices in the compile-green order of plan.md Analyze amendments
(recorded deviation from vertical slices: horizontal removal layers, intermediate states are
NOT deployable). Every phase ends with its gate task; do not start the next phase on a red gate.

**Format**: `- [ ] T### [P?] [US?] Description (FR-xxx, SC-xxx)` — `[P]` = parallelizable
(different files, no unfinished dependency). Same-file tasks are serialized in listed order.
Paths: `server/src/...`, `client/src/...`, tests in `server/tests/...`.

**Test commands**: server `npm test -w server`, typecheck
`npm run typecheck -w server && npm run typecheck -w client`, root `npm test` / `npm run build`
(gate wired in Phase 6 — before that, root test/build run without the gate).

---

## Phase 1 — Baseline & inventory (blocks everything)

**Goal**: Preservation evidence exists before anything is deleted.
**Independent test**: inventory file committed; baseline suite green at main-equivalent tree.

- [x] T001 [US6] Record FR-025 test-name inventory: expanded names via `vitest list` + declaration grep for all 20 suites, old→new rename map section (initially empty), into `specs/002-maintenance-only/checklists/test-inventory.md` (FR-025, SC-004)
- [x] T002 [P] [US2] Record baseline: full server suite result + server/client typecheck result at the pre-removal tree, appended to the inventory file (FR-018, FR-025, SC-004)
- [x] T003 [P] [US6] Snapshot the former-URL test list (11 API routes from contracts + 11 client routes from `client/src/routes/router.tsx`) into the inventory file for SC-002 (FR-002, FR-011, SC-002)
- [x] T004 **Gate Phase 1**: inventory committed; baseline green or every baseline failure documented as pre-existing (FR-025)

---

## Phase 2 — Shared-surface pruning (compiles against still-present module)

**Goal**: Dashboard/AI/meta/notifications/counters/activity-logs carry no Lost & Found data,
while the module folder still exists. **Independent test**: typecheck + relevant suites green;
dashboard/meta payloads match contracts/api.md deltas.

- [x] T005 [US4] Prune `server/src/modules/meta/meta.service.ts`: roles=4 pending constants shrink is Phase 4 — here remove `lostFoundCategories`, item/claim/match statuses, `reportTypes`, `matching` fields only (FR-012, SC-003)
- [x] T006 [US4] Prune dashboard aggregates in `server/src/modules/dashboard/dashboard.service.ts`: student `claims{}`/`reports{}`/`openLostFoundItems`/`lostItems`, admin `foundItems`/`pendingMatches`/`pendingClaims`/module-mix Lost & Found rows/per-building `lostFoundReports`, `usersByRole` Officer row handled in Phase 4 with the role shrink (FR-001, FR-013, FR-032)
- [x] T007 [US4] Prune AI stats/prompt in `server/src/modules/ai/maintenanceInsights.service.ts` (remove `stats.lostFound`, per-building `lostFoundReports`) and bump `AI_INSIGHTS_PROMPT_VERSION` in `server/src/modules/ai/aiInsightCache.model.ts` so stale cached prose is never served (FR-013, FR-018)
- [x] T008 [P] [US4] Delete CLAIM/ITEM/MATCH derivation from `server/src/shared/utils/notificationLocalization.ts`; notification/activity-log type+filter lists offer no Lost & Found types, removed filter values return empty 200 (FR-015)
- [x] T009 [P] [US4] Counter prefixes MR/WO only in `server/src/shared/services/counter.service.ts` (LF/CLM removed; existing counter rows are conversion's job, Phase 7) (FR-014, FR-017)
- [x] T010 [US4] Actor-snapshot fields on `server/src/shared/models/ActivityLog.model.ts` (`actorName`, `actorNameAr`, `actorRole`, `historical`) + serialization fallback `{id:null,name,nameAr,email:null,role:'LOST_FOUND_OFFICER',historical:true}` in `server/src/modules/activity-logs/` per data-model amendment (FR-015, FR-031)
- [x] T011 [US2] Update/prune affected server tests in the same slice (dashboard/meta/AI/notification cases; inventory diff updated, renames mapped) in `server/tests/` (FR-018, FR-025, SC-004)
- [x] T012 **Gate Phase 2**: server typecheck + full server suite green; payload spot-checks vs contracts (FR-012, FR-013, FR-018)

---

## Phase 3 — Seed & demo maintenance-only

**Goal**: Fresh seed creates four roles and maintenance data only.
**Independent test**: seed on empty DB → 0 Officer, 0 Lost & Found records, demo login ×4.

- [x] T013 [US3] Remove Lost & Found seed data/accounts from `server/src/seed/seed.ts` and `server/src/seed/demoData.ts` (items/claims/matches, Officer demo account; keep production refusal) (FR-006, FR-009, FR-016, SC-006)
- [x] T014 [US2] Adjust seed-shape assertions in surviving tests (collections 13→10, demo accounts per role) with renames recorded in inventory old→new map (FR-016, FR-025, SC-004, SC-006)
- [x] T015 **Gate Phase 3**: seed runs on empty DB; server suite + typecheck green (FR-016, SC-006)

---

## Phase 4 — Server module/role deletion + auth hardening (single compile-green slice)

**Goal**: Role set is exactly four; module, state machines, matching config and routes deleted;
removed-role tokens and logins refused. **Independent test**: FR-007 token/login test; former
API routes 404; server suite green with inventory diff clean.

- [x] T016 [US3] Shrink `ROLES` to 4 and delete Lost & Found categories/statuses/demo account in `server/src/config/constants.ts`; fix every compiler-enumerated reference (user enum, Zod schemas, `DEMO_ACCOUNTS`) (FR-006, FR-008, FR-009, SC-003)
- [x] T017 [US3] `authenticate` rejects stored role ∉ `ROLES` (401) in `server/src/shared/middleware/authenticate.ts`; same check in `login()` and `getCurrentUser` in `server/src/modules/auth/auth.service.ts` (FR-007, FR-010, SC-003)
- [x] T018 [US4] Delete `server/src/modules/lost-found/` whole folder; unmount `/lost-found/*` in `server/src/routes.ts` (standard 404 for every role, authed or not) (FR-003, FR-011, SC-002)
- [x] T019 [P] [US4] Delete `server/src/shared/state-machines/item.sm.ts`, `claim.sm.ts`, `server/src/config/matching.config.ts` (FR-017)
- [x] T020 [US4] Remove Officer dashboard branch + `usersByRole` Officer row from `server/src/modules/dashboard/dashboard.service.ts` (exhaustive switch now 4 roles, never 500) (FR-003, FR-013, FR-032)
- [x] T021 [US3] User management + demo-login role enums = 4 (removed role → 400) via constants flow-through; verify `server/src/modules/users/`, `server/src/modules/auth/` (FR-008, FR-009, SC-003)
- [x] T022 [US6] Delete five wholly-Lost-&-Found suites (`public-items`, `item-claim.sm`, `matching`, `projection`, `day5`) and prune Lost & Found cases from shared suites in `server/tests/`; name-level diff vs T001 inventory proves 0 non-Lost-&-Found tests lost (FR-025, SC-004)
- [x] T023 [US3] New test `server/tests/integration/removed-role-auth.test.ts`: pre-conversion Officer token (document present) → 401 on `/meta`, `/locations`, `/notifications`, `/auth/me`, `/dashboard`; Officer login attempt → 401; same after document deletion (FR-007, FR-010, SC-003)
- [x] T024 [US4] New/updated tests: former API routes (T003 list) → standard 404; `/meta` payload has no Lost & Found fields; demo-login removed role → 400 (FR-011, FR-012, SC-002, SC-003)
- [x] T025 **Gate Phase 4**: server typecheck (src+tests) + full server suite green; inventory diff clean (FR-018, FR-019, FR-025, SC-004)

---

## Phase 5 — Client deletion & shared UI (FR-032 composition)

**Goal**: No Lost & Found page/route/nav/card/string in either language; dashboards match
FR-032. **Independent test**: client typecheck+build; walkthrough checklist per role/language.

- [x] T026 [US1] Delete `client/src/features/lost-found/` whole folder and its routes in `client/src/routes/router.tsx` (signed-in former URLs → NotFound, signed-out → login) (FR-001, FR-002, FR-003, SC-002)
- [x] T027 [US1] Delete `client/src/types/{lostFound,claims,matches}.ts`; prune `client/src/types/{auth,meta,dashboard,insights,activityLogs}.ts` (roles=4, payload shapes per contracts) (FR-001, FR-006, FR-012, FR-013)
- [x] T028 [US1] Prune shared UI: `client/src/components/shared/navigation.ts`, `AppShell.tsx`, `StatusBadge.tsx`, `NotificationBell.tsx`, `BrandMark.tsx`, `client/src/lib/labels.ts` — no Lost & Found nav/badge/bell branching, historical actor label constant for FR-031c rendering (FR-001, FR-004, FR-015)
- [x] T029 [US1] Dashboard recomposition per FR-032: delete Officer components in `client/src/features/dashboard/`; student Row 1 = Report-issue + My-requests cards (`lg` 2-col, stacked mobile), tracker requests-only; admin two monitors + single-series building chart + governance ledgers without Lost & Found filter; `DashboardPage.tsx`, `roleOverview.ts`, `AdminCharts.tsx`, `AdminSummaryGrid.tsx`, `StudentDashboard.tsx`, `StudentSummaryGrid.tsx`, `studentHelpers.ts`, `AdminGovernanceLedgers.tsx` (FR-001, FR-004, FR-032, SC-007)
- [x] T030 [P] [US1] AI panel maintenance-only: `client/src/features/ai/InsightsPanel.tsx`, `InsightSections.tsx` (no `stats.lostFound`, existing empty/fallback states) (FR-004, FR-013, FR-032)
- [x] T031 [P] [US1] Login/demo surfaces: `client/src/features/auth/LoginPage.tsx` demo roles = 4, no Lost & Found wording; subtitle NOT added here (002-alone state, FR-022 coupling) (FR-004, FR-009, FR-022)
- [x] T032 [US1] Activity-log rendering: `client/src/features/activity-logs/ActivityLogsPage.tsx` + types — no Lost & Found filters; historical actor renders name + «مسؤول المفقودات (سابقًا) / Lost & Found Officer (former)» (FR-015, FR-031, FR-032)
- [x] T033 [US1] i18n: delete all Lost & Found keys from `client/src/i18n/locales/ar.ts` and `en.ts` atomically (key parity preserved; no raw keys; bilingual stays) (FR-001, FR-005, FR-020, SC-007)
- [x] T056 [US1] Design refresh — shell/nav (owner amendment 2026-12-10): top navbar + drawer, navy hero zone, gold-underlined active nav, ghost bell + rose unread badge, Cairo navy/gold identity; references Lost & Found shell + Dorak (named in spec amendment), zero Lost & Found content copied; no AI slop/KPI strips (FR-033, SC-010)
- [x] T057 [US1] Design refresh — dashboard polish/aliveness: one big focal hero per role from real data (student report/track, technician next/overdue job, manager critical/overdue queue, admin health/overdue/preventive-due), status+category colour system, wide rich rows/cards over dead tables, request-lifecycle journey/progress line; fixes Phase 3 known-dead list (student dashboard crash, admin NaN monitor card) (FR-032, FR-034, SC-010)
- [x] T058 [US1] Design refresh — mobile bottom bar per maintenance role: 4–5 tabs, gold active, rose unread badge, raised centre primary action per role, drawer overflow, safe-area insets (FR-035, SC-010)
- [x] T059 [P] [US1] Design refresh — motion/loading polish: transform/opacity only, reduced-motion respected, no heavy libs; shaped skeleton loading; font loading resilient to external-request failure; RTL/LTR parity (FR-036, SC-010)
- [x] T034 **Gate Phase 5**: client typecheck + build green; seeded walkthrough every nav entry × 4 roles × AR/EN, desktop + 390px, 0 mentions/empty sections/dead links; live-test gate per FR-037 with alive-vs-dead judgment vs Dorak, screenshots `test-artifacts/002/phase-5/` (FR-001, FR-004, FR-005, FR-020, FR-037, SC-007, SC-009, SC-010)

---

## Phase 6 — Docs, branding, zero-trace gate

**Goal**: Current-product docs maintenance-only; gate proves it and is wired last.
**Independent test**: gate 0 hits; reintroduced term fails root test and build.

- [x] T035 [P] [US5] Rewrite `README.md`, `client/PRODUCT.md`, `client/DESIGN.md` maintenance-only, four roles, 002-alone naming (no daily-follow-up promise) (FR-021, FR-022, FR-023)
- [x] T036 [P] [US5] `client/index.html` title/meta + root/`server`/`client` `package.json` descriptions per research R7 exact strings; regenerate `package-lock.json`; check `.env.example` files + `client/components.json` (FR-021, FR-022)
- [x] T037 [P] [US5] Superseded banner (exact template, research amendment) on `MASTER_SPEC.md`, `SPECKIT_PROMPTS.md`, `arabic_i18n_plan.md` (FR-021, FR-023, FR-024)
- [x] T038 [US6] Implement `scripts/check-zero-trace.mjs` (Node stdlib): contents+filenames, tracked+untracked-not-ignored, binary skip, vendored-tooling exclusion, exact-`*.md` + conversion-tooling/tasks exceptions, pinned regexes (research amendment), pattern-literal region self-exemption only (FR-026, FR-027, SC-001)
- [x] T039 [US6] Gate tests: reintroduced term (content + filename + Arabic) fails; spec-003 vocabulary (محضر استلام وتسلم, checklist item) passes; binary/vendored files skipped; exception files pass, non-exception sibling fails (FR-026, FR-027, SC-001)
- [x] T040 [US6] Wire gate into root `package.json`: `check:zero-trace` script; root `test` = gate && server tests; root `build` = gate first (FR-026, SC-001)
- [x] T041 **Gate Phase 6**: `npm run check:zero-trace` 0 hits; root `npm test` and `npm run build` green; deliberate reintroduction fails both, then reverted (FR-026, SC-001)

---

## Phase 7 — Maintenance mode + conversion script

**Goal**: Owner-run conversion is safe, resumable, archive-verified, image-decided.
**Independent test**: rehearsal on a seeded copy with Lost & Found data (SC-008).

- [x] T042 [US4] Maintenance mode: `MAINTENANCE_MODE` env (Zod, default false), write-refusal middleware (503, reads + `/health` + `/auth/me` allowed), `GET /health` returns maintenance flag, client banner on login+shell; tests (FR-029)
- [x] T043 [US4] Conversion script skeleton + refusals in `server/src/migrations/convert-maintenance-only.ts`: dry-run default (counts, referential report, image inventory incl. orphans); `--apply` refuses without `--archive-dir` parent, `--backup-location` + `--backup-verified`, `--image-disposition` + `--image-decision-by`, `--custodian`, `--retention-until`, `ARCHIVE_PASSPHRASE` env, `--confirm-production` in production; `convert:maintenance-only` server script; build excludes `src/migrations/` (FR-028, FR-029, FR-030, SC-008)
- [x] T044 [US4] Export+verify: raw-driver export incl. `select:false`, `passwordHash` excluded + absence verified, fresh timestamped subdir (never overwrite), canonical-JSON per-record SHA-256 manifest, JSON-parse + count + checksum verification live→manifest→re-read before any delete (FR-014, FR-028, SC-008)
- [x] T045 [US4] Encryption at rest: per-file AES-256-GCM, scrypt KDF pinned params (plan amendment), encrypted manifest, plaintext working files removed, `0600`/`0700`, decrypt-and-verify path (FR-028, SC-008)
- [x] T046 [US4] Disposition+deletes: FR-031d abort check first (dry-run and apply, before export); actor snapshots on kept maintenance logs (description/params scrubbed); export+delete per FR-031 classes; delete Officer users; delete LF/CLM counters; purge AI cache without export; drop three collections; Mongo steps transactional where supported, each step idempotent (FR-010, FR-014, FR-015, FR-031, SC-008)
- [x] T047 [US4] Image disposition execution: referenced + orphan inventory, shared-asset protection (maintenance-referenced never deleted), Cloudinary destroy + local removal verified, missing = already-absent recorded, retain = move into archive + encrypt, failures listed + conversion incomplete until resolved/accepted in writing (FR-030, SC-008)
- [x] T048 [US4] Resume: `--resume <timestamped-subdir>` validates against ORIGINAL manifest, completes only remaining steps (DB-step and image-step resume states distinct), never re-exports; failure before verified manifest = nothing deleted, new archive after investigation (FR-028, FR-029)
- [x] T049 [US4] Conversion tests `server/tests/integration/convert-maintenance-only.test.ts`: refusal matrix, non-empty parent + fresh subdir, checksum tamper detection, `passwordHash` absence, abort on maintenance references, snapshot rendering data, image delete/retain/failure, resume from each step, idempotent re-run on converted DB (FR-028, FR-029, FR-030, FR-031, SC-008)
- [x] T050 **Gate Phase 7**: rehearsal on seeded copy containing Lost & Found data: verified encrypted archive, post-counts all zero (data-model amendment list), kept audit entries render from snapshots, rollback path documented in quickstart runbook (FR-028, FR-029, FR-030, FR-031, SC-008)

---

## Phase 8 — Final gates & delivery readiness

**Goal**: Whole-spec acceptance; bundle-only delivery (no push without owner order).

- [x] T051 [US2] Full server suite + server/client typecheck + root build (gate included) green; inventory diff final (FR-018, FR-019, FR-025, SC-001, SC-004)
- [x] T052 [US2] Seeded maintenance journey end-to-end (submit → approve → assign → complete → feedback) with dashboard numbers changing; permission boundaries among 4 roles spot-checked (FR-018, FR-019, SC-005)
- [x] T053 [US1] Live browser walkthrough: every nav entry × 4 roles × AR/EN, desktop + 390px mobile; former URLs, demo login ×4, dashboards vs FR-032 screenshots (FR-001, FR-002, FR-004, FR-009, FR-020, FR-032, SC-002, SC-003, SC-006, SC-007)
- [x] T054 [US5] Docs/branding final check vs FR-021 inventory + FR-022 002-alone state; archived banners present; constitution supersession intact (FR-021, FR-022, FR-023, FR-024)
- [x] T055 **Gate Phase 8 (spec gate)**: SC-001–SC-008 evidence recorded; git bundle prepared for owner review; NO push; spec 003 code may start only after this gate (FR-026, SC-001, SC-008)

---

## Per-phase live-test gates (owner amendment 2026-12-10, FR-037)

Every phase gate below includes the FR-037 live walk before commit: seeded
real stack, every reachable surface per role, desktop + 390px, AR + EN spot
pass, console/page/network errors, overflow/truncation/alignment/empty/RTL,
timings/lag, alive-vs-dead judgment vs Dorak, fix + retest within the owning
phase, screenshots uncommitted in `test-artifacts/002/phase-N/`. Server/docs
phases boot + smoke affected routes/roles.

- [x] T065 [US6] Retro live evidence Phases 1–3: Phase 3 seeded-stack walk (66 pages) re-exercised Phase 1–2 surfaces (meta/dashboard/notifications/activity-logs/AI seed); known-dead Phase 5 list recorded in inventory (FR-037, SC-009)
- [x] T061 [US6] Phase 4 live gate: boot + smoke auth/meta/dashboard/former-route 404s per role; client still pre-Phase-5 — document old Lost & Found client surfaces/types mismatch, fix server-side defects only (FR-037, SC-009)
- [x] T062 [US6] Phase 6 live gate: boot + smoke docs/branding surfaces and login/shell in AR/EN desktop + 390px (FR-037, SC-009)
- [x] T063 [US6] Phase 7 live gate: maintenance-mode banner + write-refusal smoke per role, conversion rehearsal surfaces (FR-037, SC-009)
- [x] T064 [US6] Phase 8 live gate: full FR-037 walk as final evidence, alive-vs-dead sign-off vs Dorak (FR-037, SC-009, SC-010)

## Dependencies & Execution Order

- Phase 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8, strictly. Phase 4 is one slice: constants shrink,
  module deletion and server-test pruning land together or server typecheck (incl. tests) is red.
- Gate wiring (T040) is deliberately after docs (Phase 6): wiring earlier makes every
  intermediate commit fail root test/build by design.
- Shared files serialized: `dashboard.service.ts` (T006→T020), `constants.ts` (T016 only),
  i18n ar/en (T033 atomic), `seed.ts`/`demoData.ts` (T013 only), root `package.json`
  (T036 description → T040 gate wiring).
- [P] tasks: T002/T003, T008/T009, T019 (after T018), T030/T031, T035/T036/T037.
- Cross-spec: 003 must not edit shared files (plan collision list) until T055 passes; the
  subtitle surfaces stay in 002-alone state until 003 ships it.

## Coverage mapping

Generated from task tags; every FR/SC must appear. Verified by script at Analyze time.

<!-- coverage:generated -->

| Requirement | Tasks |
| --- | --- |
| FR-001 | T006, T026, T027, T028, T029, T033, T034, T053 |
| FR-002 | T003, T026, T053 |
| FR-003 | T018, T020, T026 |
| FR-004 | T028, T029, T030, T031, T034, T053 |
| FR-005 | T033, T034 |
| FR-006 | T013, T016, T027 |
| FR-007 | T017, T023 |
| FR-008 | T016, T021 |
| FR-009 | T013, T016, T021, T031, T053 |
| FR-010 | T017, T023, T046 |
| FR-011 | T003, T018, T024 |
| FR-012 | T005, T012, T024, T027 |
| FR-013 | T006, T007, T012, T020, T027, T030 |
| FR-014 | T009, T044, T046 |
| FR-015 | T008, T010, T028, T032, T046 |
| FR-016 | T013, T014, T015 |
| FR-017 | T009, T019 |
| FR-018 | T002, T007, T011, T012, T025, T051, T052 |
| FR-019 | T025, T051, T052 |
| FR-020 | T033, T034, T053 |
| FR-021 | T035, T036, T037, T054, T054 |
| FR-022 | T031, T031, T035, T036, T054, T054 |
| FR-023 | T035, T037, T054 |
| FR-024 | T037, T054 |
| FR-025 | T001, T001, T002, T004, T011, T014, T022, T025, T051 |
| FR-026 | T038, T039, T040, T041, T055 |
| FR-027 | T038, T039 |
| FR-028 | T043, T044, T045, T048, T049, T050 |
| FR-029 | T042, T043, T048, T049, T050 |
| FR-030 | T043, T047, T049, T050 |
| FR-031 | T010, T032, T046, T046, T049, T050 |
| FR-032 | T006, T020, T029, T029, T030, T032, T053, T053, T057 |
| FR-033 | T056 |
| FR-034 | T057 |
| FR-035 | T058 |
| FR-036 | T059 |
| FR-037 | T034, T061, T062, T063, T064, T065 |
| SC-001 | T038, T039, T040, T041, T051, T055, T055 |
| SC-002 | T003, T003, T018, T024, T026, T053 |
| SC-003 | T005, T016, T017, T021, T023, T024, T053 |
| SC-004 | T001, T002, T011, T014, T022, T025, T051 |
| SC-005 | T052 |
| SC-006 | T013, T014, T015, T053 |
| SC-007 | T029, T033, T034, T053 |
| SC-008 | T043, T044, T045, T046, T047, T049, T050, T055, T055 |
| SC-009 | T034, T061, T062, T063, T064, T065 |
| SC-010 | T034, T056, T057, T058, T059, T064 |

Coverage: 37/37 FR, 10/10 SC mapped to at least one task (FR-033–FR-037, SC-009–SC-010 added by owner amendment 2026-12-10).
