# Data Model: Daily Checklist (deltas)

Baseline: post-002 system (4 roles, 10 collections). This feature adds the collections below,
one role, fields on `maintenancerequests`, counter prefixes. All timestamps UTC instants;
`serviceDate` is an Africa/Cairo calendar date string. Goldfish remediation (2026-12-10)
applied throughout: 5 expected/day, excused/emergency, correction overlay, occurrence append,
derived fault status, provenance, bootstrap vs seed.

## Enums (server `config/constants.ts`, mirrored client-side)

- **Role**: + `ENGINEER` (5 total after 003)
- **ChecklistAreaCode**: `DATA_CENTER | CCTV_ROOM`
- **TemplateCode**: `DC_RECEIVING | DC_MAINTENANCE | CCTV_RECEIVING`
  (`DC_MAINTENANCE` expected MORNING only — schedule in research R2)
- **Shift**: `MORNING` (08:00–16:00) | `EVENING` (16:00–24:00) Africa/Cairo
- **ItemState**: `OK` يعمل بكفاءة | `PARTIAL` يعمل جزئيًا — يحتاج صيانة | `DOWN` لا يعمل
- **ExpectedState**: `DONE | PENDING | MISSED | EXCUSED | NOT_EXPECTED` (+ `emergency` flag on DONE)
- **FaultType**: `SERVER | STORAGE | NETWORK | FIREWALL | BACKUP | COOLING | UPS | OTHER`
- **ImpactDegree**: `LOW | MEDIUM | HIGH | CRITICAL` (منخفض/متوسط/مرتفع/حرج)
- **FaultFinalStatus** (**derived on read**, FR-064 — no stored field, no writer):
  `IN_QUEUE | IN_PROGRESS | RESOLVED | ESCALATED | CLOSED | CREATED_IN_ERROR`
  (`ESCALATED` = derived status overlaid by the escalation flag while open)
- **HandoverStatus**: `PENDING_APPROVAL | APPROVED | REJECTED | WITHDRAWN`
- **CorrectionStatus**: `PENDING | APPROVED | REJECTED`
- **Counter prefixes**: + `CHK` (submission), `DCF` (fault report), `HND` (handover)

## Template definition table (code-defined, versioned — research R1)

Each template pins: sections, facility items, reading definitions below, on-time window
(receiving: inspected within first 2 h of shift; DC maintenance: any time in morning shift,
FR-049), Arabic+English labels for every item/reading (FR-062), and a `templateVersion`.
`GET template` also returns a registry fingerprint (hash of active device ids+versions);
submission echoes version+fingerprint for exact-set / TEMPLATE_STALE validation (FR-051).

| Reading key | Templates | Unit | Plausibility band (reject outside) | Allowed range (flag outside) |
| --- | --- | --- | --- | --- |
| roomTemperature | all | °C | 0–50 | 18–27 |
| roomHumidity | all | % | 0–100 | 40–60 |
| supplyAirTemperature | DC both | °C | 0–40 | — (none invented) |
| returnAirTemperature | DC both | °C | 0–50 | — |
| batteryTemperature | DC both | °C | 0–60 | — |
| upsChargePercent | all | % | 0–100 | — |
| upsLoadPercent | all | % | 0–100 | — |
| backupRuntimeMinutes | CCTV | min | 0–1440 | — |
| KPI uptimePercent | handover | % | 0–100 | target ≥ 99.9 |
| KPI roomTemperature | handover | °C | 0–50 | target 18–27 |
| KPI networkLatencyMs | handover | ms | 0–10000 | target ≤ 5 |
| affectedUsers | fault | count | integer ≥ 0 | — |

Numeric input accepts `.` and Arabic decimal separator `٫` (FR-059); stored as numbers,
printed with Western digits.

## New collections

### ChecklistArea (`checklistareas`)
`code` (unique), `name`, `nameAr`, `locationId`→Location (required), `isActive`,
`moduleStartDate` (Cairo date; set by bootstrap at first creation, reconciled with seeded
history so seeded checks are never in not-expected slots, FR-057). Exactly two rows; no
create/delete API (location link editable by manager/admin). Created by idempotent bootstrap
in production and by seed in demo (FR-057).

### ChecklistDevice (`checklistdevices`)
`areaCode`, `name`, `nameAr` (required), `category`, `categoryAr` (**required**, FR-062),
`granularity: UNIT | ROLLUP`, `quantity` (required for ROLLUP, realistic in seed/bootstrap),
`model`, `serialNumber` (UNIT rows: required, or the explicit sentinel rendered
«غير مسجل / not recorded» — never blank, FR-060), `locationId`→Location, `isActive`
(default true), `notes?`, `sortOrder`, `seeded?`.
Indexes: `{areaCode:1,isActive:1,sortOrder:1}`. Deactivation only — no hard delete (history).

