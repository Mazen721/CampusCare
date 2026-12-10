# Feature Specification: Maintenance-Only Conversion (Complete Lost & Found Removal)

**Feature Branch**: `002-maintenance-only` (spec 003 lives on the same branch for now)

**Created**: 2026-12-10

**Status**: Clarified + Goldfish-remediated 2026-12-10 — ready for Tasks

**Input**: User description: "CampusCare becomes a maintenance-only system. Remove the Lost &
Found system completely — no trace of it left in the system. The daily checklist module is a
separate feature (spec 003)."

## Context and Audit Baseline

CampusCare today is bilingual (Arabic/English) with five roles: Student/Employee
(`STUDENT_EMPLOYEE`), Maintenance Manager (`MAINTENANCE_MANAGER`), Technician (`TECHNICIAN`),
Lost & Found Officer (`LOST_FOUND_OFFICER`), Super Admin (`SUPER_ADMIN`). A code audit on
2026-12-10 (main @ `9ce3067`) found the Lost & Found footprint in 77 source files, including:

- Client: the whole `lost-found` feature (items, claims, matches pages), an Officer dashboard
  (charts, summary grid, triage ledgers), navigation, router entries, shared components
  (AppShell, NotificationBell, StatusBadge), dashboard/AI panels, auth demo-login roles,
  ~98 Arabic and ~109 English i18n lines, and Lost & Found type definitions.
- Server: the whole `lost-found` module (items, claims, matches), item/claim state machines,
  matching configuration, role/category/status constants, reference-data (meta) fields,
  dashboard aggregates, AI maintenance-insights references, notification localization,
  seed/demo data, and routes under `/lost-found/*`.
- Tests: matching, item/claim state-machine, projection and public-items suites are entirely
  Lost & Found; several integration and i18n suites contain Lost & Found cases.
- Docs describing the current product: README, MASTER_SPEC.md, client PRODUCT.md/DESIGN.md,
  page title/branding text.

This feature removes all of it while leaving every maintenance capability behaviorally
unchanged. It adds no new user-facing capability; spec 003 builds the checklist on the cleaned
system.

### What counts as a "trace" vs. history

- **Trace (must be removed)**: anything a user, operator or developer of the *current* product
  can encounter — UI pages, navigation, wording in either language, roles, API routes and
  reference data, seed/demo accounts and data, dashboard/AI/notification/activity-log surfaces,
  tests, and documentation that describes the current product.
- **History (may remain, explicitly)**: git history; `specs/001-campuscare-platform/` as the
  archived record of the original build; this spec (002), the spec 003 package, and the
  constitution, which necessarily name what was removed. MASTER_SPEC.md, SPECKIT_PROMPTS.md and
  arabic_i18n_plan.md are archived with a superseded banner (Clarify Q5, FR-024) and are named
  gate exceptions. The exact exception files are enumerated in FR-026 — there is no
  directory-wide exemption.
- **Supervisor-facing claim (binding wording)**: «no trace in the running system and
  current-product docs; archived history retained and marked». Nobody may present this feature
  as "every mention erased everywhere": archived history (git, specs/001–003 packages, the
  banner-archived documents, the constitution) and the exported data archive deliberately
  retain the record, marked as history.
- The word "handover" alone is **not** a Lost & Found trace: spec 003 uses handover minutes
  (محضر استلام وتسلم) for the CCTV room. Verification gates (FR-026) therefore target Lost &
  Found identifiers, not generic words like "item" or "handover" in unrelated senses — but
  "officer", "claims" and "matches" as standalone words **are** gate patterns (FR-026), because
  in this codebase they only ever named the removed module.

## Clarifications

### Session 2026-12-10

Product owner approved all recommendations:

- Q1 (FR-010): Existing Lost & Found Officer accounts are DELETED outright.
- Q2 (FR-014): Existing Lost & Found data is exported/archived OUTSIDE the system first, then
  dropped.
- Q3 (FR-020): CampusCare STAYS bilingual Arabic/English; printed reports remain official Arabic
  regardless.
- Q4 (FR-022): Name stays "CampusCare" WITH maintenance subtitle/tagline
  «منظومة الصيانة والمتابعة اليومية».
- Q5 (FR-024): MASTER_SPEC.md and SPECKIT_PROMPTS.md are archived as history with a superseded
  banner (specs/001 stays archived either way).

### Goldfish remediation session 2026-12-10

Two zero-context reviewers attacked spec + plan; the owner approved fixing all findings.
Binding decisions recorded here and distributed into the FRs below (not plan-only):

- **Archive safety (FR-028)**: the conversion refuses a non-empty archive directory and always
  writes a fresh timestamped subdirectory — it never overwrites an earlier archive. A
  partial-failure resume validates against the ORIGINAL manifest and never re-exports over it.
  Completeness is proven per record (JSON parse of every exported line + record-level
  checksums), not by counts alone. Export is raw-driver, includes `select: false` fields
  (e.g. `privateIdentificationDetails`), excludes `passwordHash`, and the archive is encrypted
  at rest, `0600`, with a named custodian and a retention/deletion date recorded in the
  manifest.
- **Binding runbook order (FR-029)**: maintenance window / write-freeze → backup + verified
  restore point → deploy new code → convert → smoke checks → reopen. The script refuses
  `--apply` without a backup-confirmation flag recording the backup location. What signed-in
  users see during the window and the rollback path are specified, not improvised.
- **Images decided inside conversion (FR-030)**: Cloudinary assets and local `/uploads` files
  are inventoried in the manifest; an owner-signed delete-vs-retain decision is recorded in the
  runbook/manifest and executed + verified as a conversion step — never an optional follow-up.
- **Authentication (FR-007)**: `authenticate` rejects any user whose role is not in the current
  `ROLES` tuple. Deleting Officer documents alone does NOT suffice, because new code deploys
  before conversion runs (FR-029) and Officer documents still exist in that window; today
  `authenticate` does not validate role at all (verified in code).
- **Referential disposition (FR-031)**: notifications addressed TO an Officer (any type) are
  exported then deleted; activity logs about Lost & Found entities are exported/deleted, but
  maintenance actions performed BY an Officer actor are KEPT with an actor name/role snapshot
  so the audit trail survives (FR-018). `--apply` aborts if maintenance records reference
  Officer users (requester/reviewer/assignee/creator) until the owner decides their fate.
