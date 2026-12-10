# Tasks: Daily Checklist — Data Center & CCTV Monitoring Room

**Input**: Design documents from `/specs/003-daily-checklist/` (spec, plan, research, data-model,
contracts, quickstart — all incl. Analyze amendments 2026-12-10, which win on conflict) +
constitution v2.0.0 + spec 002 FR-022 (subtitle) / FR-026 (gate vocabulary).

**Precondition (blocking)**: Spec 002 Phase 8 gate passed — zero-trace gate green, conversion
rehearsal done. This module builds on the 4-role maintenance-only system and adds `ENGINEER`.
Gate vocabulary rule for all new code/tests/comments/filenames: no `ITEM_*` constants, no
word-boundary claims/matches/officer, no Arabic مفقود/مطالب/تطابق terms (002 FR-026/FR-027).

**Organization**: Vertical slices per plan Analyze amendments; every phase ends with its gate
task (typecheck + relevant server tests green; client typecheck+build where client changed).

**Format**: `- [ ] T### [P?] [US?] Description (FR-xxx, SC-xxx)` — `[P]` = parallelizable
(different files, no unfinished dependency). Same-file tasks serialized in listed order.
Paths: `server/src/...`, `client/src/...`, tests in `server/tests/...`. No client test runner
exists: mobile/print acceptance is the named manual procedure (plan amendment), evidence
recorded at Phase 8.

---

## Phase 1 — ENGINEER role foundation + subtitle (blocking)

**Goal**: Fifth role wired through every compile-breaking point; subtitle lands with the module.
**Independent test**: typecheck both sides; ENGINEER demo login lands on today-board route
(placeholder-free shell); student/technician see no checklist entry.

- [x] T001 [US1] Add `ENGINEER` to `ROLES` + labels + `DEMO_ACCOUNTS` in `server/src/config/constants.ts`; checklist enums (area/template/shift/item-state/fault-type/impact) (FR-002, FR-003, FR-012)
- [x] T002 [US1] Client role wiring: `client/src/types/auth.ts` (ROLES + label records), `components/shared/navigation.ts` (engineer entries + manager grouped entry, AR/EN labels FR-061), `routes/router.tsx` (`/checklist/*` guards, ENGINEER landing `/checklist/today`, `/dashboard` redirect for ENGINEER), `features/dashboard/DashboardPage.tsx` + `roleOverview.ts` + `AdminCharts.tsx` role records, `types/dashboard.ts` union (FR-001, FR-002, FR-061, SC-006, SC-009)
- [x] T003 [P] [US1] i18n role + nav labels in `client/src/i18n/locales/ar.ts` + `en.ts` atomically; labels fit 390px hamburger both languages (FR-035, FR-061, SC-009)
- [x] T004 [P] [US1] Login demo roles incl. ENGINEER in `client/src/features/auth/LoginPage.tsx`; demo buttons hidden when server refuses demo-login (FR-003, FR-057)
- [x] T005 [US1] Server auth/users: ENGINEER flows through ROLES enum; `nameAr` required at engineer provisioning in `server/src/modules/users/` validation; engineer provisioning Admin-only (FR-003, FR-057, FR-062)
- [x] T006 [US1] Dashboard service ENGINEER handling (no exhaustive-switch 500; engineer summary payload or redirect contract) + manager/admin checklist summary placeholder shape in `server/src/modules/dashboard/dashboard.service.ts` (FR-001, FR-004, FR-050, FR-061)
- [x] T007 [US1] Subtitle surfaces (002 FR-022): «منظومة الصيانة والمتابعة اليومية» / "Maintenance & Daily Follow-up System" on login, shell/BrandMark, `client/index.html` title/meta, README/product docs, package descriptions (FR-035)
- [x] T008 [US1] DEMO_MODE production guard: loud boot warning + demo-login refused when `NODE_ENV=production` in `server/src/modules/auth/`; tests (FR-003, FR-057)
- [x] T009 **Gate Phase 1**: server+client typecheck, server suite green, zero-trace gate green (vocabulary rule), ENGINEER login lands today board (FR-001, FR-002, FR-061, SC-006)

---

## Phase 2 — Bootstrap, registry, reference, locations

**Goal**: Production-safe data foundation; registry CRUD; role-gated reference data.
**Independent test**: bootstrap twice on empty DB = same state; permission tests per role.

