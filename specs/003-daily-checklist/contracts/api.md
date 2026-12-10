# API Contract: Daily Checklist (`/api/v1/checklist`)

Baseline conventions from specs/001 (Bearer JWT, Zod validation, error shape, pagination
`{data,page,limit,total}`). Roles: ENG=ENGINEER, MGR=MAINTENANCE_MANAGER, ADM=SUPER_ADMIN,
TECH=TECHNICIAN, USER=STUDENT_EMPLOYEE. **TECH and USER have no checklist access (403 on every
route below, and no checklist data in `/meta`, locations or dashboard payloads).**
Permission matrix: spec FR-048. Field stripping is server-side on every payload incl. print
data: amendments → MGR/ADM only; reporter phone/email → reporter + MGR/ADM only;
per-engineer report section → MGR/ADM only.

## Reference data (not in `/meta`)

| Method & path | Roles | Notes |
| --- | --- | --- |
| GET /checklist/reference | ENG, MGR, ADM | checklist enums/labels (AR/EN), templates summary, areas. **Checklist data MUST NOT be added to the authenticate-only `GET /meta`**; permission tests assert `/meta` contains no checklist keys for any role and this endpoint 403s TECH/USER |
| GET /locations (existing) | ENG: **only the two checklist area locations** returned; others per existing rules | engineer locations exposure decided in FR-048; tests cover ENG/TECH/USER |

## Areas, devices, templates

| Method & path | Roles | Body / query | Notes |
| --- | --- | --- | --- |
| GET /checklist/areas | ENG, MGR, ADM | – | both areas + linked location + module start |
| PATCH /checklist/areas/:code | MGR, ADM | `{ locationId }` | relink location only; audited |
| GET /checklist/devices | ENG, MGR, ADM | `?areaCode&includeInactive&page&limit` | registry list; `categoryAr` required on write (FR-062) |
| POST /checklist/devices | MGR, ADM | device fields (data-model; granularity, quantity, model/serial or «غير مسجل») | audited |
| PATCH /checklist/devices/:id | MGR, ADM | partial device fields incl. `isActive` | no hard delete; audited |
| GET /checklist/devices/:id/history | ENG, MGR, ADM | `?page&limit` | check results + readings + faults/occurrences, chronological; amendments stripped for ENG |
| GET /checklist/templates/:code | ENG, MGR, ADM | – | definition (bands, allowed ranges, on-time window, AR/EN labels) merged with active devices; `templateVersion` + `registryFingerprint` included |

## Submissions, expected checks, excused, emergency

| Method & path | Roles | Body / query | Notes |
| --- | --- | --- | --- |
| GET /checklist/today | ENG, MGR, ADM | `?date=` (default Cairo today) | expected board: **5 slots**, state (done/pending/missed/excused/not-expected), emergency flag, performer, late flags, critical count; MGR/ADM also get overdue-previous-days strip + unacknowledged count (FR-050) |
| POST /checklist/submissions | **ENG only** (routine) | `{ areaCode, templateCode, serviceDate, shift, inspectedAt, templateVersion, registryFingerprint, idempotencyKey, itemResults[], readings[], overallNote?, notesActions? }` | exact-set validation vs server template+active devices (duplicate/extra/omitted keys → 400); note required PARTIAL/DOWN/any critical; note+impact on any critical; plausibility bands; shift started; late cutoff; 409 duplicate/TEMPLATE_STALE (below); transaction: submission + fault create/occurrence-append + notifications + audit; 201 with submission + created/appended fault numbers; idempotent retry → 200 `ownSubmission: true` |
| POST /checklist/submissions/emergency | **MGR only** | same + `{ emergencyReason }` (required) | FR-043; stamped manager-performed, flagged, Admin notified, audited; ADM → 403 always |
| POST /checklist/slots/excuse | MGR, ADM | `{ areaCode, templateCode, serviceDate, shift, reason }` | FR-042; refused if slot already done; audited, transactional |
| POST /checklist/slots/unexcuse | MGR, ADM | slot identity + `{ reason }` | only before late cutoff; audited |
| POST /checklist/overdue/acknowledge | MGR, ADM | `{ date }` or slot identity | clears overdue strip entry; audited (FR-050) |
| GET /checklist/submissions | ENG, MGR, ADM | `?areaCode&templateCode&shift&performerId&deviceId&from&to&hasCritical&includeVoided&page&limit` | team history for ENG (FR-048); amendments stripped for ENG; voided excluded unless requested (MGR/ADM) |
| GET /checklist/submissions/:id | ENG, MGR, ADM | – | full snapshot, correction overlays applied, linked faults w/ derived status + occurrences; **amendments included only for MGR/ADM** |
| POST /checklist/submissions/:id/amendments | MGR, ADM | `{ text, raiseFault?: {…}, reportAnnotation? }` | append-only; may raise linked fault / annotate report counts (FR-052); audited, transactional. **No PATCH/DELETE submission route exists** |
| POST /checklist/submissions/:id/corrections | ENG, MGR (own emergency) | `{ reason, changes[] }` | FR-046 correction request |
| GET /checklist/corrections | MGR, ADM | `?status&page&limit` | correction queue |
| PATCH /checklist/corrections/:id/approve | MGR, ADM (≠ requester) | – | overlay applied; auto-close created-in-error / raise new fault in same transaction; audited |
| PATCH /checklist/corrections/:id/reject | MGR, ADM (≠ requester) | `{ reason }` | audited |
| POST /checklist/submissions/:id/void | MGR, ADM | `{ reason }` | void-and-replace (FR-046); frees slot (partial unique index), original retained voided; audited, transactional |