- **Zero-trace gate (FR-026)**: patterns extended (word-boundary `officer`, `claims`,
  `matches`, `HANDOVER_COMPLETED`, `CLAIM_APPROVED` and all `CLAIM_*`/`MATCH_*`/`ITEM_*` types,
  `LF-`/`CLM-` prefixes, Arabic مفقود/المفقود/مكتب المفقودات/المفقودات and معثور/المعثورات);
  scope is file contents AND filenames, tracked AND untracked-not-ignored files; exceptions are
  exact named `*.md` files only, enumerated in FR-026; the gate script is exempt only for its
  pattern literals, not as a whole file; the gate is wired into the root test and build scripts
  so User Story 6 scenario 2 is actually implemented. Spec 003 vocabulary (handover minutes,
  checklist "items") stays unflagged (FR-027).
- **Preservation made testable (FR-018/FR-025)**: FR-018 is an enumerated list of preserved
  behaviors with named tests; the pre-conversion maintenance test inventory is recorded as a
  coverage floor (every non-Lost-&-Found test survives by name); dashboard/meta shape changes
  are explicitly excluded from "identical"; AI output is nondeterministic, so acceptance is
  fallback + shape + no-Lost-&-Found-content assertions, never exact prose.
- **Dashboard composition defined (FR-032)**: post-removal student/admin dashboard layout
  (desktop + mobile) and the AI insights space have an acceptance shape — no empty sections.
- **Deploy coupling (FR-022)**: the subtitle «منظومة الصيانة والمتابعة اليومية» /
  "Maintenance & Daily Follow-up System" lands WITH spec 003. If 002 ships alone, it keeps the
  CampusCare name WITHOUT the daily-follow-up promise. The English subtitle is fixed here in
  FR-022 itself. The current-product docs inventory is completed in FR-021/FR-022
  (arabic_i18n_plan.md, package.json descriptions, index.html, login/brand surfaces).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - No Lost & Found anywhere a user can see (Priority: P1)

A student, employee, technician, manager or admin signs in and uses CampusCare. Every screen,
menu, dashboard, notification and text they can reach is about maintenance only. There is no
Lost & Found page, link, card, badge, filter, category or sentence in Arabic or English.

**Why this priority**: This is the product owner's explicit requirement ("no trace left") and
the precondition for presenting CampusCare as the maintenance system.

**Independent Test**: Sign in as each remaining role (seeded accounts), walk every navigation
entry and dashboard, and search the rendered UI text in both languages for Lost & Found terms;
also open old Lost & Found URLs directly.

**Acceptance Scenarios**:

1. **Given** any remaining role is signed in, **When** they view navigation, dashboard and
   profile areas, **Then** no Lost & Found entry, card, statistic or wording appears.
2. **Given** a signed-in user, **When** they open a former Lost & Found URL directly, **Then**
   they get the standard not-found experience, not a Lost & Found page or a broken screen.
3. **Given** the login page with demo mode enabled, **When** it renders, **Then** demo sign-in
   offers only the four remaining roles and no Lost & Found wording.
4. **Given** either UI language, **When** any page renders, **Then** no string mentions lost or
   found items, claims, matches or handovers of found property.
5. **Given** the student and admin dashboards after removal, **When** they render on desktop
   and mobile, **Then** they match the composition in FR-032 with no empty section, orphaned
   grid slot or dead card.

---

### User Story 2 - Maintenance works exactly as before (Priority: P1)

All existing maintenance journeys keep working unchanged: a student/employee submits and tracks
a request, the manager reviews/approves/rejects/reopens, work orders are assigned to
technicians and completed, preventive plans generate work orders, calendar, feedback,
technician management, locations, users, notifications, activity logs, dashboards and both AI
features behave as they did before the removal — subject to the enumerated scope and explicit
exclusions in FR-018 (dashboard/meta payload shape changes; AI prose nondeterminism).

**Why this priority**: Removal must not regress the product that remains; this is the safety
net for the whole conversion.

**Independent Test**: Run the full existing maintenance test coverage (updated only to drop
Lost & Found cases, verified against the FR-025 inventory floor) and manually walk the
request → approval → work order → completion → feedback journey with seeded accounts.

**Acceptance Scenarios**:

1. **Given** seeded accounts, **When** the full maintenance journey is performed, **Then** every
   step succeeds with the same statuses, notifications and dashboard effects as before.
2. **Given** the automated test suite, **When** it runs, **Then** all remaining tests pass, no
   test depends on Lost & Found code, data or roles, and every pre-conversion non-Lost-&-Found
   test name from the FR-025 inventory is still present and passing.
3. **Given** preventive plans, calendar and AI features, **When** used, **Then** they behave as
   before; AI acceptance is shape + fallback + zero Lost & Found content, not identical prose.

---

### User Story 3 - The Officer role ceases to exist (Priority: P1)

The system has exactly four roles. Nobody can be created, seeded, demo-signed-in or authorized
as a Lost & Found Officer, and pre-existing Officer accounts are dealt with explicitly rather
than left as unusable orphans.

**Why this priority**: A leftover role is the most visible trace and a security/authorization
liability (accounts with a role the UI no longer understands).

**Independent Test**: Inspect role lists everywhere they surface (user management, demo login,
reference data); attempt sign-in with a pre-existing Officer account; attempt to create a user
with the removed role; present a pre-conversion Officer token to authenticated-only routes
both before conversion (new code, Officer document still present) and after it.

**Acceptance Scenarios**:

1. **Given** an admin managing users, **When** they create or edit a user, **Then** only the
   four remaining roles are offered and the removed role is rejected if submitted directly.
2. **Given** a database containing a pre-existing Officer account, **When** the conversion is
   applied, **Then** the account is deleted outright (FR-010) and cannot sign in.
3. **Given** reference data served to clients, **When** it is fetched, **Then** it contains no
   Officer role, Lost & Found categories, or item/claim/match statuses.
4. **Given** new code deployed but conversion not yet run (Officer document still in the
   database) and a still-valid pre-conversion Officer token, **When** it is presented to
   authenticated-only routes (`/meta`, `/locations`, `/notifications`, `/auth/me`,
   `/dashboard`), **Then** every one refuses with 401 — never 200, never 500 (FR-007).

---

### User Story 4 - API and stored data carry no Lost & Found (Priority: P2)