- [x] T010 [US6] Models `server/src/modules/checklist/{area,device}.model.ts` per data-model (granularity, quantity, model/serial or «غير مسجل», categoryAr required, indexes, deactivation only) (FR-005, FR-060, FR-062)
- [x] T011 [US6] Idempotent bootstrap `server/src/modules/checklist/bootstrap.ts` + `bootstrap:checklist` server script: create-or-match two Location rows, upsert areas (moduleStartDate set once) + form-derived devices (8 DC + 7 CCTV, realistic quantities/custody, never blank), ensure indexes, counters `$setOnInsert`, audited with system actor; safe re-run (FR-005, FR-006, FR-041, FR-056, FR-057, FR-060)
- [x] T012 [US6] Areas/devices service+routes+validation (`GET /checklist/areas`, `PATCH /checklist/areas/:code`, devices CRUD/history shell) with service-layer field stripping in `server/src/modules/checklist/` (FR-004, FR-005, FR-007, FR-048)
- [x] T013 [P] [US1] `GET /checklist/reference` role-gated payload (contracts amendment); assert nothing checklist in authenticate-only `/meta` beyond the ENGINEER role name (FR-001, FR-048, SC-006)
- [x] T014 [P] [US1] Locations scoping: ENGINEER sees only the two area locations; TECH/USER existing rules; tests per role (FR-001, FR-048, SC-006)
- [x] T015 [P] [US4] `GET /checklist/engineers` minimal directory {id,name,nameAr,role} for ENG/MGR/ADM (FR-040, FR-048, FR-053)
- [x] T016 [US6] Client Devices + DeviceHistory pages in `client/src/features/checklist/` + `client/src/types/checklist.ts`; device opens entry to area's current check (template/shift resolution stated) (FR-007, FR-061)
- [x] T017 [US6] Tests: bootstrap idempotency (twice = identical counts, edits preserved), registry validation (categoryAr, granularity, serial sentinel), permission matrix for registry/reference/locations/meta per role (FR-001, FR-005, FR-006, FR-048, FR-057, FR-060, FR-062, SC-006)
- [x] T018 **Gate Phase 2**: typecheck + server suite + zero-trace green; bootstrap rehearsal on empty DB (FR-006, FR-057)

---

## Phase 3 — Templates, Cairo time, submission, today board, history

**Goal**: Engineer runs DC + CCTV checks end-to-end (fault creation stubbed to Phase 4
transaction boundary — submission transaction includes fault hook from the start).
**Independent test**: submit all 3 templates; duplicate blocked; today board 5 slots.

- [x] T019 [US1] Pure `server/src/shared/utils/cairoTime.ts`: serviceDate/shift, windows, late cutoff end-of-next-day, Saturday weekStart, denominators; unit tests incl. DST-free Cairo boundaries (FR-014, FR-017, FR-018, FR-034, FR-044, FR-045, FR-049)
- [x] T020 [US1] Code-defined versioned templates `server/src/modules/checklist/templates.ts`: 3 templates, pinned facility itemKeys + AR/EN labels + fault mapping (data-model amendment; load balancer dropped recorded), reading bands/allowed ranges, on-time windows, overall-state derivation (critical-flagged OK stated) (FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-049, FR-059, FR-062, SC-007)
- [x] T021 [US1] Submission model + indexes in `server/src/modules/checklist/submission.model.ts`: snapshots, partial unique slot index (excludes voided), idempotency unique per performer, corrections/amendments arrays, seeded/voided/voidExceptionOf (FR-015, FR-016, FR-019, FR-020, FR-033, FR-046, FR-051)
- [x] T022 [US1] Submission service: exact-set validation, TEMPLATE_STALE fingerprint, bands/note+impact rules, inspectedAt bounds, shift-started/cutoff, slot-not-expected/excused refusals, duplicate race loser lookup outside aborted transaction, idempotency (`ownSubmission`, `payloadDiffers`, key-reuse 409), lock (no PATCH route), transactional audit (FR-012, FR-013, FR-015, FR-016, FR-018, FR-019, FR-020, FR-021, FR-033, FR-044, FR-049, FR-051, FR-056, SC-002)
- [x] T023 [US4] Expected-check derivation (5/day) + `GET /checklist/today` board states done/pending/missed/excused/not-expected, emergency flag, late flags (FR-017, FR-034, FR-045, SC-004)
- [x] T024 [US4] History/detail endpoints with filters (area/template/shift/engineer/device/range/hasCritical post-correction), pagination defaults, amendments + correction originals stripped for ENGINEER (FR-004, FR-020, FR-040, FR-048, SC-006)
- [x] T025 [US1] CheckForm client: all-OK fast path, per-section completion, sticky progress/submit, 390px layout, ≥44px targets, decimal inputmode + `٫` parsing, sessionStorage drafts (keyed user+area+template+date+shift, expiry/clear rules, retained on failure except TEMPLATE_STALE) (FR-015, FR-055, FR-059, SC-001, SC-009)
- [x] T026 [P] [US4] TodayBoard + History client pages (5 slots, states, performer/times, critical counts) in `client/src/features/checklist/` (FR-017, FR-040, FR-061, SC-004)
- [x] T027 [US1] Tests: template exact-set/stale, bands boundaries, note+impact matrix, duplicate race + idempotent retry, cutoff/window edges, derivation incl. weekends, permission matrix submissions/history (FR-008, FR-013, FR-017, FR-019, FR-044, FR-048, FR-049, FR-051, SC-002, SC-006)
- [x] T028 **Gate Phase 3**: typecheck + server suite + client build + zero-trace green; manual submit of 3 templates at 390px (FR-008, FR-009, FR-010, FR-011, SC-001, SC-007, SC-009)

