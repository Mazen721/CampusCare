# Research: Daily Checklist — Data Center & CCTV Monitoring Room

Decisions grounded in the codebase at main @ `9ce3067` (post-002 state assumed). Checklist
references are to [checklists/checklist-operations.md](./checklists/checklist-operations.md).
**Goldfish remediation (2026-12-10)** is applied: owner decisions in spec Clarifications govern
where earlier research readings differed (schedule, week, recurrence, status derivation, print
codes, drafts, seed/bootstrap). Amended decisions are marked as such.

## R1. Template storage: code-defined, versioned
- **Decision**: Templates live in `server/src/modules/checklist/templates.ts` as typed,
  versioned definitions (sections, facility items, reading definitions with unit, pinned
  plausibility band, allowed range, on-time window, Arabic+English labels for every field —
  data-model table). `GET /checklist/templates/:code` returns the definition merged with the
  area's active devices plus `templateVersion` and a registry fingerprint. Submissions
  snapshot version, fingerprint, item labels and device names. Submission validates the
  item/reading key set **exactly** against the server template + active devices; a
  version/fingerprint mismatch is `409 TEMPLATE_STALE` (client reloads, answers never silently
  remapped) (FR-051).
- **Rationale**: Spec forbids a template builder; fixed facility sections change only by spec.
  Code definitions are reviewable, testable, and identical for every deployment; DB templates
  would add admin UI, migration and drift risk for zero required flexibility. Device items stay
  registry-driven (FR-008). Exact-set + stale detection closes the registry-change-mid-shift
  hole Goldfish found.
- **Alternatives**: DB-stored templates seeded (rejected above); client-hardcoded templates
  (server could not validate completeness — FR-015).

## R2. Expected/missed derivation + schedule shape (CHK009) — AMENDED by owner decision
- **Decision**: Derived on read, never stored. Schedule: DC_RECEIVING MORNING+EVENING,
  CCTV_RECEIVING MORNING+EVENING, **DC_MAINTENANCE MORNING only** = **5 expected/day,
  35/week** (owner decision amending Clarify Q10). States: done (submission exists, emergency
  flag when manager-performed), pending (shift not ended), missed (ended, none, not excused),
  excused (ExcusedSlot row, FR-042), not-expected (before module start date = bootstrap-set
  `moduleStartDate`). Late submissions within the cutoff flip missed→done with late flags
  permanently visible.
- **Rationale**: The earlier twice-daily maintenance reading doubled DC work and was rejected
  by the owner. Derived-on-read needs no scheduler; excused slots are the one stored expectation
  decision because they are a human ruling, not a schedule fact.
- **Alternatives**: Stored ExpectedCheck documents generated lazily (write-on-read, stale-state
  bugs); cron generation (no scheduler in stack/constitution constraints).

## R3. Africa/Cairo time, windows, cutoff, week (CHK010, CHK037) — AMENDED
- **Decision**: Pure `cairoTime.ts` using `Intl.DateTimeFormat` with `timeZone: 'Africa/Cairo'`;
  no new dependency. `inspectedAt` (engineer-stated, within shift/cutoff, never future) and
  `submittedAt` (server stamp) both recorded (FR-049). On-time windows: receiving = inspected
  within first 2 h of shift; DC maintenance = any time in morning shift; `late` judged on
  inspectedAt, `submittedLate` on submittedAt vs shift end. Server rejects future shift/date
  and submissions after the **late cutoff: end of next calendar day (Cairo)** after the service
  date — then permanently missed, exception only via manager amendment/annotation (FR-044).
  Reporting week is **Saturday–Friday Cairo**; `weekStart` must be a Saturday. Report
  denominators: ended shifts only, excluding excused/not-expected/seeded; generated-at/as-of
  stamps; regeneration stable after cutoff (FR-045).
- **Rationale**: Egypt DST makes fixed UTC+2 wrong part of the year; `Intl` carries IANA rules.
  The cutoff ends unbounded retroactive compliance rewriting (Goldfish). Unit tests pin
  DST-boundary, window, cutoff and Saturday-week cases.