Former Lost & Found endpoints no longer exist, shared surfaces (dashboard aggregates,
notifications, activity logs, AI insights) return maintenance-only data, and stored Lost &
Found records are disposed of per the clarified decision instead of lingering invisibly.

**Why this priority**: "No trace" includes the backend and the database an operator inspects,
not only the screens.

**Independent Test**: Call every former Lost & Found endpoint; fetch dashboard, notifications,
activity logs and AI insights; inspect the database collections after conversion and after a
fresh seed; inspect the archive manifest and image inventory.

**Acceptance Scenarios**:

1. **Given** any authenticated role, **When** a former `/lost-found/*` endpoint is called,
   **Then** the response is the standard not-found response and no Lost & Found data is returned.
2. **Given** historical notifications or activity-log entries that referenced Lost & Found,
   **When** notifications/logs are listed, **Then** they render without broken links, missing
   labels or Lost & Found wording, because they were exported/archived outside the system and
   then dropped (FR-014) — except kept maintenance audit entries by a former Officer actor,
   which render from their actor snapshot (FR-031).
3. **Given** a fresh seed, **When** it completes, **Then** it creates only maintenance accounts
   and data; no Officer account, items, claims or matches exist.
4. **Given** a conversion run, **When** it finishes, **Then** the archive is complete and
   verifiable per FR-028 (record-level checksums, encryption, custodian, retention date) and
   every inventoried image has been deleted or retained exactly per the recorded owner
   decision (FR-030).

---

### User Story 5 - Current-product documentation describes maintenance only (Priority: P2)

A reader of the README, product/design docs and page metadata learns that CampusCare is the
maintenance system. Archived historical documents, if kept, are clearly marked superseded so
nobody mistakes them for the current product.

**Why this priority**: The supervisor reads documents, not code; stale docs would contradict
the delivered system.

**Independent Test**: Read every document in the FR-021 inventory end to end and the browser
title/meta; check any retained historical document for a superseded banner.

**Acceptance Scenarios**:

1. **Given** the README and product docs, **When** read end to end, **Then** they describe a
   maintenance-only system with four roles and no Lost & Found capability.
2. **Given** a retained historical document, **When** opened, **Then** its first screen states
   it is superseded/archived and names the governing specs.
3. **Given** 002 deployed without 003, **When** any titled surface renders, **Then** it shows
   "CampusCare" without the daily-follow-up subtitle; the subtitle appears only once 003 lands
   (FR-022).

---

### User Story 6 - Zero-trace is verifiable, not asserted (Priority: P3)

A reviewer can run a defined, repeatable check that proves no Lost & Found trace remains
outside the explicit history exceptions, instead of trusting a claim. The claim it proves is
the binding supervisor wording: «no trace in the running system and current-product docs;
archived history retained and marked».

**Why this priority**: The requirement is absolute ("no trace"); it needs an objective gate
that also protects against regressions in spec 003 and later work.

**Independent Test**: Run the gate defined in FR-026 on the converted tree and confirm zero
hits outside the exception list; deliberately reintroduce a term in a scratch copy (including
in an untracked file and in a filename) and confirm the gate catches it; confirm root
`npm test` and `npm run build` both run the gate.

**Acceptance Scenarios**:

1. **Given** the converted codebase, **When** the zero-trace gate runs, **Then** it reports
   zero Lost & Found identifiers outside the documented exceptions.
2. **Given** a future change reintroducing a Lost & Found term, **When** the root test or
   build script runs, **Then** it fails because the gate is wired into both (FR-026).

---

### Edge Cases

- A user with a bookmarked Lost & Found URL, or a notification deep-linking to one, lands on a
  clean not-found page — never a crash or a half-rendered screen.
- A still-valid session token issued to an Officer account before conversion must not grant any
  access after conversion — nor in the deploy-before-convert window while the Officer document
  still exists (FR-007, FR-029).
- Shared components (status badges, notification bell, navigation, dashboards) must not break
  or show empty Lost & Found sections for any role, including the student dashboard which
  previously mixed both modules (composition: FR-032).
- AI Maintenance Insights previously ingested/mentioned Lost & Found data; with that data gone
  it must still produce valid maintenance-only output and its fallback must still work. Its
  prose is nondeterministic and is never compared verbatim (FR-018).
- Activity-log filters and notification type lists must not offer Lost & Found entity types.
- Seed/demo data volume changes must not break demo sign-in for the four remaining roles.
- Generic English words ("found", "item", "handover") in unrelated maintenance/checklist text
  are not traces; the gate must not force mangling legitimate wording. "officer", "claims" and
  "matches" are not generic in this codebase and ARE gate patterns (FR-026/FR-027).
- Removing i18n keys must not leave raw keys rendered in either language.
- Conversion interrupted halfway (export done, deletes partial; or a delete step failed) must be
  resumable against the original manifest without re-exporting over it, and must never leave a
  half-deleted state that a re-run "fixes" by exporting the remainder as if it were the whole
  (FR-028).
- An archive directory that already contains anything is refused, never merged into or
  overwritten (FR-028).
- Maintenance records referencing an Officer user abort `--apply` — the script never silently
  deletes, reassigns or orphans them (FR-031).
- Image deletion failing for some assets (Cloudinary error, missing local file) leaves the
  conversion explicitly incomplete with the failures listed, not silently "done" (FR-030).

## Requirements *(mandatory)*

### Functional Requirements

**User-facing removal**

- **FR-001**: System MUST NOT present any Lost & Found page, route, navigation entry, dashboard
  card/statistic, filter, category or wording to any role, in Arabic or English.
- **FR-002**: Former Lost & Found client URLs MUST resolve to the standard not-found experience
  for signed-in and signed-out visitors alike.
- **FR-003**: The Officer dashboard and all Lost & Found client surfaces (items, claims,
  matches, handovers of found property) MUST be deleted, not hidden or feature-flagged.
- **FR-004**: Shared UI (shell, navigation, notification bell, status badges, student/admin
  dashboards, AI panels, login page) MUST contain no Lost & Found elements, empty sections or
  dead links after removal; the student/admin dashboard and AI-panel composition MUST match
  FR-032.
- **FR-005**: All Lost & Found translation strings MUST be removed from both locales, with no
  raw i18n keys rendered anywhere.

**Roles and accounts**