---

## Phase 4 — Critical faults, occurrences, manual faults, follow-through

**Goal**: Every recorded critical finding becomes a trackable ticket or occurrence, atomically.
**Independent test**: critical submit → fault + queue request + notification; repeat → occurrence.

- [x] T029 [US3] FaultReport model + `openFaultKey` partial unique index + occurrences/escalations/lastAgeNotifiedAt/createdInError in `server/src/modules/checklist/fault.model.ts`; MaintenanceRequest `originType` + `faultReportId` (FR-022, FR-023, FR-047, FR-064)
- [x] T030 [US3] Fault creation inside submission transaction: provenance table fields (nullable-until-assessed downtime/work-impact, profile-sourced reporter), fault-type→category/priority mapping, title/location derivation, counter DCF (FR-021, FR-022, FR-023, FR-031, FR-063, SC-003)
- [x] T031 [US3] Occurrence append vs new fault (COMPLETED counts open; REJECTED/CLOSED → new + `previousFaultReportId`), occurrence count/age in queue, notification first/escalation/age only with `lastAgeNotifiedAt` dedupe on login/board read (FR-022, FR-025, FR-047, FR-050, SC-003)
- [x] T032 [US3] Manual fault endpoint: validation (occurredAt ≤ now, device ∈ area, reporter body fields rejected), OPEN_FAULT_EXISTS confirm-append flow, hand-rolled in-memory rate limit 20/hour/user (per-instance stated), manager self-filed position (FR-024, FR-047, FR-054)
- [x] T033 [US3] Fault list/detail/assess/escalate/clear-escalation endpoints; derived finalStatus on read (mapping table), escalation lifecycle + transition writers clearing `openFaultKey`/escalation on completion/closure/rejection/created-in-error in request/work-order services (FR-023, FR-026, FR-064)
- [x] T034 [US3] Engineer follow-through: own fault-origin request read + PATCH confirm/reopen (existing verbs), no general request list/create; feedback refused + excluded from metrics for fault-origin; role-correct notification links (ENG fault view, MGR queue, TECH work order) (FR-025, FR-065)
- [x] T035 [P] [US3] AI/dashboard aggregates exclude `originType != STANDARD` requests (insights stats + counts), with test (FR-013, FR-066)
- [x] T036 [US3] Faults client page + device/check linked-fault views with derived status + occurrence history; closing never alters originating finding (FR-026, FR-061)
- [x] T037 [US3] Tests: critical matrix (DOWN/out-of-range/flagged OK/facility/humidity), provenance nulls, occurrence concurrency (two slots same device → one fault), manual validation + rate limit, derived-status transitions, engineer confirm/reopen + feedback exclusion, notification recipients/links, no student notifications (FR-021, FR-022, FR-024, FR-025, FR-047, FR-054, FR-063, FR-064, FR-065, SC-003, SC-006)
- [x] T038 **Gate Phase 4**: typecheck + server suite + client build + zero-trace green; queue-spam scenario (persistent fault 2 weeks simulated) shows one ticket + occurrences (FR-022, FR-047, SC-003)

---

## Phase 5 — Excused, emergency, corrections, void, amendments, overdue

**Goal**: Absence and error paths are lawful, audited, report-safe.
**Independent test**: excuse → denominator excludes; typo correction overlays + auto-closes ticket.