Duplicate/race semantics (FR-051): concurrent duplicates — unique index decides; loser gets
`409 DUPLICATE_CHECK` naming the winner, looked up **outside** the aborted transaction.
Retry with same `idempotencyKey`, or same performer re-submitting his own filled slot →
existing submission, `ownSubmission: true`, no duplicate faults. Registry/template change
since form load → `409 TEMPLATE_STALE` (client reloads; draft cleared for that slot).

## Fault reports

| Method & path | Roles | Body / query | Notes |
| --- | --- | --- | --- |
| POST /checklist/faults | ENG, MGR, ADM | MNU-DC-F-01 entered fields + optional `areaCode/deviceId/facilityItemKey`, `{ confirmOccurrenceAppend?: true }` | FR-054: `occurredAt ≤ now`, device ∈ area, reporter fields from profile only (body reporter fields rejected), rate-limited (creation limiter, 20/hour/user — enforced + tested); open fault for same device/item → `409 OPEN_FAULT_EXISTS` with existing fault summary unless `confirmOccurrenceAppend`, then occurrence appended (FR-047); creates FaultReport + maintenance request in manager queue (transaction); manager self-filed faults may be processed by that manager (stated position, FR-054) |
| GET /checklist/faults | ENG (team, contact stripped), MGR, ADM | `?areaCode&derivedStatus&deviceId&from&to&page&limit` | status **derived on read** (FR-064); occurrence count/age shown |
| GET /checklist/faults/:id | ENG, MGR, ADM | – | full form fields (unassessed = null), occurrences, linked request/WO derived status, escalation state |
| PATCH /checklist/faults/:id/assess | MGR, ADM | `{ expectedDowntime?, workImpact?, affectedUsers? }` | completes not-assessed fields with assessedBy/at stamp; audited |
| PATCH /checklist/faults/:id/escalate | MGR, **ADM** | `{ note }` | sets escalation flag/stamp; audited, transactional; notifies per FR-047 |
| PATCH /checklist/faults/:id/clear-escalation | MGR, ADM | `{ note? }` | clears escalation; audited, transactional |

Engineer fault-origin request access (FR-065): `GET /maintenance/requests/:id`,
`PATCH /maintenance/requests/:id/confirm`, `PATCH /maintenance/requests/:id/reopen` extended to
ENGINEER when `requesterId` = caller and `originType` is a fault origin. Engineer has no
general request list/create. Feedback: `POST /maintenance/feedback` refuses fault-origin
requests; feedback metrics exclude them. Notification links: ENG → `/checklist/faults/:id`,
MGR/ADM → manager queue/fault view, TECH → work order.

## Handover minutes

| Method & path | Roles | Body / query | Notes |
| --- | --- | --- | --- |
| POST /checklist/handovers | ENG, MGR | FR-027–FR-029 fields; parties incl. receiving acceptance mode; KPI self-reported + source/period (ranges validated) | PENDING_APPROVAL; notify approvers; audited |
| GET /checklist/handovers | ENG, MGR, ADM | `?areaCode&status&page&limit` | |
| GET /checklist/handovers/:id | ENG, MGR, ADM | – | draft references live registry; approved shows approval-time snapshot + stamps/marker |
| PATCH /checklist/handovers/:id | creator (ENG/MGR) | partial fields | edit **only while PENDING_APPROVAL**; audited |
| POST /checklist/handovers/:id/withdraw | creator | `{ reason? }` | terminal WITHDRAWN; audited |
| POST /checklist/handovers/:id/accept | receiving party (own account) | – | account acceptance stamp; required before approval unless EXTERNAL_PAPER marker |
| POST /checklist/handovers/:id/clone | creator | – | clone REJECTED/WITHDRAWN record to new PENDING draft (`clonedFromId`) |
| PATCH /checklist/handovers/:id/approve | MGR, ADM (≠ creator, ≠ both parties) | – | state machine; device snapshot frozen at approval; stamp; notify creator/parties; transactional |
| PATCH /checklist/handovers/:id/reject | MGR, ADM (≠ creator, ≠ both parties) | `{ reason }` | terminal; clone path offered |
| POST /checklist/handovers/:id/amendments | MGR, ADM | `{ text }` | append-only, approved records only |

## Reports

| Method & path | Roles | Query | Notes |
| --- | --- | --- | --- |
| GET /checklist/reports/daily | MGR, ADM, ENG (no per-engineer section) | `?date&areaCode?` | FR-036; generated-at/as-of stamps; denominators ended-shifts only excl. excused/seeded; emergency flagged; amendment annotations shown |
| GET /checklist/reports/weekly | **MGR, ADM only** | `?weekStart` (**Saturday**, Cairo; non-Saturday rejected `400 WEEK_START_NOT_SATURDAY`) | FR-037/FR-045/FR-066; per-engineer counts; recurring deduped per device/day; closure definitions; KPI approved-only self-reported |