- **FR-006**: The role set MUST be exactly: Student/Employee, Maintenance Manager, Technician,
  Super Admin. The Lost & Found Officer role MUST NOT be assignable, seedable or
  demo-sign-in-able.
- **FR-007**: Authorization MUST refuse the removed role everywhere, including direct API calls
  and previously issued session tokens. Concretely, `authenticate` MUST reject (401) any
  authenticated user whose stored role is not a member of the current `ROLES` tuple — deleting
  Officer documents alone is NOT sufficient, because the runbook (FR-029) deploys new code
  before conversion, leaving a window where Officer documents still exist. A test MUST present
  a pre-conversion Officer token (Officer document still present, role removed from `ROLES`) to
  authenticated-only routes — at minimum `/meta`, `/locations`, `/notifications`, `/auth/me`,
  `/dashboard` — and assert every one refuses (401, never 500); the same token MUST also refuse
  after conversion (document deleted).
- **FR-008**: User management MUST offer only the four remaining roles.
- **FR-009**: Demo sign-in (when demo mode is enabled) MUST offer only the four remaining
  roles, each landing on a working maintenance dashboard.
- **FR-010**: Pre-existing Officer accounts in an existing database MUST be **deleted outright**
  by an explicit, documented conversion step (Clarify Q1) — not deactivated, not converted to
  another role — subject to the referential disposition and abort rule in FR-031. A previously
  issued session token for a deleted account MUST grant no access (FR-007).

**API, data and shared services**

- **FR-011**: All `/lost-found/*` API routes MUST be removed and return the standard not-found
  response; no endpoint may return Lost & Found data.
- **FR-012**: Reference data served to clients MUST NOT include Lost & Found categories,
  item/claim/match statuses, report types or the Officer role.
- **FR-013**: Dashboard aggregates, AI Work Order summary and AI Maintenance Insights MUST be
  computed from maintenance data only and MUST NOT mention Lost & Found.
- **FR-014**: Stored Lost & Found records (items, claims, matches), Officer user documents,
  `LF`/`CLM` counters, and historical notifications/activity-log entries disposed of by FR-031
  MUST be **exported/archived outside the system first, then dropped** (Clarify Q2), by the
  explicit, documented conversion step governed by FR-028 (archive safety/contents), FR-029
  (runbook order) and FR-030 (images). Keeping them stored-but-invisible is forbidden; dropping
  without the prior verified export is forbidden. The cached AI insight content MUST be purged
  in the same step (regenerable; may contain Lost & Found prose).
- **FR-015**: Notification and activity-log type/filter lists MUST NOT offer Lost & Found
  types. Historical Lost & Found entries do not survive in-system (FR-014/FR-031 export then
  drop them), so no listing may render a Lost & Found entry, label or deep link. Sole
  exception: kept maintenance audit entries whose actor was an Officer render the historical
  actor name/role from their snapshot (FR-031) — audit history, not a current role, filter
  value or navigation surface.
- **FR-016**: The seed MUST create only maintenance accounts and data (four roles; no items,
  claims or matches) and MUST still refuse to run in production as before.
- **FR-017**: Matching logic, item/claim state machines and their configuration MUST be deleted
  from the server; no dead code paths may remain.

**Maintenance preservation**

- **FR-018**: Every pre-existing maintenance capability MUST keep its current behavior. This is
  enumerated, with the named test coverage that proves each item (FR-025 inventory floor):
  (a) maintenance requests and their state machine — `request.sm.test.ts` + request journeys in
  the day1–day6 integration suites; (b) work orders and their state machine —
  `workOrder.sm.test.ts` + assignment/completion journeys; (c) preventive plans, recurrence and
  work-order generation — `recurrence.test.ts` + preventive journeys; (d) calendar; (e) service
  feedback; (f) technician management; (g) locations; (h) users and role management for the
  four remaining roles; (i) notifications for maintenance events, incl. Arabic/English
  localization — maintenance cases of `notification-localization.test.ts`; (j) activity logs,
  including the preserved audit history of FR-031; (k) role dashboards' maintenance content
  (composition per FR-032); (l) both AI features with fallbacks — `ai-cache-migration.test.ts`
  plus fallback/shape assertions; (m) auth, demo-login gating — `demo-off.test.ts`; (n) i18n
  and date/locale behavior — `i18n-phase5/7/8.test.ts`, `dateLocale.test.ts`.
  Explicitly **excluded** from "identical": dashboard and `/meta` payload *shape* (Lost & Found
  fields, the Officer payload and the removed role disappear — contracts/api.md), student/admin
  dashboard composition (FR-032), and AI-generated prose, which is nondeterministic: AI
  acceptance is response shape + working fallback + zero Lost & Found content in inputs and
  outputs, never verbatim text equality.
- **FR-019**: Permission boundaries among the four remaining roles MUST be unchanged.
- **FR-020**: CampusCare MUST **stay bilingual Arabic/English** after the conversion
  (Clarify Q3) — it does not become Arabic-only. Printed reports (spec 003) remain official
  Arabic layout regardless of UI language.

**Documentation and branding**

- **FR-021**: Every current-product document MUST describe a maintenance-only system with four
  roles. The complete inventory (no implementer discovery): `README.md`, `client/PRODUCT.md`,
  `client/DESIGN.md`, `client/index.html` (browser title + metadata), the `description` fields
  of root, `server/` and `client/` `package.json`, and the login/brand surfaces (login page,
  shell/BrandMark). `arabic_i18n_plan.md` is NOT current-product documentation: it is archived
  with a superseded banner like the FR-024 documents and named as a gate exception.
- **FR-022**: The product name MUST stay **"CampusCare"**. The end-state subtitle/tagline is
  «منظومة الصيانة والمتابعة اليومية» in Arabic and **"Maintenance & Daily Follow-up System"**
  in English (Clarify Q4; English wording fixed here, not left to implementers). **Deploy
  coupling**: the subtitle promises daily follow-up, which is spec 003's capability, so it
  lands WITH spec 003. If 002 ships alone, every titled surface (login, shell/brand, browser
  title/metadata, README and product docs, package descriptions) shows "CampusCare" WITHOUT
  the daily-follow-up subtitle — a maintenance-only descriptor may be used, but nothing may
  promise daily follow-up before 003 exists.