- [x] T039 [US4] ExcusedSlot model + excuse/un-excuse endpoints (reason mandatory, refused after submission, un-excuse before cutoff, excused slot refuses submission 409 SLOT_EXCUSED, audited transactional) (FR-042, FR-045, FR-048, FR-056)
- [x] T040 [US4] Emergency submission (MGR only, reason mandatory, manager-performed stamp/flag, Admin notified + always refused for ADM, excluded from engineer performance, counts done) (FR-002, FR-032, FR-043, FR-048)
- [x] T041 [US1] Correction workflow: request (enumerated fieldPaths, revalidation), queue, approve/reject (decider ≠ requester), overlay application + overall-state recompute, created-in-error SYSTEM transition (request → CLOSED from open states, WO cancel + notifications, queue/dashboard/AI exclusion), new-critical raise at approval, occurrence-only annotation rule (FR-020, FR-033, FR-046, FR-048, FR-056, FR-066)
- [x] T042 [US1] Void-and-replace: void with reason (original retained, excluded from reports/compliance, tickets per correction rules), slot freed via partial index, replacement within cutoff or past-cutoff `voidExceptionOf` flagged in reports (FR-033, FR-044, FR-046)
- [x] T043 [P] [US4] Amendments: append-only MGR/ADM, raise linked fault (amendment-raised source), report annotation {text, appliesTo, periodKey} displayed alongside figures, stripped for engineers everywhere (FR-020, FR-048, FR-052)
- [x] T044 [P] [US4] Overdue visibility: OverdueAcknowledgement model + acknowledge endpoint, overdue-previous-days strip on board + manager dashboard, login badge/banner, audited (FR-050, FR-056, SC-004)
- [x] T045 [US4] Client: excuse/emergency actions on board, correction request/decide UI, void UI, amendment UI (MGR/ADM), overdue strip + badge (FR-042, FR-043, FR-046, FR-050, FR-052, FR-061)
- [x] T046 [US4] Tests: excuse denominator + submission refusal, emergency stamps/exclusions, correction overlay + auto-close + new-critical, void/replace incl. past-cutoff exception, amendment raise/annotate/strip, overdue ack persistence (FR-042, FR-043, FR-044, FR-046, FR-048, FR-050, FR-052, SC-004, SC-005)
- [x] T047 **Gate Phase 5**: typecheck + server suite + client build + zero-trace green (FR-042, FR-043, FR-046, SC-004)

---

## Phase 6 — Handover minutes

**Goal**: محضر استلام وتسلم with mandatory approval and custody snapshot.
**Independent test**: create → accept → approve → immutable + printable record.

- [x] T048 [US6] HandoverRecord model (draft deviceConditions, parties + acceptance modes, KPIs self-reported + source/period, approval, amendments, clonedFromId) + `handover.sm.ts` state machine (FR-027, FR-028, FR-029, FR-030, FR-032, FR-053)
- [x] T049 [US6] Handover endpoints: create/edit-while-pending/withdraw/accept (receiver ENG/MGR account stamp or external-paper marker)/clone-REJECTED-only/approve/reject (approver ≠ creator ≠ both parties, snapshot merge/freeze at approval, unset-condition block, deactivated marking)/amendments; KPI ranges + period validation; transactional + audited (FR-027, FR-028, FR-029, FR-030, FR-048, FR-053, FR-056, FR-059)
- [x] T050 [US6] Handovers client pages (list/detail/form, pending visibly marked, approval stamps/marker, clone path) (FR-027, FR-030, FR-061)
- [x] T051 [US6] Tests: separation-of-duties matrix, acceptance requirement, snapshot-at-approval merge rules, rejection reason + clone, immutability after approval, KPI validation + approved-only report feed (FR-028, FR-029, FR-030, FR-032, FR-048, FR-053, SC-007)
- [x] T052 **Gate Phase 6**: typecheck + server suite + client build + zero-trace green (FR-027, FR-032, SC-007)

---

## Phase 7 — Reports, print, dashboard summary

**Goal**: Daily/weekly figures recompute exactly; official Arabic A4 print.
**Independent test**: seeded recomputation match; print-preview acceptance.