### ChecklistSubmission (`checklistsubmissions`) — locked after insert (FR-033)
`number` (`CHK-####`, unique), `areaCode`, `templateCode`, `templateVersion`,
`registryFingerprint`, `serviceDate`, `shift`,
`performerId`→User, `performerName`/`performerNameAr` snapshots, `performerRole`
(`ENGINEER | MAINTENANCE_MANAGER`), `emergency: bool`, `emergencyReason?` (required iff
emergency), `inspectedAt`, `submittedAt`, `late` (inspectedAt past on-time window),
`submittedLate` (submittedAt past shift end),
`overallState` (**derived**, FR-009/FR-011: DOWN if any DOWN/out-of-range else PARTIAL if any
PARTIAL else OK; recomputed from overlay values after an approved correction), `overallNote?`,
`itemResults[]`: `{ itemKey, kind: DEVICE|FACILITY, deviceId?, label, labelAr, state, note?,
downCount? (ROLLUP), critical: bool, impactDegree? (required iff critical), faultReportId? }`,
`readings[]`: `{ readingKey, label, labelAr, value, unit, allowedMin?, allowedMax?, inRange,
note?, critical: bool, impactDegree?, faultReportId? }`,
`notesActions?` (الملاحظات والإجراءات المتخذة),
`idempotencyKey` (unique per performer), `seeded: bool`,
`voided?: { byId, byName, at, reason }`,
`corrections[]`: applied overlays `{ correctionId, fieldPath, originalValue, correctedValue,
approvedBy, at }` (original item/reading values above are never mutated),
`amendments[]`: `{ authorId, authorName, authorRole, at, text, raisedFaultReportId?,
reportAnnotation? }` (append-only, manager/admin; **stripped from engineer payloads**, FR-048).
Indexes: **`{areaCode:1,templateCode:1,serviceDate:1,shift:1}` unique** — partial: excludes
voided submissions so void-and-replace frees the slot (FR-046); `{performerId:1,idempotencyKey:1}`
unique; `{serviceDate:-1,areaCode:1}`; `{performerId:1,serviceDate:-1}`;
`{'itemResults.deviceId':1,serviceDate:-1}` (device history).
Report/aggregate reads apply `corrections[]` overlays; audit reads show originals.

### ExcusedSlot (`checklistexcusedslots`)
`areaCode`, `templateCode`, `serviceDate`, `shift`, `reason` (required),
`excusedBy`/`excusedByName`/`excusedByRole`, `excusedAt`,
`unexcused?: { byId, byName, at, reason }`, `seeded?`.
Unique index `{areaCode,templateCode,serviceDate,shift}` (one excuse decision per slot;
un-excuse updates the same row, trail retained). Excused slots: excluded from denominators,
shown separately, accept no submission while excused (FR-042).

### CorrectionRequest (`checklistcorrections`)
`submissionId`, `requestedBy`/`requestedByName`, `reason` (required),
`changes[]`: `{ fieldPath (itemKey/readingKey + field), currentValue, proposedValue }`,
`status` (CorrectionStatus), `decidedBy?`/`decidedByName?`, `decidedAt?`,
`decisionReason?` (required on reject), `appliedAt?`,
`effects?: { autoClosedFaultIds[], createdFaultIds[] }`.
Indexes: `{submissionId:1,createdAt:-1}`, `{status:1,createdAt:-1}` (manager queue).