- **FR-023**: The constitution (v2.0.0) already supersedes MASTER_SPEC.md's Lost & Found
  sections; no document may present those sections as current requirements.
- **FR-024**: MASTER_SPEC.md and SPECKIT_PROMPTS.md MUST be **kept as archived history with a
  superseded banner** at the top naming the governing specs (Clarify Q5) — not rewritten, not
  deleted. `arabic_i18n_plan.md` gets the same banner treatment (FR-021).
  `specs/001-campuscare-platform/` likewise stays archived. These archived documents are named
  exceptions to the zero-trace gate (FR-026).

**Tests and verification**

- **FR-025**: Lost & Found test suites MUST be deleted and Lost & Found cases removed from
  shared suites; the remaining suite MUST pass in full, and server+client MUST compile with
  zero TypeScript errors. **Coverage floor**: before any test is deleted, the pre-conversion
  inventory of every test name is recorded (baseline at main @ `9ce3067`: 20 suites; the four
  wholly-Lost-&-Found suites `public-items`, `item-claim.sm`, `matching`, `projection` are
  deleted entire; every other suite is pruned case-by-case). After conversion, a name-level
  diff MUST prove every removed test name was a Lost & Found case and **every non-Lost-&-Found
  test survives by name** and passes; a silently dropped maintenance test is a failure, not a
  cleanup. The recorded baseline counts are in plan.md/research.md.
- **FR-026**: A repeatable zero-trace gate MUST exist (script or test) and MUST be wired into
  the root `test` and `build` scripts so a reintroduced term fails both (User Story 6
  scenario 2). Scope: file **contents and filenames**, across **tracked and
  untracked-not-ignored** files (i.e. `git ls-files --cached --others --exclude-standard`
  semantics; ignored build output/`node_modules` excluded). Patterns (case-insensitive unless
  noted): `lost-found`, `lostFound`, `LostFound`, `LOST_FOUND`, "Lost & Found",
  "Lost and Found", word-boundary `officer` (covers `officer`/`Officer`/`OFFICER` as a word;
  plus the identifiers `OfficerDashboard`/`officerDashboard`), word-boundary `claims`,
  word-boundary `matches`, `HANDOVER_COMPLETED`, `CLAIM_APPROVED` and **all** `CLAIM_*`,
  `MATCH_*` and `ITEM_*` type/status strings, item/claim/match status vocabularies
  (e.g. `APPROVED_FOR_HANDOVER`, `privateIdentificationDetails`, `itemMatch`, `claimRequest`),
  the number prefixes `LF-` and `CLM-`, and the Arabic terms مفقود, المفقود, مفقودات,
  المفقودات, مكتب المفقودات, معثور, المعثورات (Arabic matched as substrings, since prefixes
  attach). Exceptions are **exact named `*.md` files only** — no directory exemptions:
  `MASTER_SPEC.md`, `SPECKIT_PROMPTS.md`, `arabic_i18n_plan.md`,
  `.specify/memory/constitution.md`,
  `specs/001-campuscare-platform/spec.md`, `specs/001-campuscare-platform/plan.md`,
  `specs/001-campuscare-platform/research.md`, `specs/001-campuscare-platform/data-model.md`,
  `specs/001-campuscare-platform/quickstart.md`, `specs/001-campuscare-platform/tasks.md`,
  `specs/001-campuscare-platform/contracts/api.md`,
  `specs/001-campuscare-platform/checklists/requirements.md`,
  `specs/002-maintenance-only/spec.md`, `specs/002-maintenance-only/plan.md`,
  `specs/002-maintenance-only/research.md`, `specs/002-maintenance-only/data-model.md`,
  `specs/002-maintenance-only/quickstart.md`, `specs/002-maintenance-only/contracts/api.md`,
  `specs/002-maintenance-only/checklists/requirements.md`,
  `specs/002-maintenance-only/checklists/conversion-safety.md`,
  `specs/003-daily-checklist/spec.md`, `specs/003-daily-checklist/plan.md`,
  `specs/003-daily-checklist/research.md`, `specs/003-daily-checklist/data-model.md`,
  `specs/003-daily-checklist/quickstart.md`, `specs/003-daily-checklist/contracts/api.md`,
  `specs/003-daily-checklist/checklists/requirements.md`,
  `specs/003-daily-checklist/checklists/checklist-operations.md`.
  The gate script itself is exempt **only for its pattern literals** (the marked
  pattern-definition region); any other hit inside the script, and its filename, are scanned
  like everything else. A future spec package that must name Lost & Found is added to this
  list by amending this FR — never by a silent allowlist entry in the script.
- **FR-027**: The gate MUST NOT flag spec 003's legitimate vocabulary (handover minutes
  محضر استلام وتسلم, device "items" in a checklist, generic "item"/"found"/"handover") —
  patterns target Lost & Found identifiers, not generic words. `officer`, `claims` and
  `matches` are deliberate exceptions to "generic": in this product they only ever named the
  removed module, so they are patterns (FR-026); if a future feature legitimately needs one,
  FR-026 is amended explicitly.

**Conversion safety (Goldfish remediation)**

- **FR-028**: Archive safety and contents. (a) The conversion MUST refuse a non-empty archive
  directory and MUST write into a fresh timestamped subdirectory; it MUST NEVER overwrite,
  merge into or supersede an earlier archive. (b) Export MUST use the raw driver (bypassing
  Mongoose schema projection) so `select: false` fields — including
  `privateIdentificationDetails` — are present in the archive; `passwordHash` MUST be excluded
  and its absence verified in the written files. (c) Completeness MUST be proven before any
  delete: every exported line JSON-parses, per-file counts match the live source sets, and
  **record-level checksums** (per-record SHA-256 over canonical JSON, listed in the manifest)
  match between the live records, the manifest and the re-read archive files — counts alone
  are not proof. (d) The archive MUST be encrypted at rest before the conversion is considered
  complete, files `0600` (directory `0700`), with a **named custodian** and a
  **retention/deletion date** recorded in the manifest; plaintext working files MUST NOT be
  left behind. (e) Resume after partial failure MUST validate against the ORIGINAL manifest
  and complete only the remaining steps; it MUST NEVER re-export over or supersede the original
  archive. If failure occurred before a verified manifest existed, nothing was deleted and the
  operator starts a new timestamped archive after investigating.