- [x] T053 [US5] Reports service: daily per area (+both-areas default), weekly Saturday–Friday (non-Saturday 400), denominators ended-shifts excl. excused/seeded/not-expected, emergency flagged, per-engineer counts MGR/ADM only, recurring deduped per device/day, temp/humidity receiving-only trends, closure definitions, KPI approved-only self-reported, generated-at/as-of stamps, correction overlays + amendment annotations, future period 400, denominator-0 «—» (FR-036, FR-037, FR-038, FR-044, FR-045, FR-048, FR-052, FR-066, SC-005)
- [x] T054 [US5] Report endpoints with role gates (daily ENG without per-engineer section; weekly MGR/ADM only) + Zod query schemas (FR-036, FR-037, FR-048, SC-006)
- [x] T055 [US5] Print routes (check, fault MNU-DC-F-01 only code, handover, daily, weekly): RTL Arabic A4, ≥12mm margins, repeating headers, no orphan stamp block, Western digits, `YYYY-MM-DD HH:mm` Cairo, role-conditional amendments/corrections, unassessed «لم يُقيَّم بعد», digital-stamp note, «نموذج داخلي» + record number + generated-by/at elsewhere, Arabic label for every field with categoryAr/nameAr fallbacks flagged (FR-035, FR-039, FR-048, FR-058, FR-062, SC-008)
- [x] T056 [P] [US4] Manager/Admin dashboard checklist summary + overdue strip + login badge wiring (FR-004, FR-050, SC-004)
- [x] T057 [P] [US5] Reports client page (daily/weekly, tabs under grouped nav) (FR-036, FR-037, FR-061)
- [x] T058 [US5] Tests: independent recomputation on seeded fixtures, regeneration stability after cutoff, denominator exclusions, closure-time definitions, recurring dedupe, KPI latest-approved-per-area, permission gates (FR-036, FR-037, FR-038, FR-044, FR-045, FR-048, FR-066, SC-005, SC-006)
- [x] T059 **Gate Phase 7**: typecheck + server suite + client build + zero-trace green; A4 print-preview acceptance incl. 15-device handover fixture (extra devices created in test DB) (FR-039, FR-058, SC-008)

---

## Phase 8 — Seed/demo guards & final gates

**Goal**: Showcase-safe demo data; whole-spec acceptance; bundle-only delivery.

- [x] T060 [US6] Demo seed: seven checklist models in `ALL_MODELS`, ≥2 demo engineers plausible rotation (never one doing all 5), seeded:true sample checks/faults/handovers in expected slots only, age-capped open fault/pending handover, module-start reconciliation; seed drops DB + refuses production (stated in quickstart) (FR-003, FR-006, FR-041, FR-057, FR-060)
- [x] T061 [US4] Audit completeness: enumerated actions all logged with actor name/role snapshot; manager checklist-scoped audit read, admin all, engineer none; transactional list per contracts amendment (FR-020, FR-048, FR-056)
- [x] T062 [US1] Full permission-matrix test sweep: every role × checklist routes + `/meta` + locations + dashboard payloads + notifications; engineers 0 amendments/per-engineer report/audit (FR-001, FR-004, FR-048, SC-006)
- [x] T063 [US5] Paper-form section coverage audit vs SC-007 (three templates + fault + handover, dropped items recorded) (FR-008, FR-009, FR-010, FR-011, FR-023, FR-027, FR-029, SC-007)
- [x] T064 [US1] Final automated gates: full server suite, server+client typecheck, root build incl. zero-trace gate (FR-001, FR-048, SC-002, SC-005, SC-006)
- [x] T065 [US1] Live browser walkthrough per role (ENG/MGR/ADM/TECH/USER) desktop + 390px mobile: today board, submit check stopwatch <5min (SC-001 evidence), critical→queue, excuse/emergency, correction, handover approval, reports, print previews, nav labels AR/EN (FR-049, FR-055, FR-058, FR-059, FR-061, SC-001, SC-004, SC-008, SC-009)
- [x] T066 **Gate Phase 8 (spec gate)**: SC-001–SC-009 evidence recorded; reseed-before-showcase noted; git bundle prepared for owner review; NO push (FR-041, FR-057, SC-001, SC-009)

---

## Dependencies & Execution Order

- Precondition: spec 002 T055 gate. Then Phase 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 strictly;
  Phase 4 fault hook is inside the Phase 3 submission transaction boundary (T022/T030 same
  service surface — serialize).
- Shared files serialized: `config/constants.ts` (T001), navigation/router/i18n (T002/T003),
  `dashboard.service.ts` (T006→T035→T056), seed files (T060 last), request/work-order services
  (T033 transition writers → T041 created-in-error transition).
- [P] tasks: T003/T004, T013/T014/T015, T026, T035, T043/T044, T056/T057.
- Cross-spec collisions (002 first, already landed): constants, counter, routes, dashboard,
  locations, feedback, seed, client auth/navigation/router/i18n, notification localization,
  activity-log filters, subtitle surfaces (T007). `meta.service.ts` deliberately untouched.

