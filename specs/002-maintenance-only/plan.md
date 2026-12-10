# Implementation Plan: Maintenance-Only Conversion (Complete Lost & Found Removal)

**Branch**: `002-maintenance-only` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-maintenance-only/spec.md`
(Clarified + Goldfish-remediated 2026-12-10; FR-001–FR-032)

## Summary

Delete the Lost & Found system from CampusCare completely — client feature, Officer dashboard,
server module, state machines, matching config, role, meta fields, dashboard/AI/notification/
activity-log references, seed/demo data, tests, i18n strings and current-product docs — while
keeping every maintenance behavior in FR-018's enumerated scope identical and the product
bilingual as "CampusCare" (the «منظومة الصيانة والمتابعة اليومية» /
"Maintenance & Daily Follow-up System" subtitle lands with spec 003, FR-022). Stored data is
converted by an owner-run, dry-run-first script inside the binding FR-029 runbook window:
verified backup → deploy → export to a fresh timestamped, encrypted archive with record-level
checksums → verify → referential disposition (FR-031) → delete Officer accounts → drop Lost &
Found collections → execute/verify the signed image decision (FR-030) → smoke checks → reopen.
A zero-trace gate script (contents + filenames, tracked + untracked-not-ignored, exact-`*.md`
exceptions) proves «no trace in the running system and current-product docs; archived history
retained and marked» and is wired into root `test` and `build`. Spec 003 (daily checklist)
implements only after 002 lands.

## Technical Context

**Language/Version**: TypeScript 5.x on Node.js 20 LTS (server); TypeScript 5.x, React 18 (client) — unchanged

**Primary Dependencies**: Server: Express 4, Mongoose 8, Zod, bcryptjs, jsonwebtoken, multer,
cloudinary, helmet, cors, @google/genai. Client: Vite, Tailwind CSS, shadcn/ui, React Router,
TanStack Query v5, React Hook Form + Zod, i18next, Lucide React, Recharts, date-fns, sonner.
**No new dependencies** (gate and conversion scripts use Node stdlib — incl. `crypto` for
archive encryption/checksums — plus existing Mongoose/Cloudinary).

**Storage**: MongoDB Atlas / replica set (transactions). Conversion touches collections:
`lostfounditems`, `itemmatches`, `claimrequests` (drop after verified export), `users` (delete
Officer docs), `notifications` + `activitylogs` (per-class disposition, FR-031; kept
maintenance entries gain actor snapshot fields), `counters` (delete `LF`/`CLM`),
`aiinsightcaches` (purge). Images: Cloudinary assets + local `server/uploads/` files
(FR-030, research R6).

**Testing**: vitest server suite (Lost & Found suites deleted, shared suites pruned under the
FR-025 name-level inventory floor); zero-trace gate script wired into root `test`/`build`;
`tsc --noEmit` both workspaces. No client test suite exists — client is verified by typecheck +
build + manual role walkthrough (SC-007).

**Target Platform**: Web. Client Vercel, server Railway, database Atlas (unchanged).

**Project Type**: Web application monorepo (`/server` + `/client`), modular monolith.

**Performance Goals**: No regression; dashboard payload shrinks (Officer/student Lost & Found
aggregates removed). Conversion script is one-off, operator-run.

**Constraints**: Maintenance behavior preserved within FR-018's enumerated scope (dashboard/meta
shape changes and AI prose explicitly excluded); bilingual UI stays; conversion never runs
automatically on deploy and only inside the FR-029 window; export must verify at record level
before any delete; no push without owner order (constitution).

**Scale/Scope**: Audit baseline 77 source files with Lost & Found footprint (main @ `9ce3067`);
deletion-heavy change, near-zero new code (gate script + conversion script + `authenticate`
role check + actor-snapshot fields + dashboard recomposition).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle (v2.0.0) | How the plan complies | Status |
| --- | --- | --- |
| I. Modular monolith | Same monorepo/modules; one module folder deleted, none added | PASS |
| II. Real persistence | Dashboards/AI recompute from maintenance data only; demo data only via seed (FR-013/FR-016) | PASS |
| III. Secured, layered API | Role removed from `ROLES` enum + Zod schemas + `authorizeRoles` call sites; `authenticate` additionally rejects any stored role ∉ `ROLES` (FR-007), covering the deploy-before-convert window | PASS |
| IV. State machines | Item/claim machines deleted; request/work-order machines untouched | PASS |
| V. Transactional integrity | Conversion: verified export before deletes; drops are non-transactional by nature — sequenced, manifest-verified, resumable against the original manifest (FR-028, research R4) | PASS |
| VI. Bounded, fail-safe AI | Insights prompt/stats lose Lost & Found inputs; fallback unchanged; stale cache purged; acceptance = shape/fallback/no-L&F-content (FR-018) | PASS |
| VII. Privacy by default | Raw-driver export incl. `select: false` fields, `passwordHash` excluded + absence verified; archive encrypted at rest, `0600`, named custodian + retention date (FR-028) | PASS |
| VIII. Frozen scope | This is the removal half of the frozen scope; nothing new is built | PASS |
| IX. Verified vertical slices | Removal in compile-green slices (research R2), each gated by typecheck + tests + zero-trace gate; test-name inventory floor (FR-025) | PASS |

Post-design re-check (after data-model, contracts, Goldfish remediation): **PASS**, no
violations; Complexity Tracking empty.

## Project Structure

### Documentation (this feature)

```text
specs/002-maintenance-only/
├── spec.md                              # Clarified + Goldfish-remediated 2026-12-10
├── plan.md                              # This file
├── research.md                          # Phase 0 decisions R1–R9
├── data-model.md                        # Phase 1: removed/changed entities, conversion map
├── quickstart.md                        # Phase 1: FR-029 runbook + validation
├── contracts/
│   └── api.md                           # Phase 1: API surface after removal (deltas)
├── checklists/
│   ├── requirements.md                  # 16/16 after Clarify + Goldfish notes
│   └── conversion-safety.md             # domain checklist (33/33 after remediation)
└── tasks.md                             # Phase 2 (/speckit-tasks; not created here)
```

### Source Code (repository root)

```text
scripts/
└── check-zero-trace.mjs                 # NEW: gate (FR-026/FR-027), wired into root test+build
package.json                             # description; check:zero-trace; test/build run gate
README.md                                # maintenance-only rewrite (FR-021/FR-022)
MASTER_SPEC.md, SPECKIT_PROMPTS.md,
arabic_i18n_plan.md                      # superseded banner only (FR-021/FR-024)
server/
├── package.json                         # description; convert:maintenance-only script entry
└── src/
    ├── config/
    │   ├── constants.ts                 # ROLES→4; delete L&F categories/statuses/demo acct
    │   └── matching.config.ts           # DELETE
    ├── routes.ts                        # unmount /lost-found/*
    ├── modules/
    │   ├── lost-found/                  # DELETE whole folder
    │   ├── dashboard/dashboard.service.ts  # delete Officer + student/admin L&F aggregates
    │   ├── ai/maintenanceInsights.service.ts # prompt/stats maintenance-only
    │   ├── meta/meta.service.ts         # drop L&F fields
    │   ├── activity-logs/               # actor-snapshot rendering fallback (FR-031)
    │   └── auth/, users/                # role enum flows through; demo-login 4 roles
    ├── shared/
    │   ├── middleware/authenticate.ts   # reject stored role ∉ ROLES (FR-007)
    │   ├── models/ActivityLog.model.ts  # optional actorName/actorRole snapshot fields
    │   ├── state-machines/item.sm.ts, claim.sm.ts   # DELETE
    │   ├── services/counter.service.ts  # prefixes MR/WO only
    │   └── utils/notificationLocalization.ts       # delete CLAIM/ITEM derivation
    ├── migrations/
    │   └── convert-maintenance-only.ts  # NEW: export→verify→dispose→drop→images (owner-run)
    └── seed/seed.ts, demoData.ts         # maintenance-only seed/demo data