- **Alternatives**: `date-fns-tz` dependency (unneeded); server-local time (Railway is UTC —
  shifts would bucket wrong).

## R4. Duplicate block, race, idempotency, lock, corrections, drafts (CHK017) — AMENDED
- **Decision**: Partial unique index `{areaCode,templateCode,serviceDate,shift}` (excluding
  voided) on submissions; pre-check returns 409 naming the first performer, index is the race
  backstop. On duplicate-key error the winner is looked up **outside the aborted transaction**
  to build the 409 body. Client sends an `idempotencyKey`; retry with the same key, or the
  same performer re-submitting his own filled slot, returns the existing submission with
  `ownSubmission: true` (no duplicate faults). No update endpoint exists for submissions.
  Change paths: manager amendment notes (MGR/ADM only, stripped for engineers; may raise a
  linked fault / annotate report counts, FR-052), correction workflow (request → approve/
  reject → overlay, original in audit, created-in-error auto-close, FR-046), void-and-replace.
  Drafts are **sessionStorage-only**, keyed user+area+template+date+shift, expiring at shift
  end/cutoff, cleared on submit/logout/auth change/user switch, retained on submit failure
  except TEMPLATE_STALE (FR-055).
- **Rationale**: FR-033 lock is structural (no route), not a flag. Session-scoped drafts bound
  shared-device residue far better than persistent browser storage (Goldfish privacy finding).
  Race/retry tests are mandatory (FR-051).
- **Alternatives**: Persistent browser drafts (rejected: shared-device leakage); server drafts
  (lifecycle/permissions surface for no required benefit).

## R5. Critical finding → fault ticket, occurrences, provenance, derived status (CHK026, CHK027) — AMENDED
- **Decision**: Per critical finding (DOWN, out-of-range, or any critical flag incl. flagged
  OK/PARTIAL, humidity, facility items — note+impact always required), inside the submission
  transaction: if **no open fault** exists for the same device/facility item, create one
  `FaultReport` + one `MaintenanceRequest` (`originType: 'CHECKLIST_FAULT'`, requester =
  engineer, location = area location, category/priority per the written mapping table in
  data-model, status `SUBMITTED` = manager queue, Clarify Q7). If an open fault exists,
  **append an occurrence** {timestamp, check link, note, snapshot} to it — no new ticket;
  notify on first creation, escalation, and age (>24 h, then daily, evaluated on read/login —
  no scheduler) only (FR-047). After closure, a new finding creates a new fault with
  `previousFaultReportId`. Field provenance is tabled in data-model: `expectedDowntime`/
  `workImpact`/`affectedUsers` are nullable-until-assessed (manager assesses, stamped; print
  blank/«لم يُقيَّم بعد», never fabricated). Manual faults (ENG/MGR/ADM) follow FR-054
  (occurredAt ≤ now, device ∈ area, reporter from profile only, open-fault warning →
  occurrence append, rate-limited, manager self-filed faults processable by that manager).
  Fault `finalStatus` is **derived on read** from request/WO status — no stored field, no sync
  writer; escalation is a separate flag settable/clearable by Manager **or Admin**, auto-
  cleared on completion/closure, cleared on reopen (FR-064). Reporting engineer may read/
  confirm/reopen own fault-origin requests; feedback excluded for fault-origin (FR-065);
  notification links are role-correct (engineer → checklist fault view).
- **Rationale**: Reuses request state machine, queue, assignment, notifications — the doctor's
  chain without a parallel workflow. Occurrence-append ends the up-to-4-tickets/day/device
  queue spam Goldfish found. Derived status cannot drift.
- **Alternatives**: One ticket per check (loses per-device closure); new ticket per repeat
  finding (rejected above); stored status projection with transition writers (drift risk,
  rejected); direct WO (forbidden by Clarify Q7).