### FaultReport (`faultreports`) — MNU-DC-F-01
`number` (`DCF-####`, unique), `documentCode: 'MNU-DC-F-01'` (the only real code; no other
printable carries an invented code, FR-058),
`source: CHECKLIST|MANUAL|AMENDMENT|CORRECTION`, `areaCode?`, `deviceId?`,
`facilityItemKey?`, `checklistSubmissionId?`, `previousFaultReportId?` (true recurrence after
closure, FR-047), `maintenanceRequestId`→MaintenanceRequest (required),
reporter snapshot `{userId,name,nameAr,role,department?,internalPhone?,email?}` — sourced
**from profile only** (FR-054); phone/email stripped for engineers other than the reporter
(FR-048),
`faultType`, `description`, `occurredAt` (≤ now, FR-054), `impactDegree`,
`affectedServices?`,
`actionsTaken[]`: `{kind: RESTART|SERVICE_CHECK|LOG_REVIEW|WORKAROUND|ESCALATION|OTHER, note?}`,
`impact`: `{affectedUsers?, expectedDowntime: LT_1H|H1_4|GT_4H|null,
workImpact: NONE|MINOR|MEDIUM|MAJOR|null, assessedBy?, assessedAt?}` — null = not assessed,
printed blank/«لم يُقيَّم بعد», never defaulted (FR-063),
`occurrences[]`: `{ at, checklistSubmissionId?, note, stateSnapshot?, readingSnapshot?,
reportedBy, reportedByName }` (FR-047 appends; first occurrence = creation finding),
`escalation?: { escalatedBy, escalatedByName, escalatedByRole, escalatedAt, note,
clearedBy?, clearedAt?, clearNote? }` (FR-064),
`createdInError?: { at, correctionId }` (auto-close marker, FR-046),
`seeded: bool`.
**No stored final-status field** — derived on read (below).
Indexes: `{maintenanceRequestId:1}` unique; `{deviceId:1,createdAt:-1}`;
`{facilityItemKey:1,areaCode:1,createdAt:-1}`; `{checklistSubmissionId:1}`;
open-fault lookup by device/facility item joins the linked request status (occurrence rule).
Open-fault uniqueness is enforced transactionally (check-then-append inside the submission
transaction), not by a partial unique index, because openness lives on the request.

#### Fault field provenance (FR-063)

| MNU-DC-F-01 field | Auto-created from check | Manual fault | Completed later |
| --- | --- | --- | --- |
| number, documentCode | derived (counter / constant) | derived | — |
| reporter + department/phone/email | derived from performer profile | derived from filer profile (body ignored) | — |
| report date/time | derived (submittedAt) | derived (createdAt) | — |
| faultType | derived via mapping table below | entered by filer | manager may amend via amendment note only |
| description | derived (item label + state/reading + note) | entered (required) | occurrences append notes |
| occurredAt | derived (inspectedAt) | entered, ≤ now | — |
| impactDegree | entered by engineer (required on any critical flag) | entered (required) | manager re-assessment recorded with stamp |
| affectedServices | derived (device/area name) unless engineer adds | entered (optional) | manager/technician updates on request |
| actionsTaken | entered in check notesActions → mapped `OTHER` + text, plus any kinds ticked | entered | technician actions live on WO |
| affectedUsers | **not assessed (null)** unless engineer enters | entered optional / null | assessed by manager (assessedBy/at) |
| expectedDowntime | **null until assessed** | entered optional / null | manager assesses (stamp) |
| workImpact | **null until assessed** | entered optional / null | manager assesses (stamp) |
| finalStatus | derived on read (FR-064) | derived on read | — (never entered) |
| signature stamps | performer stamp derived | filer stamp derived | handling stamp from workflow transitions |

#### Fault-type → maintenance-category mapping (FR-063)

| Finding | FaultType | Maintenance category | Priority |
| --- | --- | --- | --- |
| Servers device | SERVER | Hardware | from impactDegree |
| Storage (SAN/NAS) | STORAGE | Hardware | from impactDegree |
| Core Switches / Routers / CCTV switches-PoE / VMS network | NETWORK | Network | from impactDegree |
| Firewall | FIREWALL | Network | from impactDegree |
| Backup System / CCTV storage-recording | BACKUP | Software | from impactDegree |
| Monitoring/BMS, screens/video wall, cameras | OTHER | Hardware | from impactDegree |
| CRAC/cooling, ventilation, **humidity out of range**, room temperature out of range, water leak | COOLING | Air Conditioning | from impactDegree |
| UPS device/readings, PDU, power facility items | UPS | Electrical | from impactDegree |
| Access control, fire/smoke alarm, cleanliness/cables, other facility | OTHER | General Maintenance | from impactDegree |

Priority from impactDegree: حرج→CRITICAL, مرتفع→HIGH, متوسط→MEDIUM, منخفض→LOW. Auto-raised
findings always carry an engineer-entered impactDegree (FR-021/FR-063) — no silent default.