## Coverage mapping

Generated from task tags; every FR/SC must appear (FR-035 is reserved/language — covered by
T003/T007/T055). Verified by script at Analyze time.

<!-- coverage:generated -->

| Requirement | Tasks |
| --- | --- |
| FR-001 | T002, T006, T009, T013, T014, T017, T062, T064 |
| FR-002 | T001, T002, T009, T040 |
| FR-003 | T001, T004, T005, T008, T060 |
| FR-004 | T006, T012, T024, T056, T062 |
| FR-005 | T010, T011, T012, T017 |
| FR-006 | T011, T017, T018, T060 |
| FR-007 | T012, T016 |
| FR-008 | T020, T027, T028, T063 |
| FR-009 | T020, T028, T063 |
| FR-010 | T020, T028, T063 |
| FR-011 | T020, T028, T063 |
| FR-012 | T001, T020, T022 |
| FR-013 | T020, T022, T027, T035 |
| FR-014 | T019 |
| FR-015 | T021, T022, T025 |
| FR-016 | T021, T022 |
| FR-017 | T019, T023, T026, T027 |
| FR-018 | T019, T022 |
| FR-019 | T021, T022, T027 |
| FR-020 | T021, T022, T024, T041, T043, T061 |
| FR-021 | T022, T030, T037 |
| FR-022 | T007, T029, T030, T031, T037, T038 |
| FR-023 | T029, T030, T033, T063 |
| FR-024 | T032, T037 |
| FR-025 | T031, T034, T037 |
| FR-026 | T033, T036 |
| FR-027 | T048, T049, T050, T052, T063 |
| FR-028 | T048, T049, T051 |
| FR-029 | T048, T049, T051, T063 |
| FR-030 | T048, T049, T050, T051 |
| FR-031 | T030 |
| FR-032 | T040, T048, T051, T052 |
| FR-033 | T021, T022, T041, T042 |
| FR-034 | T019, T023 |
| FR-035 | T003, T007, T055 |
| FR-036 | T053, T054, T057, T058 |
| FR-037 | T053, T054, T057, T058 |
| FR-038 | T053, T058 |
| FR-039 | T055, T059 |
| FR-040 | T015, T024, T026 |
| FR-041 | T011, T060, T066 |
| FR-042 | T039, T045, T046, T047 |
| FR-043 | T040, T045, T046, T047 |
| FR-044 | T019, T022, T027, T042, T046, T053, T058 |
| FR-045 | T019, T023, T039, T053, T058 |
| FR-046 | T021, T041, T042, T045, T046, T047 |
| FR-047 | T029, T031, T032, T037, T038 |
| FR-048 | T012, T013, T014, T015, T017, T024, T027, T039, T040, T041, T043, T046, T049, T051, T053, T054, T055, T058, T061, T062, T064 |
| FR-049 | T019, T020, T022, T027, T065 |
| FR-050 | T006, T031, T044, T045, T046, T056 |
| FR-051 | T021, T022, T027 |
| FR-052 | T043, T045, T046, T053 |
| FR-053 | T015, T048, T049, T051 |
| FR-054 | T032, T037 |
| FR-055 | T025, T065 |
| FR-056 | T011, T022, T039, T041, T044, T049, T061 |
| FR-057 | T004, T005, T008, T011, T017, T018, T060, T066 |
| FR-058 | T055, T059, T065 |
| FR-059 | T020, T025, T049, T065 |
| FR-060 | T010, T011, T017, T060 |
| FR-061 | T002, T002, T003, T006, T009, T016, T026, T036, T045, T050, T057, T065 |
| FR-062 | T005, T010, T017, T020, T055 |
| FR-063 | T030, T037 |
| FR-064 | T029, T033, T037 |
| FR-065 | T034, T037 |
| FR-066 | T035, T041, T053, T058 |
| SC-001 | T025, T028, T065, T065, T066, T066 |
| SC-002 | T022, T027, T064 |
| SC-003 | T030, T031, T037, T038 |
| SC-004 | T023, T026, T044, T046, T047, T056, T065 |
| SC-005 | T046, T053, T058, T064 |
| SC-006 | T002, T009, T013, T014, T017, T024, T027, T037, T054, T058, T062, T064 |
| SC-007 | T020, T028, T051, T052, T063, T063 |
| SC-008 | T055, T059, T065 |
| SC-009 | T002, T003, T025, T028, T065, T066, T066 |

Coverage: 66/66 FR, 9/9 SC mapped to at least one task.