Print views are client routes over the GET payloads above (research R8, FR-058); no print API.
Print identity: fault report `MNU-DC-F-01` (+ revision/issue only where real); every other
printable = Arabic title + record number + generated-by/at + «نموذج داخلي» — no invented codes.

## Audit (FR-056)

Audited actions (entityType/action): submission create / emergency-create / void; slot
excuse / un-excuse; overdue acknowledge; amendment create (+ amendment-raised fault);
correction request / approve / reject; fault create / occurrence-append / assess / escalate /
clear-escalation / auto-close-created-in-error; handover create / edit / withdraw / accept /
clone / approve / reject / amend; device create / update / deactivate; area relink;
bootstrap run. Each entry snapshots actor id + name + role. Read access:
`GET /activity-logs?scope=checklist` — MGR (checklist scope only), ADM (all), ENG/TECH/USER 403.
Transactional: submit, emergency submit, excuse/un-excuse, amend, correction approve/reject,
void, escalate/clear, handover approve/reject (with notifications + log in the same transaction).

## Navigation labels (FR-061)

ENGINEER (lands on `/checklist/today`): «قوائم اليوم / Today», «السجل / History»,
«الأجهزة / Devices», «بلاغات الأعطال / Faults», «محاضر الاستلام والتسلم / Handovers».
MGR/ADM: one top-level entry «القوائم اليومية / Daily Checklists» → tabs Today, History,
Devices, Faults, Handovers, Reports (manager hamburger adds one entry, not six). AR/EN labels
verified to fit 390 px hamburger.

## Errors specific to this module

- `409 DUPLICATE_CHECK` — names first performer + submittedAt (winner lookup outside aborted txn).
- `409 TEMPLATE_STALE` — registry/template changed since form load; reload required.
- `409 OPEN_FAULT_EXISTS` — manual fault duplicates an open fault; confirm occurrence append.
- `409 SHIFT_NOT_STARTED` / `400 FUTURE_SERVICE_DATE` / `400 LATE_CUTOFF_PASSED` — Cairo window.
- `400 INCOMPLETE_CHECK` — exact-set violations / missing required notes/impact, by itemKey.
- `400 WEEK_START_NOT_SATURDAY`; `400 OCCURRED_AT_IN_FUTURE`; `400 DEVICE_NOT_IN_AREA`.
- `403` — TECH/USER anywhere incl. reference/meta/locations/dashboard leakage; ADM submitting
  any check; MGR routine (non-emergency) submission; ENG reading amendments/per-engineer
  report/audit; creator or party approving own handover.
- `429` — manual fault creation rate limit (FR-054).

## Analyze amendments (2026-12-10)

- Clone: REJECTED only. Daily report has **no** per-engineer section for any role.
  `GET /checklist/engineers` (ENG/MGR/ADM): minimal directory {id,name,nameAr,role} for
  history filter + handover party picker. `GET /checklist/reference` payload: area codes,
  template summaries, shift definitions, item-state/fault-type/impact enums with AR/EN labels.
- Submission/manual-fault bodies enumerated: submission itemResults carry
  `{itemKey,state,note?,downCount?,critical,impactDegree?}`, readings
  `{readingKey,value,note?,critical,impactDegree?}`, plus optional `affectedServices`,
  `affectedUsers`, `actionsTakenKinds[]` applied to auto-raised faults; manual fault body =
  entered MNU-DC-F-01 fields (reporter fields rejected if present). MaintenanceRequest title
  derives as «بلاغ عطل <device/facility label> — <fault number>» (≤160 chars), locationId =
  area location. Assess endpoint also accepts `impactDegree` re-assessment (stamped).
- Validation matrix: area/template/shift consistency enforced (DC_MAINTENANCE evening →
  400 `SLOT_NOT_EXPECTED`); excuse/emergency/submission on non-expected or pre-module-start
  slots → 400 `SLOT_NOT_EXPECTED`; submission on excused slot → 409 `SLOT_EXCUSED`;
  emergency on excused slot refused until un-excused; inspectedAt must lie within
  [shift start, min(now, cutoff)] else 400; idempotency key reused with a different payload
  → 409 `IDEMPOTENCY_KEY_REUSED`; same-performer resubmit with different answers returns the
  existing submission flagged `ownSubmission:true` plus `payloadDiffers:true` (never silent).
- Zod schemas cover every route incl. GET query strings and acknowledge/accept/clone bodies.
  Transactional list additionally: handover create/edit/withdraw/accept/clone/amend, fault
  assess, correction request, device/area writes, bootstrap run.
- Meta: `roles` will include `ENGINEER` for every authenticated role (role name only — the
  permission test asserts no checklist keys beyond that). Locations: TECH/USER keep existing
  rules and may see the two area location rows as ordinary locations (no checklist data);
  ENGINEER sees only those two.