- **FR-029**: Binding conversion runbook order for any real database: **(1)** maintenance
  window / write-freeze → **(2)** backup taken and restore point verified → **(3)** deploy new
  code (still frozen) → **(4)** run conversion → **(5)** smoke checks → **(6)** reopen. The
  script MUST refuse `--apply` without a backup-confirmation flag that records the backup
  location/identifier into the manifest. During the window, signed-in users see a maintenance
  notice and the API refuses writes (sessions are preserved; nobody works against a
  half-converted system); on reopen, remaining-role sessions continue, Officer sessions get
  401 and land on login. **Rollback**: before conversion, redeploy the previous code and
  unfreeze; after conversion, restore the verified backup and redeploy the previous code (the
  export archive is a record, not a rollback mechanism; images deleted under FR-030 are not
  restored by a database restore — that consequence is part of the signed image decision).
- **FR-030**: Image disposition is decided and executed INSIDE the conversion. Every image
  referenced by exported records — Cloudinary assets (`publicId`/`url` on items and claim
  evidence) and local `/uploads` files — MUST be inventoried in the manifest. An
  **owner-signed decision** (delete vs retain with the archive, with name and date) MUST be
  recorded in the runbook and manifest before `--apply` proceeds; the script refuses `--apply`
  without it. The decision is then executed and verified as a conversion step: delete =
  Cloudinary destroy per asset + local file removal, each verified, failures listed and the
  conversion reported incomplete until resolved or explicitly accepted in writing; retain =
  assets kept and recorded as retained-with-archive, and local files moved out of the served
  uploads directory into archive custody. Either way, no Lost & Found file remains in the
  served local uploads directory. This is never an optional owner follow-up.
- **FR-031**: Referential disposition per class when Officer users are deleted:
  (a) notifications addressed TO an Officer user — **any type**, maintenance included — are
  exported then deleted (their only reader ceases to exist); notifications to other users that
  reference a Lost & Found entity are likewise exported then deleted.
  (b) Activity-log entries about Lost & Found entities (`LostFoundItem`, `ItemMatch`,
  `ClaimRequest`) are exported then deleted, whoever the actor was.
  (c) Activity-log entries about **maintenance** entities whose actor was an Officer are
  **KEPT**: before the user document is deleted, an actor name/role snapshot is written onto
  the entry and listings render from the snapshot, preserving the audit trail (FR-018).
  (d) If any maintenance record references an Officer user as requester, reviewer, assignee,
  creator or equivalent (maintenance requests, work orders, preventive plans, service
  feedback, locations), `--apply` MUST **abort** and report the references; conversion
  proceeds only after an owner decision on those records is recorded. The script never
  silently deletes, reassigns or orphans them.
- **FR-032**: Post-removal dashboard composition (acceptance shape; no empty sections):
  **Student/Employee** — Row 1: exactly two maintenance action cards (Report a maintenance
  issue, primary; My requests with active-request count) in a 2-column grid on desktop
  (`lg`), stacked full-width on mobile — the two deleted Lost & Found cards leave no third
  slot and no replacement panel is invented. Row 2 unchanged in shape: request tracker panel
  (8/12) + recent-updates rail (4/12) on desktop, stacked tracker-then-updates on mobile.
  **Super Admin** — Row 1: two domain monitors (Identity & accounts; Maintenance operations)
  in a 2-column grid on desktop, stacked on mobile (the Lost & Found monitor is deleted, not
  blanked). Row 2: building-load chart with a single maintenance series (no Lost & Found
  series, legend entry or stacked segment) + role-governance panel. Row 3: governance ledgers
  with audit filters offering no Lost & Found filter. **AI insights** — the header-drawer
  InsightsPanel keeps its existing placement and trigger for admin/manager; its content is
  maintenance-only with the existing empty/fallback states; no section of it is left blank
  where Lost & Found content used to be. Manager and Technician dashboards are already
  maintenance-only and keep their current composition.

**Out of scope**: the daily checklist module (spec 003); any new maintenance feature; changing
maintenance workflows, statuses or permissions; renaming remaining roles; deployment changes
(other than the FR-029 conversion window mechanics).

### Key Entities *(include if feature involves data)*

- **User**: now exactly one of four roles; pre-existing Officer users are deleted (FR-010),
  with referential disposition per FR-031.
- **Maintenance Request / Work Order / Preventive Plan / Service Feedback / Location /
  Notification / Activity Log / AI Insight Cache / Counter**: unchanged entities, except:
  historical Lost & Found notifications/activity-log entries and notifications addressed to
  Officers are exported then dropped (FR-014/FR-031); kept maintenance activity-log entries by
  a former Officer actor gain an actor name/role snapshot (FR-031); `LF`/`CLM` counters are
  exported then deleted; the AI insight cache is purged.
- **Removed entities**: Lost/Found Item, Item Match, Claim (with embedded handover) — deleted
  from the model layer; stored records exported/archived outside the system, then dropped
  (FR-014/FR-028), including their images per FR-030.
- **Conversion archive** (outside the system): timestamped, encrypted export + manifest
  (counts, record-level checksums, backup location, image inventory + signed decision,
  custodian, retention/deletion date) per FR-028/FR-029/FR-030.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Zero-trace gate (FR-026) reports 0 hits outside the documented exceptions, over
  contents and filenames of tracked + untracked-not-ignored files; root `npm test` and
  `npm run build` both fail when a term is reintroduced.
- **SC-002**: 100% of former Lost & Found client URLs and API routes return the standard
  not-found response in automated checks.
- **SC-003**: Role lists in user management, demo login and reference data contain exactly the
  4 remaining roles; 0 ways exist to obtain Officer access, including pre-conversion tokens
  presented before conversion (Officer document present) and after it, on `/meta`,
  `/locations`, `/notifications`, `/auth/me` and `/dashboard` (FR-007 test).
- **SC-004**: Full remaining automated test suite passes with the FR-025 name-level inventory
  diff showing 0 non-Lost-&-Found tests lost; server and client compile with 0 TypeScript
  errors.
- **SC-005**: The seeded maintenance journey (submit → approve → assign → complete → feedback)
  passes end to end with dashboard numbers changing accordingly, identical in behavior to
  pre-conversion within FR-018's enumerated scope and exclusions.
- **SC-006**: A fresh seed creates 0 Officer accounts and 0 Lost & Found records; demo sign-in
  succeeds for all 4 remaining roles.