## R6. Handover approval workflow (CHK031, CHK032) — AMENDED
- **Decision**: Creator: ENGINEER or MANAGER. Approver: MANAGER or ADMIN, **neither creator
  nor handing-over nor receiving party**. States `PENDING_APPROVAL → APPROVED | REJECTED |
  WITHDRAWN`; creator may edit/withdraw while pending; rejection needs reason, is terminal,
  and the creator may **clone to a new draft**. Receiving party accepts with his own account
  (stamp) before approval, or is an external party with an explicit paper-signature marker
  printed as such — a typed name is never a signature. Device-condition **snapshot is taken at
  approval** (draft references live registry), resolving the earlier spec/research
  contradiction in favor of approval-time custody. KPI values are manual, labeled
  **self-reported**, with required source note + measurement period, validated to pinned
  ranges; only approved handovers feed report KPI attainment.
- **Rationale**: Separation of duties matches "اعتماد" semantics; approval-time snapshot is
  what custody transfer means; self-reported labeling keeps unverifiable KPIs honest.

## R7. Reports and statistics (CHK005, CHK037) — AMENDED
- **Decision**: Service-side aggregation over submissions (correction overlays applied)/faults/
  requests at generation time. Week Saturday–Friday; denominators per FR-045 (ended shifts,
  excl. excused/not-expected/seeded; emergency counts done). Compliance overall + per area.
  Per-engineer section (MGR/ADM only) reports **counts** — performed/late/critical, excused and
  emergency excluded — not a compliance % (no per-area/shift assignment exists; any ENGINEER
  may check any area, team-visible checks, CHK005 answered as no-assignment + excused/emergency
  absence paths). Recurring items ranked deduped per device/day. Closure time = true closure
  timestamp − fault createdAt; rejections and created-in-error auto-closures excluded (shown
  separately). Temperature/humidity trend = daily min/avg/max + out-of-range count per area.
  Amendment annotations display alongside figures, never silently alter them.
- **Rationale**: Inventing an assignment denominator would fabricate accountability; counts
  honor FR-037 honestly. Definitions pinned in FR-066 so recomputation tests (SC-005) are exact.

## R8. Print rendering (CHK038) — AMENDED
- **Decision**: Client print routes (`/checklist/print/...`), official Arabic RTL A4,
  `@media print` + `window.print()`; no PDF library. Document identity: fault report carries
  the real code `MNU-DC-F-01` (revision/issue fields only where real); **every other printable
  carries Arabic title + record number + generated-by/at + «نموذج داخلي» — no invented
  codes**. Concrete acceptance (FR-058): A4 portrait, margins ≥12 mm, repeating table headers,
  no orphaned stamp block, Western digits, `YYYY-MM-DD HH:mm` Cairo stamps, amendments/
  corrections printed (original + corrected), unassessed fields blank/«لم يُقيَّم بعد»,
  digital-stamp-replaces-paper-approval note on daily checks, external-party paper-signature
  marker on handovers, 15-device handover pagination tested. Payloads reuse authorized APIs
  with role stripping, so print cannot leak.
- **Rationale**: Browser print-to-PDF is the paper replacement; invented codes on official-
  looking printouts are a real-world liability Goldfish correctly flagged. Server PDF would
  need a new dependency + Arabic shaping.

## R9. Notifications, audit, overdue visibility — AMENDED
- **Decision**: Notification types `CHECKLIST_CRITICAL`, `FAULT_REPORT_CREATED`,
  `FAULT_OCCURRENCE_ESCALATED`, `HANDOVER_PENDING_APPROVAL`, `HANDOVER_APPROVED`,
  `HANDOVER_REJECTED`, `CORRECTION_REQUESTED`, `CORRECTION_DECIDED`, `EMERGENCY_CHECK` via
  existing `notify()` (bilingual keys+params, role-correct link targets FR-065). Recipients:
  active managers+admins for new faults; occurrence notifications only escalation/age;
  assignee via existing WO notifications. **No scheduler exists** — missed/overdue state is
  derived on read, surfaced as manager dashboard/today-board overdue-previous-days strip until
  acknowledged + manager login badge/banner (FR-050); no timed missed-check notification is
  promised anywhere. Audit: enumerated actions in contracts, actor name/role snapshot per
  entry, managers read checklist-scoped entries, admin all, engineers none; approve/reject/
  escalate/clear/amend/correction/void/excuse/emergency transactional with notifications+log
  (FR-056).