server/tests/                            # delete L&F suites; prune shared (FR-025 floor)
client/
├── index.html                           # title/meta (FR-021/FR-022 coupling)
├── package.json                         # description
├── PRODUCT.md, DESIGN.md                # maintenance-only (FR-021)
└── src/
    ├── features/lost-found/             # DELETE whole folder
    ├── features/dashboard/              # delete Officer*; student/admin per FR-032
    ├── components/shared/navigation.ts  # delete officer/student-L&F/admin-L&F nav
    ├── routes/router.tsx                # delete L&F routes (fall through to NotFound)
    ├── types/{lostFound,claims,matches}.ts  # DELETE; auth/meta/dashboard/insights pruned
    └── i18n/locales/{ar,en}.ts          # delete L&F keys (subtitle keys land with 003)
```

**Structure Decision**: No structural change. Deletion follows existing module boundaries;
the only new code is two operator scripts (`scripts/check-zero-trace.mjs`,
`server/src/migrations/convert-maintenance-only.ts`), the `authenticate` role-membership check,
actor-snapshot fields on ActivityLog, and the FR-032 dashboard recomposition.

## Key Design Elements

- **Removal order (compile-green slices, research R2)**: (0) record FR-025 test-name inventory;
  (1) server constants/meta/routes + module + state machines + matching config +
  `authenticate` role check; (2) dashboard/AI/notification-localization/counter pruning +
  activity-log snapshot rendering; (3) seed/demoData; (4) client feature/routes/nav/dashboard
  (FR-032)/types/i18n; (5) tests pruned + name-diff vs inventory; (6) docs/branding per
  FR-021/FR-022 inventory; (7) gate + conversion script. Typecheck + tests + gate after each.
- **Role removal mechanics**: `ROLES` in `server/src/config/constants.ts` is the single source —
  user model enum, Zod user/demo-login schemas and `DEMO_ACCOUNTS: Record<Role,…>` all derive
  from it, so shrinking the tuple makes the compiler enumerate every remaining reference.
  Client mirrors it in `client/src/types/auth.ts` (`Record<Role,…>` label maps, navigation
  record, dashboard switch). **`authenticate` MUST also reject any stored role ∉ `ROLES`**
  (FR-007): today it only checks existence/`isActive` (verified in
  `shared/middleware/authenticate.ts`), and because the FR-029 runbook deploys new code before
  conversion, Officer documents still exist in that window — deletion alone does NOT
  invalidate their tokens. Test: pre-conversion Officer token against `/meta`, `/locations`,
  `/notifications`, `/auth/me`, `/dashboard` → all 401, no 500, both with the Officer document
  present and after deletion.
- **Conversion script** (`convert-maintenance-only.ts`, research R4): dry-run by default
  (counts + referential report + image inventory, nothing written). `--apply` refuses to run
  without: `--archive-dir <outside-repo path>` (must be empty/nonexistent; script creates a
  fresh timestamped subdirectory, never overwrites), `--backup-location <id/path>` +
  `--backup-verified` (FR-029, recorded in manifest), `--image-disposition delete|retain` +
  `--image-decision-by "<name> <date>"` (FR-030), `--custodian <name>` +
  `--retention-until <date>` (FR-028), archive passphrase via environment (never CLI arg), and
  `--confirm-production` when `NODE_ENV=production`. Apply sequence: raw-driver export
  (incl. `select: false`, excl. `passwordHash`) → manifest (per-file count, file SHA-256,
  per-record SHA-256 list, DB name, timestamp, backup location, image inventory + decision,
  custodian, retention date) → verify (JSON-parse every line; counts + record checksums match
  live → manifest → re-read files; `passwordHash` absence) → encrypt archive at rest
  (`0600`/`0700`, plaintext working files removed) → abort-check maintenance references to
  Officers (FR-031d; also checked in dry-run) → write actor snapshots on kept maintenance
  activity logs → delete exported notifications/logs → delete Officer users → delete
  `LF`/`CLM` counters → purge `aiinsightcaches` → drop the three collections → execute +
  verify image disposition → print post-counts (all zero) + archive path. `--resume
  <timestamped-subdir>` validates against the ORIGINAL manifest and completes only remaining
  steps; it never re-exports. Idempotent on a converted DB (dry-run reports zeros; a fresh
  `--apply` exports empty sets into a new timestamped subdir and no-ops).
- **Zero-trace gate** (`scripts/check-zero-trace.mjs`, research R3): Node stdlib, root script
  `check:zero-trace`, wired into root `test` (`check:zero-trace && npm run test -w server`)
  and root `build` (gate first). Scans contents AND filenames of tracked +
  untracked-not-ignored files (`git ls-files --cached --others --exclude-standard`). Patterns
  exactly as FR-026 (incl. word-boundary `officer`/`claims`/`matches`, all
  `CLAIM_*`/`MATCH_*`/`ITEM_*`, `HANDOVER_COMPLETED`, `LF-`/`CLM-`, Arabic مفقود/المفقود/
  مفقودات/المفقودات/مكتب المفقودات/معثور/المعثورات). Exceptions are the exact `*.md` files
  enumerated in FR-026 — no directory prefixes. The gate script is exempt only inside its
  marked pattern-literal region. Spec 003 vocabulary stays unflagged (FR-027): its package
  files are exact-file exceptions and handover/checklist-item wording matches no pattern.
- **Subtitle / deploy coupling (FR-022)**: Arabic «منظومة الصيانة والمتابعة اليومية», English
  "Maintenance & Daily Follow-up System" — fixed in the spec. Both land WITH spec 003. If 002
  ships alone: "CampusCare" with a maintenance-only descriptor at most; login/brand, browser
  title/meta, README/product docs and package descriptions must not promise daily follow-up.
  Docs inventory is FR-021's list, incl. `arabic_i18n_plan.md` banner-archived.
- **Dashboard composition (FR-032)**: student Row 1 becomes two maintenance cards (Report
  issue; My requests) in `lg:grid-cols-2`, stacked on mobile; Row 2 tracker 8/4 + updates
  rail unchanged in shape. Admin Row 1 two domain monitors `lg:grid-cols-2`; building chart
  single maintenance series; governance ledgers without the Lost & Found audit filter. AI
  InsightsPanel keeps header-drawer placement (admin/manager), maintenance-only content,
  existing empty/fallback states. No replacement panels invented beyond this shape.
- **Test inventory floor (FR-025)**: baseline recorded before deletion (research R9): 20
  suites at main @ `9ce3067`; wholly-Lost-&-Found suites deleted entire: `public-items`
  (10 tests), `item-claim.sm` (10), `matching` (9), `projection` (3). Every other suite is
  pruned case-by-case and the post-conversion name diff must show zero non-Lost-&-Found test
  names lost. New tests added by 002: `authenticate` role-membership (FR-007 routes),
  conversion-script behavior (archive refusal/resume/checksums/abort/image disposition),
  gate reintroduction failure.
- **Sequencing vs spec 003**: 002 implements and gates first. Shared-file collision points with
  003 (edit 002 first, then 003 builds on result): `config/constants.ts` (roles),
  `counter.service.ts` (prefixes), `routes.ts`, `meta.service.ts`, `dashboard.service.ts`,
  `seed.ts`/`demoData.ts`, client `types/auth.ts`, `navigation.ts`, `router.tsx`, i18n locales,
  `notificationLocalization.ts`, activity-log filter lists, subtitle/branding surfaces (003
  adds the subtitle).

## Complexity Tracking

No violations. Section intentionally empty.

## Analyze amendments (2026-12-10)

Normative over earlier plan text.

- **Slice order (replaces Key Design removal order; compile-green honestly stated)**:
  (0) FR-025 test-name inventory recorded; (1) shared-surface pruning that compiles against
  the still-present module (dashboard aggregates incl. AI stats fields, AI prompt/stats +
  `AI_INSIGHTS_PROMPT_VERSION` bump, meta, notification localization, counter prefixes,
  activity-log actor-snapshot model+rendering incl. dashboard `recentActivity` and
  `AdminGovernanceLedgers`/`ActivityLogsPage`/`types/activityLogs.ts`); (2) seed/demoData
  maintenance-only; (3) client feature/routes/nav/shared (`AppShell`, `StatusBadge`,
  `NotificationBell`, `DashboardPage`, `roleOverview`, `AdminCharts`, `AdminSummaryGrid`,
  `StudentDashboard`, `StudentSummaryGrid`, `studentHelpers`, `LoginPage`, `BrandMark`,
  `features/ai/InsightsPanel`+`InsightSections`, `types/{auth,meta,dashboard,insights,activityLogs}`,
  `lib/labels.ts`, i18n ar+en atomically, FR-032 composition); (4) server constants shrink +
  module/state-machines/matching-config/routes deletion + `authenticate` AND `login()` role
  checks + server tests pruned **in the same slice** (server typecheck includes tests);
  (5) docs/branding/banners (002-alone subtitle state; exact strings in research amendment);
  (6) zero-trace gate script + tests, wiring into root `test`/`build` **last** (earlier wiring
  makes every intermediate commit red by design); (7) maintenance-mode mechanism + conversion
  script + its tests. Per-slice gate: typecheck (server+client) + relevant tests; zero-trace
  gate only from slice 6. Slices are horizontal deletion layers — a recorded deviation from
  constitution IX vertical slices, justified because the feature is removal of a module whose
  surfaces are interwoven; intermediate states are not deployable and must not ship.
- **Conversion runtime**: operator runs from a repo checkout on their own machine
  (`npm run convert:maintenance-only -w server`, tsx source; archive written locally there).
  `server/tsconfig.json` build excludes `src/migrations/` so the script is not in the
  production bundle. `ARCHIVE_PASSPHRASE` is read from environment only, never CLI, never
  logged. Root `test`/`build` carry the gate; workspace deploy builds (Railway/Vercel) do not
  re-run it — recorded limitation, gate evidence comes from root scripts in CI/local.
- **Maintenance mode**: `MAINTENANCE_MODE` env (Zod-validated, default false); middleware
  after `authenticate` refuses non-GET writes with 503 `MAINTENANCE_MODE` (health + auth/me
  reads allowed); `GET /health` returns `{status, maintenance}`; client banner on login +
  shell when flag true. Slice 7, tested.
- **Archive format (pinned)**: per-file AES-256-GCM, key = scrypt(passphrase, random 16-byte
  salt, N=32768,r=8,p=1, 32-byte key); salt+IV+tag stored in file header; manifest itself
  encrypted (`manifest.json.enc`); outside the encryption only `README.txt` (decrypt
  instructions, format version, created-at — no counts/custodian/inventory). Canonical JSON
  for record checksums: keys sorted recursively, ObjectId→`{"$oid":hex}`, Date→`{"$date":ISO}`,
  Binary→`{"$binary":base64}`, undefined omitted. Decrypt-and-verify acceptance test required.
  Conversion Mongo steps (snapshot backfill + deletes) run in one transaction where the
  deployment supports it; drops remain sequenced after commit; every step idempotent on resume.

## Owner amendment (2026-12-10): design refresh + per-phase live-test gate

Normative over earlier plan text. Implementation lands in Phase 5 (client);
the live-test gate applies to every phase from Phase 3 onward.

**References studied**: Lost & Found shell in `~/workspace/campuscare-lostfound`
(`TopNavbar`, `NavDrawer`, `MobileBottomNav`, `HomeHero`, `AppShell` — navy
navbar/hero continuity, drawer, gold-active bottom bar with raised centre
action) and **Dorak** in `~/workspace/volunteering-check` branch
`phase5-student-home-i-overlay` @ `3809a76` (`StudentHomeHero`,
`HomeJourneyLine`, `Navbar` gold underline, `MobileBottomNav`,
`NotificationsBell` rose badge; `final5/` presentation screenshots — focal
live hero, progress line, wide rich rows, real-photo covers). Borrow structure
and aliveness only; no content, branding or Lost & Found surface is copied.

**Design system (Phase 5)**: CampusCare maintenance identity — Cairo, navy
(`#04143b` family) + gold (`#d4af37` family), calm official surfaces, one
status+category colour scale reused by badges/rows/charts (no per-card
coloured top strips, no KPI-strip AI slop), generous radius/shadow in the
iPhone-like premium register, transform/opacity motion only (150–250 ms,
`prefers-reduced-motion` disables), skeleton loading shapes, bundled/robust
font loading, RTL/LTR parity via logical properties.