- **SC-007**: Manual walkthrough of every navigation entry for every role in both languages
  finds 0 Lost & Found mentions, empty sections or dead links; student/admin dashboards match
  FR-032 on desktop and mobile.
- **SC-008**: A conversion run against a database containing Lost & Found data produces a
  verified archive (FR-028: record-level checksums match live → manifest → re-read files;
  encrypted; custodian + retention date recorded), refuses to run without the backup flag and
  signed image decision, executes/verifies the image disposition, and leaves post-conversion
  counts at zero with kept maintenance audit entries rendering from actor snapshots.

## Assumptions

- Specs 002 and 003 live on branch `002-maintenance-only` for now; implementation order is 002
  first, then 003, so the checklist is built on the cleaned system. If 002 nevertheless ships
  alone, FR-022's subtitle coupling applies.
- `specs/001-campuscare-platform/` remains as archived history and is exempt from the
  zero-trace gate by exact-file exception (FR-026); it is not rewritten.
- Old Lost & Found URLs return not-found rather than redirecting; no redirect map is required.
- The live/production database, if any contains real Lost & Found data, is converted only via
  the FR-029 runbook (window → verified backup → deploy → convert → smoke → reopen), run
  deliberately by the owner — never automatically on deploy.
- Maintenance behavior reference remains MASTER_SPEC.md sections 5, 7, 8 (maintenance parts)
  until a later spec supersedes them.

## Analyze amendments (2026-12-10)

Normative: where this section conflicts with earlier text in this package, this section wins.

- **FR-026 gate scope/exceptions (amended)**: binary files (extension/NUL-detected) are skipped;
  vendored tooling (`.agents/`, `.opencode/`, `.specify/templates|scripts|integrations|workflows/`)
  is out of scope as non-product. Exact-file exceptions additionally include
  `specs/002-maintenance-only/tasks.md`, `specs/003-daily-checklist/tasks.md`,
  `specs/002-maintenance-only/checklists/test-inventory.md`,
  `server/src/migrations/convert-maintenance-only.ts` and
  `server/tests/integration/convert-maintenance-only.test.ts` (operator tooling that must name
  what it removes; obfuscating strings to dodge the gate is forbidden). The supervisor-facing
  claim is: «no trace in the running system and current-product docs; archived history and the
  owner-run conversion tooling retained and marked». Patterns additionally include: `officer`
  as identifier substring (covers `OfficerCharts`, `officerTriageTitle`), `Claim[A-Z]`,
  `Match[A-Z]`, `matching.config`, `claim.sm`, `item-claim`, Arabic مطالب/المطالبات and
  تطابق/التطابقات; `LF-`/`CLM-` are case-sensitive with a non-letter left boundary (so
  "self-service" never flags). Exact regexes are pinned in research R3 amendment.
- **FR-002 (amended)**: signed-in former URLs → standard NotFound; signed-out → login redirect
  (existing ProtectedRoute behavior). SC-002 tests both.
- **FR-007 (amended)**: role-membership rejection also applies in `login()` and
  `getCurrentUser`; the mandated test includes a login attempt by a pre-conversion Officer.
- **FR-025 (amended)**: five wholly-Lost-&-Found suites are deleted entire (`public-items`,
  `item-claim.sm`, `matching`, `projection`, **`day5`**). Documented test renames are allowed
  via an old→new mapping in the recorded inventory
  (`specs/002-maintenance-only/checklists/test-inventory.md`, extraction method pinned in
  research amendment); every other non-Lost-&-Found test survives by name.
- **FR-028(a) (amended)**: `--archive-dir` is a parent that may exist and be non-empty; the
  script creates a fresh timestamped subdirectory inside it and refuses only if that
  subdirectory already exists. Retry/idempotent re-runs create a new subdirectory.
- **FR-029/FR-031 (amended)**: the FR-031(d) abort check runs in dry-run AND as the first
  `--apply` gate, before any export. Maintenance-window mechanism: `MAINTENANCE_MODE=true`
  server env → middleware refuses writes (503, sessions preserved, reads allowed), `GET /health`
  reports the flag, client shows a maintenance banner; built in spec 002 (see plan amendment).
  Self-attested flags (`--backup-verified`, signed image decision) are flag-presence checks,
  stated as such.
- **FR-030 (amended)**: dry-run also inventories orphan Cloudinary assets under the project
  folder and unreferenced local uploads; the signed decision covers referenced + orphan sets.
  An asset also referenced by a maintenance record is never deleted (reported, retained).
  Local identity is `publicId: 'local:<filename>'` / `/uploads/<filename>`; missing local file
  and Cloudinary `not found` count as already-absent (recorded); absent Cloudinary credentials
  with existing assets = incomplete. Retained local files move into the archive directory and
  are encrypted with it; no plaintext images remain.
- **FR-031 (amended)**: disposition enumerates every user reference: notifications to Officer
  (any type) export+delete; notifications to others referencing a Lost & Found entity or
  deep-linking to a former Lost & Found URL export+delete; activity logs on Lost & Found
  entities export+delete; activity logs on maintenance entities by an Officer actor are KEPT
  with actor snapshot (description/params scrubbed of Lost & Found wording if present);
  activity logs with `entityType:'User'` for an Officer are exported+deleted. Abort class
  (FR-031d) = maintenance requests (requester/reviewer), work orders (assignee,
  `technicianNotes[].authorId`), preventive plans (`assignedTechnicianId`), service feedback
  (`technicianId`). Locations have no user reference and are removed from the abort list.
- **FR-032 (amended)**: student Row 1 = Report-maintenance card + **My-requests card** (defined:
  links to existing My Requests page, shows active-request count from existing payload, AR/EN
  i18n keys added; it is a link card to an existing capability, not a new feature). Student
  tracker loses its Lost & Found tab/items (requests tab only, no empty tab). Admin monitor
  name is the existing «Identity & Campus Infrastructure» monitor minus its Lost & Found parts.
- **FR-018 (amended)**: excluded-from-identical additionally includes AI insights stats shape
  (`stats.lostFound`, per-building `lostFoundReports`, module-mix rows) and dashboard payload
  fields enumerated in data-model amendment.

## Owner amendment (2026-12-10): design refresh + per-phase live-test gate