- **Rationale**: Reuses polling bell + localization pattern; student exclusion structural
  (recipient selection by role). Honest no-scheduler positioning beats a silently absent cron.

## R10. Bootstrap, seed and demo (CHK042) — AMENDED
- **Decision**: **Production bootstrap/migration (idempotent, separate from seed)**: upserts
  two areas + form-derived devices with realistic quantities/custody (model/serial or explicit
  «غير مسجل»), ensures indexes incl. the unique duplicate index and counter rows, engineer
  provisioning via Admin user management (with `nameAr`). Re-runnable without duplication or
  wiping; audited. **Demo seed, honestly**: `seedDatabase()` **drops the database
  (`dropDatabase()`) and refuses `NODE_ENV=production`** (verified in `server/src/seed/seed.ts`);
  the seven checklist models MUST join `ALL_MODELS` so indexes recreate after the drop. Seed
  creates ≥2 clearly-marked demo ENGINEER accounts rotating the 5 daily checks plausibly (never
  one person doing all 5), sample submissions/faults/handovers/excused slots across the last
  14 Cairo days marked `seeded: true` (excluded from compliance, labeled in reports, only in
  expected slots, module start reconciled), open fault/pending handover age-capped relative to
  seed date. **Reseed-before-showcase required** (quickstart). `DEMO_MODE=true` in production:
  loud boot warning, demo-login refused. Real engineer names from voice notes are **not**
  seeded (unconfirmed).
- **Rationale**: Goldfish found no production path to areas/devices/indexes/engineers — seed
  cannot be that path (it wipes and refuses prod). Bootstrap is the missing production story;
  seeded marking keeps demo data out of real compliance.

## R11. Permissions, meta, locations, navigation, mobile — NEW (Goldfish)
- **Decision**: Exact permission matrix in spec FR-048 / contracts. Checklist reference data
  gets its own role-gated endpoint; **nothing checklist is added to authenticate-only
  `/meta`** (verified: `meta.routes.ts` is `authenticate` only today), and tests assert its
  absence per role. ENGINEER locations exposure = only the two area locations (general list
  not opened; verified locations list is authenticate-only today, so the engineer scoping must
  be explicit). Dashboard payloads role-scoped and tested. Amendments + reporter contact
  stripped server-side for engineers; per-engineer reports MGR/ADM only. Nav: engineer lands
  on today board, 5 checklist entries; manager/admin one grouped entry with tabs (hamburger
  bounded), AR/EN labels fit 390 px (FR-061). Mobile acceptance FR-059: 390 px test, ≥44 px
  targets, all-OK fast path with exceptions, per-section completion, sticky progress/submit,
  decimal inputmode + `٫` parsing. Registry granularity FR-060: unit vs roll-up + down-count.
  Bilingual print labels FR-062: `categoryAr` required, stated fallbacks.
- **Rationale**: Authenticate-only shared endpoints are exactly where role data leaks; deciding
  exposure explicitly + permission tests per role (incl. meta/locations/dashboard) closes it.

## Analyze amendments (2026-12-10)

- R10: seven models in `ALL_MODELS`; bootstrap locations create-or-match; counter
  `$setOnInsert`. R5: open-fault uniqueness via `openFaultKey` partial unique index +
  transition writers; COMPLETED counts as open. R4: correction fieldPaths + validation +
  occurrence-annotation rule (data-model amendment). R11: engineer landing = today board,
  `/dashboard` redirects ENGINEER; service-layer stripping; hand-rolled in-memory manual-fault
  rate limiter (per-instance limitation stated). Demo-login ENGINEER account exists only under
  DEMO_MODE (explicit exception to FR-003 shared-account rule, demo-only, refused in
  production per FR-057); client demo buttons hidden when the server refuses.
