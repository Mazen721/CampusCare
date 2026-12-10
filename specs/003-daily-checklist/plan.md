# Implementation Plan: Daily Checklist — Data Center & CCTV Monitoring Room

**Branch**: `002-maintenance-only` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-daily-checklist/spec.md` (Clarified +
Goldfish remediation 2026-12-10)

**Precondition**: Spec 002 (maintenance-only conversion) is implemented and gated first. This
module builds on the resulting 4-role system and adds the fifth role, `ENGINEER`.

## Summary

Independent checklist module inside CampusCare: device registry for Data Center + CCTV room
(reusing Locations, unit vs roll-up granularity with down-counts), three code-defined versioned
templates (DC receiving, DC maintenance **morning only**, CCTV receiving),
shift-organized submissions (08:00–16:00 / 16:00–24:00 Africa/Cairo, every day,
**5 expected/day**) performed by the new `ENGINEER` role (manager emergency-only, admin never),
locked on submit with amendment notes + correction overlay + void-and-replace, excused slots
for absence, late cutoff end of next calendar day, Saturday–Friday reporting week. Duplicate
slot blocked by partial unique index with race/idempotency semantics. Critical findings create
MNU-DC-F-01 fault reports + linked maintenance requests in the manager queue — or append an
occurrence to the open fault — inside the same transaction; fault status derived on read.
Handover minutes carry mandatory approval (approver ≠ creator/parties, receiver acceptance or
external-paper marker, snapshot at approval, clone-on-rejection). Expected/missed derived
(never stored), reports aggregate stored records only with pinned denominators/definitions,
official Arabic print via print CSS (MNU-DC-F-01 only; no invented codes). Production data via
idempotent bootstrap separate from the demo seed.

## Technical Context

**Language/Version**: TypeScript 5.x, Node.js 20 LTS (server); React 18 + TypeScript (client)

**Primary Dependencies**: Existing stack only — Express 4, Mongoose 8, Zod, JWT/bcryptjs;
Vite, Tailwind, shadcn/ui, React Router, TanStack Query v5, React Hook Form + Zod, i18next,
Lucide, Recharts, date-fns. **No new dependencies**: Africa/Cairo bucketing via `Intl` (research
R3), print via CSS `@media print` + `window.print()` (R8), drafts in sessionStorage (R4).

**Storage**: MongoDB replica set. New collections: `checklistareas`, `checklistdevices`,
`checklistsubmissions`, `checklistexcusedslots`, `checklistcorrections`, `faultreports`,
`handoverrecords`. `maintenancerequests` gains `faultReportId` + `originType`; counters gain
`CHK`, `DCF`, `HND` prefixes. Fault final status is **derived on read** — no stored field.

**Testing**: vitest server (unit: shift/Cairo bucketing, windows/cutoff/Saturday week,
expected-check derivation incl. excused/emergency, template exact-set/stale validation,
plausibility bands, handover + correction state machines, derived fault status, report
aggregates/definitions; integration: permission matrix per role incl. `/meta`/locations/
dashboard stripping, duplicate race + idempotent retry, critical→ticket/occurrence transaction,
correction overlay + created-in-error auto-close, void-and-replace, bootstrap idempotency).
Client: typecheck + build + 390 px mobile acceptance + A4 print acceptance (FR-058/FR-059).

**Target Platform**: Web (Vercel client, Railway server, Atlas DB) — unchanged.

**Project Type**: Web application monorepo; new server module `modules/checklist/`, new client
feature `features/checklist/`.

**Performance Goals**: Engineer completes a shift check < 5 min (SC-001) incl. mobile all-OK
fast path; today board and reports are single aggregation passes over ≤ 5 submissions/day —
trivially fast at campus scale.

**Constraints**: Students/employees/technicians zero access incl. meta/locations/dashboard;
admin never performs, manager emergency-only; submitted checks immutable except correction
overlay/void paths; **no scheduler/cron** — missed/overdue derived on read + login badge, no
timed missed notifications; bilingual UI, Arabic official print; reading truthfulness
trust-based (no evidence claim).

**Scale/Scope**: 2 areas, ~15 seeded devices, **5 expected checks/day (35/week)**, 3 templates,
41 contract rows + ~5 route extensions, ~10 client pages. Engineer headcount single digits.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle (v2.0.0) | How the plan complies | Status |
| --- | --- | --- |
| I. Modular monolith | One new module folder each side; no microservice, no new deployable | PASS |
| II. Real persistence | Expected/missed, reports, statistics derived from stored submissions/faults (correction overlays applied, seeded excluded/labeled); demo data only via seed; production via bootstrap | PASS |
| III. Secured, layered API | `authenticate` → `authorizeRoles` → Zod → controller → service ownership/role checks; field stripping server-side; checklist data kept out of authenticate-only `/meta` | PASS |
| IV. State machines | Handover approval + correction machines; fault status derived from request/WO machines; no free-form status endpoint | PASS |
| V. Transactional integrity | Submit/emergency/excuse/amend/correction/void/escalate/handover approve-reject + faults/occurrences + notifications + audit in one `withTransaction` | PASS |
| VI. Bounded, fail-safe AI | AI untouched; checklist data does not feed AI in this feature | PASS |
| VII. Privacy by default | Role matrix FR-048; permission tests prove student/technician get 403 and no meta/locations/dashboard leakage; amendments/contact stripped for engineers; print uses same stripped payloads | PASS |
| VIII. Frozen scope | Exactly spec 003 scope incl. Goldfish remediation; no template builder, sensors, offline app, extra areas, scheduler | PASS |
| IX. Verified vertical slices | Slices: bootstrap/registry → templates/submission → critical→ticket/occurrence → corrections/excused/emergency → handover → reports/print → dashboard/seed | PASS |

Post-design re-check (after data-model, contracts, Goldfish remediation): **PASS**, no
violations; Complexity Tracking empty.

## Project Structure

### Documentation (this feature)

```text
specs/003-daily-checklist/
├── spec.md                              # Clarified + Goldfish remediation 2026-12-10
├── plan.md                              # This file
├── research.md                          # Phase 0 decisions R1–R11
├── data-model.md                        # Phase 1: collections, provenance/mapping/band tables
├── quickstart.md                        # Phase 1: bootstrap/seed + validation scenarios
├── contracts/
│   └── api.md                           # Phase 1: /api/v1/checklist contract + audit/nav
├── checklists/
│   ├── requirements.md                  # 16/16 after Clarify + remediation
│   └── checklist-operations.md          # domain checklist (all items re-evaluated)
└── tasks.md                             # Phase 2 (/speckit-tasks; not created here)
```

### Source Code (repository root)

```text
server/src/
├── config/constants.ts                  # + ENGINEER role/labels; checklist enums
├── routes.ts                            # mount /checklist
├── shared/
│   ├── state-machines/handover.sm.ts    # NEW approval machine (+ correction flow)
│   ├── services/counter.service.ts      # + CHK/DCF/HND prefixes
│   └── utils/cairoTime.ts               # NEW pure Africa/Cairo shift/window/cutoff/week
├── modules/
│   ├── checklist/                       # NEW module
│   │   ├── checklist.routes.ts          # role gates per contracts/api.md (FR-048)
│   │   ├── checklist.controller.ts      # HTTP only; field stripping per role
│   │   ├── areas.service.ts             # areas + device registry + device history
│   │   ├── templates.ts                 # code-defined versioned templates, bands (R1)
│   │   ├── submissions.service.ts       # submit/emergency/excuse/expected/corrections/void
│   │   ├── faults.service.ts            # critical→ticket/occurrence, manual, derived status
│   │   ├── handovers.service.ts         # lifecycle, acceptance, approval snapshot, clone
│   │   ├── reports.service.ts           # daily/weekly (Sat–Fri) aggregates, FR-066 defs
│   │   ├── bootstrap.ts                 # NEW idempotent production bootstrap (FR-057)
│   │   ├── *.model.ts                   # area/device/submission/excused/correction/fault/handover
│   │   └── checklist.validation.ts      # Zod schemas (exact-set, bands, provenance)
│   ├── maintenance/requests/            # + faultReportId/originType; ENG own-fault read/confirm/reopen
│   ├── maintenance/feedback/            # refuse + exclude fault-origin requests (FR-065)
│   ├── dashboard/dashboard.service.ts   # engineer payload; manager/admin summary + overdue strip
│   ├── locations/                       # ENG scoped to the two area locations (FR-048)
│   ├── meta/meta.service.ts             # UNCHANGED for checklist (own /checklist/reference)
│   └── users/, auth/                    # ENGINEER flows through ROLES; nameAr required; DEMO_MODE prod guard
├── seed/seed.ts, demoData.ts            # checklist models in ALL_MODELS; ≥2 demo engineers,
│                                        # seeded:true sample data (seed drops DB, refuses prod)
server/tests/                            # unit + integration per Testing above
client/src/
├── types/{auth,meta,dashboard}.ts       # + ENGINEER; checklist types in types/checklist.ts
├── components/shared/navigation.ts      # engineer nav (lands today board); manager grouped entry+tabs
├── routes/router.tsx                    # /checklist/* role-gated routes + print routes
├── features/checklist/                  # NEW: TodayBoard (5 slots + overdue strip), CheckForm
│                                        # (all-OK fast path, sessionStorage drafts, 390px),
│                                        # History, Devices, DeviceHistory, Faults, Handovers,
│                                        # Reports, print/* (A4 acceptance FR-058)
├── features/dashboard/                  # manager/admin summary + login badge (ENGINEER lands on today board; no separate EngineerDashboard)
└── i18n/locales/{ar,en}.ts              # checklist strings both locales (nav labels FR-061)
```

**Structure Decision**: Mirror existing module/feature conventions exactly (routes/controller/
service/model/validation server-side; feature folder + api client client-side). The module is
self-contained enough to extract later (own collections, routes, pages) per the doctor's
standalone-or-integrated choice, while reusing auth, Locations, notifications, activity logs,
counters and the maintenance request/work-order workflow.

## Key Design Elements

- **Templates code-defined + versioned** (`templates.ts`, R1): server authoritative; client
  fetches definition + active devices + registry fingerprint. Exact-set validation;
  `TEMPLATE_STALE` on registry change mid-shift. Submission snapshots version, labels, device
  names (FR-016). Overall state derived, no override (FR-009/FR-011). Plausibility bands
  pinned in data-model table; PARTIAL/DOWN/any-critical note, note+impact on any critical.
- **Expected checks derived, never stored** (R2): DC receiving ×2 + CCTV receiving ×2 + DC
  maintenance morning ×1 = **5/day**. States done (emergency flag)/pending/missed/excused/
  not-expected from submissions + ExcusedSlot rows + Cairo now. Overdue-previous-days strip +
  manager login badge until acknowledged; no scheduler (FR-050).
- **Cairo time** (`cairoTime.ts`, R3): `serviceDate` + `shift` explicit; `inspectedAt` +
  `submittedAt` recorded; on-time windows (receiving first 2 h; maintenance morning shift);
  late cutoff end of next calendar day; week Saturday–Friday (`weekStart` = Saturday);
  report denominators ended-shifts excl. excused/seeded, generated-at/as-of stamps.
- **Lock, amendments, corrections, void**: no PATCH on submissions. Amendments MGR/ADM-only
  (stripped for engineers), may raise fault/annotate counts. Correction request→approve
  overlays values (original in audit; created-in-error auto-close; new critical raised).
  Void-and-replace frees slot via partial unique index. All transactional + audited (FR-056).
- **Absence**: manager excuses slot with reason (excluded from denominator, shown separately)
  or performs flagged emergency check (admin never; not engineer performance) (FR-042/043).
- **Critical → ticket / occurrence** (R5): per finding, create FaultReport (MNU-DC-F-01,
  provenance table, nullable-until-assessed downtime/work-impact) + MaintenanceRequest in
  manager queue, **or append occurrence** to the open fault for same device/item (notify first/
  escalation/age only); recurrence after closure linked `previousFaultReportId`. Category/
  priority mapping table written in data-model. Manual faults validated + rate-limited
  (FR-054). Fault status **derived on read**; escalation flag MGR/ADM set/clear lifecycle.
  Engineer confirm/reopen own fault requests; feedback excluded; role-correct notification
  links (FR-065).
- **Handover** (R6): creator ENG/MGR; approver MGR/ADM ≠ creator ≠ both parties; receiver
  account acceptance or external-paper marker; edit/withdraw while pending; clone-to-draft on
  rejection; **snapshot at approval**; KPIs self-reported + source/period + ranges,
  approved-only in reports.
- **Reports** (R7): daily per area; weekly Saturday–Friday; per-engineer **counts** MGR/ADM
  only; recurring deduped per device/day; closure definitions FR-066; correction overlays +
  amendment annotations; seeded excluded/labeled.
- **Print** (R8): client print routes, RTL Arabic A4 acceptance FR-058 (portrait, margins,
  repeating headers, no orphan stamp block, Western digits, amendments/corrections shown,
  unassessed blank, digital-stamp note, 15-device pagination). Only MNU-DC-F-01 carries a
  code; others title + record number + generated-by/at + «نموذج داخلي».
- **Permissions/nav/mobile** (R11): matrix FR-048 incl. own `/checklist/reference` (nothing in
  authenticate-only `/meta`), ENG locations = two area locations, dashboard scoping, stripping.
  Engineer lands today board; manager one grouped nav entry + tabs; AR/EN labels fit 390 px.
  Mobile: 390 px test, ≥44 px targets, all-OK fast path, per-section completion, sticky
  progress/submit, decimal inputmode + `٫` parsing. Registry unit/roll-up + down-count;
  `categoryAr`/`nameAr` required with stated fallbacks.
- **Bootstrap vs seed** (R10): idempotent production bootstrap (areas/devices/indexes/counters/
  engineer provisioning) separate from demo seed, which drops the DB and refuses production
  (checklist models in `ALL_MODELS`); seeded marking/rotation/age-caps; reseed-before-showcase;
  DEMO_MODE production warning + demo-login refusal.
- **Sequencing/collisions with 002**: implement after 002 gates pass. Shared files edited by
  both (002 first): `config/constants.ts`, `counter.service.ts`, `routes.ts`,
  `dashboard.service.ts`, locations, feedback, seed files, client `types/auth.ts`,
  `navigation.ts`, `router.tsx`, i18n locales, notification localization, activity-log filters.
  (`meta.service.ts` deliberately untouched for checklist data.)

## Complexity Tracking

No violations. Section intentionally empty.

## Analyze amendments (2026-12-10)

Normative over earlier plan text.

- **Slice order**: (0) ENGINEER role wiring foundation (all compile-breaking points: server
  constants/DEMO_ACCOUNTS, client auth types/labels, navigation, DashboardPage/roleOverview/
  AdminCharts, dashboard.service switch, i18n role labels, LoginPage demo roles, router
  landing/guards, users nameAr validation, meta roles, subtitle surfaces per 002 FR-022);
  (1) bootstrap/registry/locations-scoping/reference/engineer-directory; (2) templates/
  cairoTime/submission/today/history + CheckForm mobile; (3) critical→fault/occurrence/manual/
  assess/escalate + engineer confirm/reopen + feedback exclusion + AI-aggregate exclusion of
  fault-origin requests; (4) excused/emergency/corrections/void/amendments/overdue-ack;
  (5) handover; (6) reports/print/dashboard summary; (7) seed/demo guards; (8) final gates.
  Each slice ends typecheck + relevant server tests green; seed sample data needed by earlier
  slice verification comes from bootstrap fixtures in tests, full demo seed is slice 7.
- **Field stripping lives in services** (projection functions), controllers stay HTTP-only
  (constitution III); reporter contact snapshot fields use `select:false` where the model
  allows. AI Maintenance Insights and dashboard aggregates exclude `originType != STANDARD`
  requests (constitution VI claim made true by construction + test).
- **Rate limiting**: no limiter exists today; manual-fault limit (20/hour/user) is a
  hand-rolled in-memory per-user limiter (no new dependency), documented as per-instance;
  multi-instance exactness is out of scope and stated in contracts.
- **Error codes**: module error codes (`DUPLICATE_CHECK` etc.) travel in the existing
  `messageKey` field with AR/EN i18n entries; HTTP status per contracts table. Pagination
  defaults page=1, limit=20, max 100; history/faults/handovers sorted newest first;
  `derivedStatus`/`hasCritical` filters are translated in the service (post-correction
  criticality), never raw field queries.
- **Acceptance procedures**: SC-001 timed on seeded data at 390px by the implementer with
  stopwatch evidence recorded in the final gate; SC-008/SC-009 are manual acceptance
  checklists (named browser, A4 print preview + 390px viewport screenshots) — no client test
  runner is added in this feature. 15-device handover print fixture creates extra registry
  devices in the test database (single area seeds 8).
- Bootstrap creates-or-matches the two Location rows idempotently (exact names/rooms tabled in
  data-model amendment) before areas; counter rows use `$setOnInsert` only (never reset seq);
  numbers render `CHK-1001` style from the existing counter format. Bootstrap audit uses a
  system actor snapshot (`actorName:'system:bootstrap'`, actorId = the admin who ran it when
  run via API, else a fixed system ObjectId recorded in the log metadata).