Normative: where this section conflicts with earlier text in this package, this
section wins. Recorded on owner steering during Phase 3; implementation of the
refresh belongs to Phase 5 (client), the live-test gate applies to every phase
from Phase 3 onward and retroactively evidenced Phases 1–2 surfaces in the
Phase 3 walk.

**Named design references (study, do not copy content/branding):**

- Lost & Found shell (`~/workspace/campuscare-lostfound`): top navbar + nav
  drawer, navy hero zone continuous with the navbar, rich dashboards, app-style
  mobile bottom bar with gold active indicator and raised centre action.
- **Dorak** (`~/workspace/volunteering-check`, branch
  `phase5-student-home-i-overlay` @ `3809a76`; screenshots
  `~/workspace/your_files/dorak-presentation-sample/final5/`): alive/coloured
  dashboard, one big focal hero per user (live/next activity), journey/progress
  line, wide rich rows/cards, gold-underlined active nav, rose unread badge,
  honest real-photo cover moments.

Synthesis target: Lost & Found shell/mobile structure + Dorak aliveness, in
CampusCare's own maintenance identity (Cairo, navy/gold, calm and official,
iPhone-like premium smoothness). Zero Lost & Found content, wording, routes or
branding may be copied from either reference.

- **FR-033 (shell/nav refresh)**: The client shell MUST be refreshed in Phase 5
  to a top navbar + drawer pattern with gold-underlined active nav, ghost
  notification bell with rose unread-count badge, and a navy hero zone on
  dashboard/home surfaces. No AI-slop elements: no coloured top strips on KPI
  cards, no generic gradient/diagram filler, no invented statistics.
- **FR-034 (dashboard aliveness)**: Each role dashboard MUST open with one big
  focal hero built from real data — student: report/track focal card with
  active-request state; technician: next/overdue job; manager: critical +
  overdue queue now; admin: system health with overdue/preventive-due state —
  plus a calm official status+category colour system, wide rich rows/cards
  instead of dead tables (tables only where genuinely tabular), and a
  journey/progress line for the request lifecycle / preventive cycle. Photo
  moments, if any, use only real campus/maintenance imagery already in the
  product; never AI-generated or stock filler. FR-032 composition still binds
  what sections exist; this FR governs how alive they look and read.
- **FR-035 (mobile bottom bar)**: Mobile MUST have an app-style bottom bar per
  maintenance role (4–5 tabs, gold active state, rose unread badge where
  applicable, raised centre primary action per role — e.g. report issue for
  student, queue for manager, next job for technician), with overflow into the
  drawer. Safe-area insets respected; content never hidden behind the bar.
- **FR-036 (motion/loading polish)**: Motion MUST be transform/opacity only,
  short and smooth, with `prefers-reduced-motion` respected; no heavy
  animation libraries. Loading states MUST be shaped skeletons/placeholders,
  not bare text spinners, on dashboard and list surfaces. Font loading MUST
  not depend on a single external request failing (bundled/self-hosted or
  robust fallback stack), RTL Arabic and LTR English at parity.
- **FR-037 (per-phase live-test gate)**: Before any phase gate/commit, the
  real stack MUST be booted seeded and every reachable surface walked per
  role at desktop and 390px (AR, with EN spot pass), checking functional
  behaviour, console/page/network errors, design defects (overflow,
  truncation, alignment, empty sections, RTL), and lag/jank/slow content with
  timings recorded. Screens are explicitly judged alive/coloured like Dorak
  vs dead old CampusCare; dead screens are fixed within the phase that owns
  them. Defects are fixed and retested within the phase; screenshots and the
  walk report are kept uncommitted in `test-artifacts/002/phase-N/`.
  Server/docs-only phases still boot and smoke the affected routes/roles.
  Intermediate client/server mismatches owned by a later phase (e.g. the
  Phase 2 payload vs pre-Phase-5 student dashboard) MUST be documented as
  known-dead with their owning phase — never shipped, never silently fixed
  out of scope.
- **SC-009**: Every phase from Phase 3 onward has recorded live-walk evidence
  (pages × roles × viewports, errors, timings, screenshots) before its commit.
- **SC-010**: Phase 5 walkthrough finds 0 dead/empty sections, 0 console/page
  errors, 0 horizontal overflow at 390px, and dashboards judged alive against
  the Dorak reference in both languages.

## Phase 6 amendment (2026-12-10): FR-026 gate implementation details

Normative: where this section conflicts with earlier text in this package, this section wins.
Recorded during Phase 6 implementation, when the gate first ran against the converted tree.

- **Historical-actor label (FR-015 carve-out)**: the exact label constant and removed-role
  comparison in `client/src/lib/labels.ts` sit inside a marked
  `zero-trace-allow:start/end` region; the gate exempts only those lines. The same text
  anywhere else — including elsewhere in `labels.ts` — fails the gate. This is the sole
  in-product rendering of the removed role's name (audit history, FR-015/FR-031).
- **Absence-assertion regions**: tests that must name the removed module to prove it is gone
  may do so only inside marked `zero-trace-allow` regions in exactly these files:
  `server/tests/integration/day1.test.ts`, `day2.test.ts`, `day6.test.ts`. Everything
  outside a region in those files is scanned normally.
- **Removed-role refusal test**: `server/tests/integration/removed-role-auth.test.ts` is an
  exact-file exception like the conversion tooling — its whole purpose is naming the removed
  role and routes to prove refusal (FR-007).
- **Pattern refinements** (false positives on legitimate maintenance vocabulary, proven by
  the first gate run): `Match[A-Z]` excludes vitest's `toMatchObject`
  (`Match(?=[A-Z])(?!Object)`); `lost\s*&\s*found` and `lost and found` are explicit
  patterns (the pinned `lost[-_ ]?found` alone missed the ampersand form). Legitimate
  identifiers that collided (`matchesCategory`, `passwordMatches`) were renamed
  (`fitsCategory`, `passwordOk`) rather than exempted; generic Arabic «تطابق» copy was
  reworded. No string obfuscation anywhere.
- **Gate tests**: `scripts/check-zero-trace.test.mjs` is an exact-file exception — its
  fixtures must contain the planted terms they prove are caught (same rationale as the
  conversion tooling).
- **Evidence directory**: `test-artifacts/` is gitignored (FR-037 evidence is uncommitted),
  so it is outside gate scope by the untracked-not-ignored rule.