### HandoverRecord (`handoverrecords`)
`number` (`HND-####`, unique), `areaCode`, `status` (HandoverStatus), `createdBy`→User,
`clonedFromId?` (clone-to-draft on rejection, FR-053), `issueDate`, `issuingParty`,
`assignmentReference?`, `handoverDate`, `receivingDate`, `department`, `locationId`,
`handingOver`: `{userId?, name, nameAr?}`,
`receiving`: `{userId?, name, nameAr?, acceptance: {mode: ACCOUNT|EXTERNAL_PAPER,
acceptedById?, acceptedAt?}}` — ACCOUNT requires the receiver's own stamp before approval;
EXTERNAL_PAPER prints «توقيع ورقي — طرف خارجي» (FR-053),
`recordType`, `purpose` (incl. نقل عهدة), `areaState`, `generalNotes?`,
`deviceConditions[]`: **snapshot taken at approval** `{deviceId, name, nameAr, categoryAr,
model, serialNumber (or «غير مسجل»), quantity?, condition: ItemState, notes?}` — before
approval the draft references live registry rows; approval freezes the snapshot,
`maintenanceTasks[]`: `{taskKey, label, labelAr, done: bool, notes?}`,
`operationalChecks[]`: `{checkKey, label, labelAr, state: ItemState, notes?}`,
`kpis[]`: `{kpiKey, label, labelAr, value, unit, target, attained: bool,
selfReported: true}` + `kpiSourceNote` (required), `kpiPeriodStart`, `kpiPeriodEnd`,
`undertakings?`, `notesRecommendations?`,
`approval`: `{approverId?, approverName?, approverRole?, at?, decision?, rejectionReason?}`
— approver ≠ creator and ≠ both parties (enforced in service + tests),
`withdrawn?: { byId, at, reason? }`, `amendments[]` (append-only, approved records),
`seeded: bool` (pending seeded handovers age-capped relative to seed date, FR-057).
Indexes: `{areaCode:1,createdAt:-1}`; `{status:1,createdAt:-1}`.

## Changed collections

- **MaintenanceRequest**: + `originType: 'STANDARD'|'CHECKLIST_FAULT'|'MANUAL_FAULT'`
  (default STANDARD), + `faultReportId?`→FaultReport. Category/priority per mapping above.
  Requester may be ENGINEER for fault-origin requests; engineer may read/confirm/reopen
  **own** fault-origin requests (FR-065); feedback creation is refused for fault-origin
  requests and they are excluded from feedback metrics.
- **Counter**: + `CHK`, `DCF`, `HND` via existing `nextNumber()`; bootstrap ensures counter
  rows exist idempotently.
- **Notification / ActivityLog**: new type/entityType values only (research R9); activity
  entries snapshot actor name + role (FR-056); no schema change beyond that snapshot if the
  existing log lacks it (additive fields).
- **User**: ENGINEER role value; `nameAr` required at engineer provisioning (FR-062).

## Derived (never stored)

- **ExpectedCheck**: schedule function (**5/day**: DC_RECEIVING MORNING+EVENING,
  DC_MAINTENANCE MORNING, CCTV_RECEIVING MORNING+EVENING; research R2) × submissions +
  excused slots + Cairo now → DONE (emergency flag) / PENDING / MISSED / EXCUSED /
  NOT_EXPECTED, with performer/times/late flags when done. Late cutoff end of next calendar
  day (FR-044) governs whether a MISSED slot still accepts submission.
- **Fault finalStatus** (FR-064): request SUBMITTED/UNDER_REVIEW → `IN_QUEUE`;
  APPROVED/IN_PROGRESS/REOPENED → `IN_PROGRESS`; COMPLETED → `RESOLVED`; CLOSED → `CLOSED`;
  REJECTED → `CLOSED` (rejection reason shown; not a closure for statistics, FR-066);
  `createdInError` → `CREATED_IN_ERROR`; escalation flag overlays `ESCALATED` while open and
  auto-clears on completion/closure; reopen returns to derived status, escalation cleared.
- **Overall state, in-range flags, KPI attainment, report aggregates**: computed at write time
  for submission snapshots (overall/in-range, recomputed on correction overlay) or read time
  for reports. Report denominators: ended shifts only, excluding excused/not-expected/seeded
  (FR-045); week Saturday–Friday, `weekStart` = Saturday.

## Bootstrap vs seed (FR-057)

- **Bootstrap/migration (production, idempotent)**: upserts the two areas (moduleStartDate set
  once), form-derived devices (matched by area+name, never duplicated, never wiping edits),
  ensures all checklist indexes incl. the unique duplicate index, ensures counter rows, and
  documents the engineer provisioning path (Admin creates ENGINEER accounts via user
  management with `nameAr`). Safe to re-run; audited.