**Shell/dashboard shape**: top navbar (gold-underlined active link, ghost bell
+ rose unread badge, user chip) over a navy hero zone; drawer for overflow;
role focal hero from real payload data (student report/track, technician
next/overdue job, manager critical/overdue queue, admin health/overdue/
preventive-due); journey/progress line for request lifecycle; wide rich
rows/cards for requests/work orders/technicians, tables only for genuinely
tabular admin data; mobile bottom bar per role with raised centre action and
safe-area padding. FR-032 section composition is unchanged — refresh changes
presentation, not which data exists. No new heavy dependencies.

**Per-phase live-test gate (FR-037)**: seeded real stack (memory Mongo +
API + Vite), walk every reachable surface per role at desktop + 390px, AR +
EN spot pass; record console/page/network errors, overflow/truncation/
alignment/empty-section/RTL defects, per-page timings and an explicit
alive-vs-dead judgment against Dorak; fix within the owning phase and retest;
screenshots + report uncommitted under `test-artifacts/002/phase-N/`.
Server/docs-only phases boot + smoke affected routes/roles. Phase 3 evidence
(66 pages, retro-covering Phases 1–2 surfaces) is recorded in
`checklists/test-inventory.md`; its known-dead list (student dashboard crash,
admin NaN monitor card, Lost & Found nav/login text, external-font failure)
is Phase 5's starting defect list.