- **Demo seed (non-production only)**: honestly, it **drops the database
  (`dropDatabase()`) and refuses to run when `NODE_ENV=production`**; the seven new checklist
  models MUST be added to `ALL_MODELS` in `seed.ts` so their indexes are recreated after the
  drop. Seeded submissions/faults/handovers/excused slots carry `seeded: true`, are excluded
  from compliance and labeled in reports, sit only in expected slots, split the 5 daily checks
  across ≥2 demo engineers in plausible rotation, and age-cap open faults/pending handovers
  relative to the seed date. Reseed before any showcase. `DEMO_MODE=true` in production:
  loud boot warning + demo-login refused.

## State machines

### Handover approval (`handover.sm.ts`)
| From | To | Actor | Rules |
| --- | --- | --- | --- |
| PENDING_APPROVAL | PENDING_APPROVAL (edit) | creator | edit/withdraw only while pending |
| PENDING_APPROVAL | WITHDRAWN | creator | terminal, audited |
| PENDING_APPROVAL | APPROVED | MANAGER/ADMIN ≠ creator, ≠ both parties | receiver acceptance present (account stamp or external-paper marker); device snapshot frozen now; immutable thereafter |
| PENDING_APPROVAL | REJECTED | MANAGER/ADMIN ≠ creator, ≠ both parties | reason required; terminal; creator may clone to new draft |

### Correction (`correction` flow, FR-046)
| From | To | Actor | Rules |
| --- | --- | --- | --- |
| — | PENDING | ENGINEER (performer/team) or MANAGER (own emergency) | reason + field changes required |
| PENDING | APPROVED | MANAGER/ADMIN ≠ requester | overlay applied; ticket effects (auto-close created-in-error / raise new) in same transaction |
| PENDING | REJECTED | MANAGER/ADMIN ≠ requester | reason required; original stands |

### Fault status
No direct transitions exist. Status is derived (above); the only direct writes are escalation
set/clear (Manager or Admin, note required, audited, transactional) and occurrence appends.

## Analyze amendments (2026-12-10)

- Seven new collections/models join seed `ALL_MODELS` (areas, devices, submissions, excused
  slots, corrections, fault reports, handovers). `overallState` is a **stored-derived**
  projection, recomputed on insert and on approved correction/void only.
- New: `OverdueAcknowledgement` {areaCode, templateCode, serviceDate, shift, ackedBy,
  ackedByName, ackedAt; unique slot identity}. FaultReport gains `openFaultKey?` (partial
  unique index where present), `lastAgeNotifiedAt?`, `voidExceptionOf` lives on
  ChecklistSubmission. Escalation history is append-only `escalations[]` (set/clear events);
  current escalation derives from the latest open event + derived status; transition writers
  in request/work-order services close escalation on completion and clear
  `openFaultKey` only on closure/rejection/created-in-error — COMPLETED
  awaiting confirmation keeps the fault open (Phase 5 amendment 2026-12-10).
- HandoverRecord stores draft `deviceConditions[]` from creation; approval merges/freezes per
  spec FR-053 amendment. Receiver account must be ENGINEER or MAINTENANCE_MANAGER (account
  mode) or external-paper; KPI period start ≤ end, not future; `areaState` enum
  OK|PARTIAL|STOPPED (يعمل بكفاءة/يعمل جزئيًا/متوقف); handover `locationId` must equal the
  area's linked location.
- Template definition tables (itemKey, AR/EN labels, fault mapping) for all three templates'
  facility items and the handover maintenance-task/operational-check lists are pinned in
  `templates.ts` and mirrored in tasks.md Phase 3; DC "CCTV-system state" maps
  OTHER/General Maintenance, filters/cleaning OTHER/General Maintenance, load balancer is
  explicitly dropped (not in the cleaned DC registry; recorded cleanup decision).
  Roll-up itemResults snapshot `quantity` alongside `downCount`; downCount required on every
  roll-up answer; state derivation per FR-060, engineer may mark worse, never better.
- Bootstrap locations: creates-or-matches Location rows «مركز البيانات / Data Center» and
  «غرفة المراقبة بالكاميرات / CCTV Monitoring Room» (building/floor from existing seed
  conventions, recorded in bootstrap output); areas link to them. Seed/bootstrap device
  quantities and custody values are tabled in the seed task (realistic, never blank).
- Amendment `reportAnnotation` shape: `{text, appliesTo:'DAILY'|'WEEKLY', periodKey}` where
  periodKey is the submission's serviceDate (daily) or its Saturday weekStart (weekly).
  Correction `changes[]` fieldPaths: `item:<itemKey>.state|note|critical|impactDegree|downCount`,
  `reading:<readingKey>.value|note|critical|impactDegree`; corrected values revalidated
  (bands, note+impact); occurrence-only faults are annotated, not auto-closed, when a
  correction removes criticality (only the creating finding auto-closes its ticket).
