# Feature Specification: Daily Checklist — Data Center & CCTV Monitoring Room

**Feature Branch**: `002-maintenance-only` (both specs live on this branch for now; 002 is
implemented first)

**Created**: 2026-12-10

**Status**: Clarified + Goldfish remediation applied (2026-12-10) — ready for Tasks

**Input**: User description: "Add the doctor's daily checklist system into CampusCare as an
independent module: engineers log in with their own accounts and run the daily
receiving/maintenance check on the Data Center and the CCTV monitoring room, on the same devices
on record; every check is stamped with who did it and when; the data feeds daily/weekly
reports, statistics and printable reports; a critical finding raises a fault report to act on;
the work must be visible to management."

## Context and Source Forms

This module digitizes six paper forms supplied by the supervisor (2026-12-08 voice notes +
form images). It is integrated into CampusCare (after spec 002 removes Lost & Found) as an
independent module with its own pages, permissions and data, so it could be separated later
without redesign. Students/employees never see it.

Source forms:

1. **DC fault report** نموذج بلاغ عطل لمركز البيانات (document MNU-DC-F-01) — supplied in two
   near-identical versions differing only in the second signature block (مدير مركز التحول
   الرقمي vs. فريق الدعم الفني (مركز البيانات)).
2. **CCTV handover minutes** محضر استلام وتسلم غرفة المراقبة بالكاميرات — general info,
   equipment list, 9 maintenance tasks, operational-performance checks, KPIs, undertakings,
   notes/recommendations, senior-management approval.
3. **CCTV daily receiving form** نموذج الاستلام اليومي لغرفة المراقبة بالكاميرات — morning/
   evening shift, general state, 7 systems, room environment, UPS readings, notes/actions.
4. **DC daily receiving form** نموذج الاستلام اليومي لمركز البيانات — shifts 08:00–16:00 and
   16:00–24:00, general state, 8 systems, CRAC cooling, UPS readings, notes/actions.
5. **DC daily maintenance form** نموذج الصيانة اليومية لمركز البيانات — temperature allowed
   18–27 °C, humidity 40–60 %, 6 systems (works efficiently / partially / not working), cooling
   incl. water-leak check, UPS incl. alarms/faults, corrective actions, two signatures.

### Form cleanup decisions (forms are cleaned, not copied blindly)

- **One fault-report form**: the two MNU-DC-F-01 versions merge into one; the second-party
  signature becomes the handling stamp of the maintenance workflow (manager queue, FR-031).
  Manager approval stamps apply to handover minutes only (FR-032).
- **CCTV handover equipment list replaced**: the paper list inside the CCTV handover is a Data
  Center list (servers, SAN/NAS, core switches, routers, firewall, load balancer, backup) —
  clearly misplaced. The handover instead lists the CCTV area's registered devices (FR-005),
  whose seed categories come from the CCTV daily form: NVR/DVR recorders, storage/NAS,
  monitoring screens/video wall, network switches/PoE, CCTV cameras, VMS, UPS.
- **CCTV operational-performance items adapted**: paper items about servers, firewall IDS/IPS
  and backup-restore belong to the Data Center. The CCTV handover checks: recording continuity,
  playback/retention availability, camera availability, network/link stability, display wall,
  storage capacity headroom, UPS/power stability, cooling/temperature, access control to the
  room. The 9 maintenance tasks are kept where CCTV-relevant (periodic maintenance per plan,
  camera system updates/records, network integrity, firewall settings review, backup test,
  UPS/generator check, cooling check, fire-detection test, access-control verification).
- **Broken KPI dropped**: the handover KPI "average power consumption (KW) ≥ 95 %" is
  incoherent as written and is not carried over; power is recorded as UPS load % in daily
  checks. Retained KPIs: availability/uptime ≥ 99.9 %, room temperature 18–27 °C, network
  latency ≤ 5 ms.
- **Duplicates collapsed**: CCTV daily form asks temperature/humidity twice (general state and
  environment section) and NVR/storage/network status twice (general state and systems table).
  The digital form records each once; the general (overall) state is **derived** (FR-009/FR-011),
  never entered or overridden; only an optional overall note is entered.
- **DC system list harmonized**: receiving form lists 8 systems, maintenance form 6 (PDU/BMS/
  Monitoring merged, Backup dropped). Both digital templates check the same registered DC
  systems, seeded as: Servers, Storage (SAN/NAS), Core Switches, Routers, Firewall, PDU,
  Backup System, Monitoring/BMS.
- **One status vocabulary**: paper forms mix يعمل بكفاءة/يعمل/لا يعمل, يعمل بكفاءة/يعمل
  جزئيًا/لا يعمل, سليم/يوجد ملاحظات, جيد/يحتاج صيانة/غير فعال, مناسب/ملاحظات. Digitally every
  checked item uses exactly three states — **يعمل بكفاءة (OK) / يعمل جزئيًا — يحتاج صيانة
  (PARTIAL) / لا يعمل (DOWN)** — plus a note (required for PARTIAL and DOWN, FR-012). Yes/no
  maintenance tasks in the handover keep done/not-done.
- **Paper bookkeeping automated**: form number, date, day, shift and responsible-person fields
  are system-generated/stamped from the signed-in account and submission time, never typed.
  Handwritten signature blocks become account stamps (name + role + timestamp); daily checks
  carry the performer stamp only, handovers also the manager-approval stamp (FR-032).
- **No invented document codes**: the only real document code in the source material is
  MNU-DC-F-01 (fault report). Every other printable carries its Arabic title + system record
  number + generated-by/generated-at stamp, marked «نموذج داخلي» (internal form) where a code
  would otherwise sit (FR-058). Revision/issue fields appear only where they are real
  (MNU-DC-F-01, and only if present on the source form).

## Clarifications

### Session 2026-12-10

Product owner approved all recommendations:

- Q6 (FR-002): Engineers get a NEW dedicated ENGINEER role; Maintenance Manager/Admin view and
  approve only — they do NOT perform checks. *(Amended by Goldfish remediation below: a manager
  may perform an emergency check only; admin still never performs.)*
- Q7 (FR-031): A critical finding auto-creates the fault/maintenance ticket the moment the check
  is submitted; it enters the manager's queue for assignment directly (no approval gate on
  creation, not a direct work order bypassing the manager).
- Q8 (FR-032): Manager approval is mandatory ONLY for handover minutes
  (محضر الاستلام والتسلم); daily checks are final on submission (manager views; performer stamp
  only).
- Q9 (FR-033): A submitted check is LOCKED immediately; corrections are manager amendment notes,
  audited; a second check for the same area/shift is BLOCKED, showing who performed the first.
  *(Amended by Goldfish remediation below: amendment notes remain, and a structured correction
  workflow + void-and-replace are added; the lock itself is unchanged.)*
- Q10 (FR-034): CCTV shifts = DC shifts (08:00–16:00 / 16:00–24:00); checks expected every
  calendar day including weekends/holidays; DC maintenance check is daily like receiving.
  *(Amended/clarified by Goldfish remediation below: DC maintenance is once daily, morning
  shift only — 5 expected checks/day, not one maintenance check per shift.)*

### Session 2026-12-10 — Goldfish remediation (owner decisions, binding)

Two zero-context reviewers attacked spec+plan; the owner approved fixing all findings with the
decisions below. Where these amend Q6/Q9/Q10, the amendment is explicit and the amended rule
governs:

- **Schedule (amends Q10)**: DC maintenance runs **once daily, morning shift**. Expected checks
  = **5/day** (35/week): DC receiving ×2 shifts, CCTV receiving ×2 shifts, DC maintenance ×1
  (morning). There is no evening DC maintenance slot.
- **Absence / excused (new)**: when no engineer is on duty, the manager marks the expected slot
  **«excused — no engineer on duty»** with a reason. Excused slots are excluded from the
  compliance denominator and shown separately (FR-042).
- **Emergency check (amends Q6)**: the manager may perform an **emergency** check when no
  engineer is available, stamped distinctly as manager-performed. Admin still never performs.
  Emergency checks are flagged in reports and never counted as engineer performance (FR-043).
  Routine manager performance remains forbidden.
- **Late cutoff (new)**: a late submission is accepted until **end of the next calendar day**
  (Africa/Cairo) after the service date; after that the slot is permanently missed and
  submission is refused (exceptions only via the manager amendment path on the record of the
  missed slot/report annotation, FR-044). Report denominators count only shifts already ended
  at generation; reports are stamped generated-at/as-of; after the cutoff, regeneration is
  stable (FR-044/FR-045).
- **Reporting week**: **Saturday–Friday**, Africa/Cairo; `weekStart` is a Saturday (FR-045).
- **Engineer visibility**: engineers see the **whole team's** checks. Per-engineer reports are
  manager/admin only. Amendment notes are manager/admin only — an engineer reading a submission
  never receives amendments (FR-048).
- **Correction workflow (amends Q9)**: engineer requests a correction with a reason → manager
  approves/rejects → the corrected value **overlays** the original in reports/aggregates while
  the original is retained in audit. A ticket auto-created in error auto-closes as «created in
  error». A wholly wrong check can be **voided and replaced** (audited; original retained
  voided; slot freed) (FR-046).
- **Persistent fault**: while a fault for the same device/facility item is open, a repeat
  critical finding **appends an occurrence** (timestamp, check link, note) to the existing
  fault/ticket and notifies only on first creation and on escalation/age — it does not create
  a new ticket. A new ticket is created only after closure, linked via `previousFaultReportId`
  as a true recurrence (FR-047).

All other Goldfish fixes are distributed into FR-042–FR-066, the stories, edge cases, entities
and success criteria below, and mirrored in plan/research/data-model/contracts/quickstart.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Engineer runs the Data Center daily check (Priority: P1)

An engineer signs in with his own account, lands on today's board (5 slots), picks the Data
Center and the current shift, and completes the daily receiving check (and, in the morning
shift, the once-daily maintenance check): derived overall state, each registered DC system in
the three-state vocabulary, temperature/humidity readings, cooling (CRAC) and UPS readings,
access-control/fire-alarm/CCTV state, notes and actions taken. Submitting stamps the check
with his name, the inspected-at time and the submission time.

**Why this priority**: This is the core of the doctor's request — the daily DC check, done by a
named engineer, on the record.

**Independent Test**: With a seeded engineer account and seeded DC devices, complete and submit
a morning-shift receiving check; verify it appears in history stamped with engineer + times and
that every form section is represented.

**Acceptance Scenarios**:

1. **Given** a signed-in engineer, **When** he opens today's Data Center check for the current
   shift, **Then** he sees the receiving template prefilled with the registered DC systems and
   facility sections (cooling, UPS, safety systems); the overall state is shown derived, not
   entered.
2. **Given** a completed check with all items answered, **When** he submits, **Then** the check
   is stored with his identity, date, shift, inspected-at and submission timestamps, and
   appears in the DC history and the manager's view immediately.
3. **Given** an item marked PARTIAL or لا يعمل, a reading outside its allowed range, or any item
   flagged critical, **When** he tries to submit without a note (and impact, if critical) for
   that item, **Then** submission is refused with a clear message naming the item.
4. **Given** the daily maintenance template (morning shift only), **When** he completes it,
   **Then** temperature is judged against 18–27 °C and humidity against 40–60 %, out-of-range
   values are visibly flagged, and corrective actions can be recorded.
5. **Given** the evening shift, **When** he opens today's board, **Then** there is no DC
   maintenance slot — the board shows exactly 5 slots for the day.

---

### User Story 2 - Engineer runs the CCTV room daily check (Priority: P1)

The same engineer (or the CCTV-responsible engineer) completes the CCTV monitoring room daily
receiving check per shift: registered CCTV systems (NVR/DVR, storage, screens, switches/PoE,
cameras, VMS, UPS) in the three-state vocabulary, room temperature/humidity, ventilation/
air-conditioning state, room cleanliness/cable organization, UPS charge/load/runtime readings,
notes and actions. Roll-up items (e.g. cameras) also capture a down-count (FR-060).

**Why this priority**: The second area the doctor named; the module is incomplete without it.

**Independent Test**: With seeded CCTV devices, submit a CCTV shift check and verify stamping,
history and manager visibility as in Story 1.

**Acceptance Scenarios**:

1. **Given** a signed-in engineer, **When** he opens today's CCTV check, **Then** the template
   lists the registered CCTV systems and the environment/UPS sections from the paper form,
   without the paper form's duplicated questions.
2. **Given** a submitted CCTV check, **When** the manager opens the module, **Then** he sees it
   with engineer, shift, times and any PARTIAL/DOWN items highlighted.
3. **Given** another engineer's submitted check, **When** an engineer opens history, **Then**
   he sees the whole team's checks — but no amendment notes and no per-engineer report.

---

### User Story 3 - Critical finding becomes a fault ticket (Priority: P1)

When a check finds something critical — a system لا يعمل, an out-of-range reading, or an item
the engineer flags critical (including a flagged OK/PARTIAL item or a facility item) — a fault
report is raised from that finding, linked to the device/facility item and to the check that
discovered it, carrying the MNU-DC-F-01 fields that are knowable at that moment; fields that
cannot be known yet (expected downtime, work impact) stay explicitly not-assessed until a
named person assesses them — never fabricated. It enters the maintenance workflow so it is
acted on and tracked to closure, and management is notified. A repeat finding while the fault
is still open appends an occurrence instead of spamming the queue (FR-047).

**Why this priority**: The doctor's explicit chain: check → critical → بلاغ → action. Without
it the checklist is a diary, not a system.

**Independent Test**: Submit a check with one DOWN system; verify a linked fault ticket exists
with the finding's data, the manager is notified, and the ticket can be worked to closure while
the originating check shows its (derived) status. Submit the next shift's check with the same
device still DOWN; verify an occurrence is appended and no second ticket is created.

**Acceptance Scenarios**:

1. **Given** a check containing a critical finding with no open fault for that device/item,
   **When** it is submitted, **Then** a fault ticket linked to the device and check is created
   automatically at submission and enters the manager's queue for assignment directly (FR-031),
   and the manager/admin are notified.
2. **Given** an open fault for the same device/item, **When** a later check finds it critical
   again, **Then** an occurrence (timestamp, check link, note) is appended to the existing
   fault/ticket, no new ticket is created, and notification fires only on escalation/age rules.
3. **Given** an open fault ticket from a check, **When** its status changes in the maintenance
   workflow, **Then** the originating check and device history reflect the current status
   (derived on read, FR-064).
4. **Given** a fault raised manually (not from a check), **When** an engineer/manager/admin
   files it with the MNU-DC-F-01 fields, **Then** it is numbered, stamped and tracked
   identically, subject to FR-054 validation and the same open-fault occurrence rule.
5. **Given** a completed fault-origin request, **When** the reporting engineer opens it,
   **Then** he can confirm or reopen it; service feedback is not collected for fault-origin
   requests (FR-065).

---

### User Story 4 - Management sees the work: today, missed checks, history (Priority: P2)

The maintenance manager (and admin) opens the module and immediately sees: today's 5 expected
checks and which are done, pending, missed or excused; who performed each check and when
(emergency manager-performed checks flagged); open critical findings and fault tickets; an
overdue-previous-days strip that persists until acknowledged; and full searchable history per
area, device, engineer and date. The work is visible without asking anyone. There is no
scheduler: missed/overdue state is derived on read and surfaced on the dashboard/today board
and as a manager login badge/banner (FR-050) — no missed-check push notification is promised.

**Why this priority**: "المهم الشغل يبقى ظاهر وباين" — visibility is the doctor's stated point.

**Independent Test**: Seed a mix of done/pending/missed/excused checks; verify the manager
dashboard and history filters show them correctly; verify a student account sees no module at
all, including via meta/locations/dashboard payloads.

**Acceptance Scenarios**:

1. **Given** a shift whose check was not submitted, **When** the shift ends, **Then** the check
   shows as missed/overdue to manager and engineers; a late submission within the cutoff
   (end of next calendar day) is stamped with its real time and marked late — backdating is
   impossible; after the cutoff submission is refused and the slot stays permanently missed.
2. **Given** no engineer on duty, **When** the manager marks the slot excused with a reason
   (or performs an emergency check), **Then** the slot shows excused (excluded from compliance,
   shown separately) or done-emergency (flagged, not engineer performance).
3. **Given** a student/employee account, **When** they sign in, **Then** no checklist entry,
   page, data or notification is accessible to them, including by direct URL/API call and
   including meta, locations and dashboard payloads.
4. **Given** any device, **When** its history is opened, **Then** every check result, reading
   and fault ticket for that device is listed chronologically.
5. **Given** a submitted check with a wrong value, **When** the engineer requests a correction
   and the manager approves it, **Then** reports/aggregates use the corrected value, the
   original remains in audit, and any ticket auto-created in error is auto-closed as
   «created in error».

---

### User Story 5 - Daily/weekly reports, statistics and print (Priority: P2)

Manager/admin generates a daily report (per area: checks done/missed/excused, item states,
readings vs. ranges, critical findings, faults raised/closed) and a weekly report
(Saturday–Friday; compliance %, per-area completion, per-engineer counts — manager/admin only,
recurring PARTIAL/DOWN items deduped per device/day, temperature/humidity trend, fault counts
and closure times, KPI attainment where recorded from approved handovers). Denominators count
only shifts already ended at generation, exclude excused and seeded records, and every report
is stamped generated-at/as-of. Any single check, fault report or handover can be printed in an
official Arabic layout resembling the paper forms (university header; MNU-DC-F-01 only on the
fault report; other printables carry title + record number + generated-by/at and «نموذج
داخلي»; stamps instead of signatures).

**Why this priority**: Reports are how the doctor and senior management consume the data;
printability replaces the paper file.

**Independent Test**: Seed two weeks of checks including faults; generate daily and weekly
reports and print one check, one fault report and one handover; verify numbers match the
underlying records and the print acceptance criteria (FR-058).

**Acceptance Scenarios**:

1. **Given** submitted checks, **When** the daily report for a date is generated, **Then** its
   counts and readings match the stored checks for that date exactly, with excused/emergency/
   seeded handling per FR-045/FR-057 and a generated-at/as-of stamp.
2. **Given** a Saturday–Friday week of data, **When** the weekly report is generated, **Then**
   compliance, recurring issues and fault statistics are computed from stored records only,
   per FR-066 definitions; regenerating after the late cutoff yields identical figures.
3. **Given** any submitted check/fault/handover, **When** printed, **Then** the printout shows
   all recorded fields (unassessed fields blank, never fabricated), who/when stamps, any
   amendments/corrections, and the document identity defined in FR-058.

---

### User Story 6 - Device registry and handover minutes (Priority: P2)

Admin/manager maintains the registry of DC and CCTV devices/systems (name AR/EN, category
AR/EN, model, serial number, quantity where relevant, area, location, status, notes). The same
registry feeds the daily checks and the handover minutes: when responsibility for the CCTV
room (or DC) is handed over, a handover record is created listing the registered devices with
their condition (جيد/يحتاج صيانة/غير فعال mapped to the three-state vocabulary), the
maintenance tasks, operational-performance checks, KPIs (self-reported, labeled as such, with
source and period), undertakings, notes/recommendations, handing-over and receiving parties
(receiving-party account acceptance, or an explicit external-party paper-signature marker),
and management approval by someone who is neither creator nor either party. The device
snapshot is taken at approval (FR-053).

**Why this priority**: "نفس الجهاز اللي أنا مستلمه هو نفسه اللي هعمل عليه التشيك" — one
registry linking receiving, daily checks and faults.

**Independent Test**: Add a device to the CCTV registry; verify it appears in the next CCTV
check and in a new handover; complete a handover, approve it, and print it.

**Acceptance Scenarios**:

1. **Given** a newly registered active device, **When** the next check for its area is opened,
   **Then** the device appears as a check item; deactivated devices stop appearing in new
   checks but remain in past submissions unchanged.
2. **Given** a handover in progress, **When** it is approved, **Then** it records both parties
   (with acceptance/marker), the device-condition snapshot as of approval, tasks, KPIs and
   approval stamp, and is printable and immutable thereafter.
3. **Given** a rejected handover, **When** the creator acts on it, **Then** he can clone it to
   a new draft (the rejected record stays terminal and auditable).

---

### Edge Cases

- Two engineers submit the same area/template/shift/date check concurrently: exactly one wins;
  the other gets a duplicate response naming the first performer (FR-019/FR-051); the system
  never silently overwrites. A retry of one's own successful submission is idempotent
  (`ownSubmission: true`), not an error storm.
- A check started before shift end but submitted after: stamped with real inspected-at and
  submitted-at times, marked late per the template's on-time window (FR-049); the shift it
  belongs to stays explicit. Submission after the late cutoff is refused (FR-044).
- No engineer on duty: manager excuses the slot with reason or performs a flagged emergency
  check; neither silently counts as engineer performance (FR-042/FR-043).
- Readings at exact range boundaries (18.0/27.0 °C, 40/60 %) are in-range; readings outside
  the pinned plausibility bands (FR-059) are rejected at entry.
- A device deactivated or renamed after checks exist: past submissions keep the name/state as
  recorded (snapshot), history stays readable. A registry change mid-shift makes an open form
  stale: submission is refused with a TEMPLATE_STALE response and the engineer reloads the
  current template — answers are never silently remapped (FR-051).
- A fault ticket closed while the next check still finds the device DOWN: a new fault is
  raised, linked as a true recurrence (`previousFaultReportId`). While it is still open,
  repeat findings append occurrences only (FR-047).
- A correction reveals a critical finding was recorded in error: the auto-ticket auto-closes
  «created in error» and is excluded from closure statistics (FR-046/FR-066). A wholly wrong
  check (wrong area/shift) is voided and replaced; the voided original is retained.
- Engineer account deactivated: past checks keep his name; he can no longer sign in or submit.
- Checks are expected every calendar day including weekends/holidays (FR-034), so no day is
  "not-expected" unless the module's start date has not been reached. Seeded sample checks are
  marked seeded, sit only in expected slots, and are excluded/labeled in compliance
  (FR-057) — they never fabricate or erase a real obligation.
- Notifications for critical findings go to manager/admin even outside shift hours; repeat
  occurrences notify only on escalation/age; no notification goes to students/employees.
  Notification links land each role on a page that role can open (FR-065).
- Printouts must not expose data the printing role cannot see on screen (amendments and
  reporter contact fields are stripped for engineers everywhere, including print).
- Reading truthfulness is **trust-based**: the system records what the engineer entered and
  stamps who/when; it cannot verify the engineer physically read the device. No evidence
  (photo/sensor) guarantee is claimed (see SC-003).

## Requirements *(mandatory)*

### Functional Requirements

**Access and roles**

- **FR-001**: The checklist module MUST be visible and accessible only to checklist-authorized
  roles (ENGINEER, MAINTENANCE_MANAGER, SUPER_ADMIN); Student/Employee and Technician MUST
  have no access by UI, direct URL or API — including via meta, locations and dashboard
  payloads (FR-048).
- **FR-002**: Engineers MUST get a **new dedicated `ENGINEER` role** (Clarify Q6); they do not
  use the TECHNICIAN role. Only ENGINEER accounts perform routine checks. Maintenance Manager
  and Admin view and approve; the manager may perform an **emergency** check only (FR-043,
  amending Q6); Admin MUST NEVER perform a check.
- **FR-003**: Every engineer MUST sign in with his own username/password account; shared
  accounts MUST NOT be needed or seeded. (Engineer names heard in the voice notes — Mostafa,
  Ahmed Bahgat, Ahmed Sayed Abdel Ghafour — are unconfirmed; seed uses clearly-marked demo
  engineer accounts until real names are confirmed.) Engineer accounts MUST carry an Arabic
  display name (`nameAr`) for print stamps, or the stated fallback applies (FR-062).
- **FR-004**: Manager and Admin MUST be able to view all checks, reports, statistics, devices
  and handovers; device-registry management MUST be restricted to Manager/Admin. Engineers see
  the whole team's checks and faults within the exact scope of FR-048; per-engineer reports
  and amendment notes are Manager/Admin only.

**Device registry and areas**

- **FR-005**: System MUST maintain a device/system registry for two areas — Data Center
  (مركز البيانات) and CCTV Monitoring Room (غرفة المراقبة بالكاميرات) — each device with name
  (Arabic + English), category (Arabic + English, FR-062), model, serial number, quantity
  where relevant, area, linked location, active flag and notes. Areas reuse the existing
  Locations data for building/room. Granularity (individual unit vs category roll-up) and
  model/serial recording follow FR-060.
- **FR-006**: Seed/bootstrap MUST create the two areas and the form-derived systems: DC —
  Servers, Storage (SAN/NAS), Core Switches, Routers, Firewall, PDU, Backup System,
  Monitoring/BMS; CCTV — NVR/DVR, Storage/NAS, Monitoring Screens/Video Wall, Network
  Switches/PoE, CCTV Cameras, VMS, UPS — with realistic quantities and custody data (no blank
  custody rows; FR-060). Production creation is by the idempotent bootstrap, not the demo
  seed (FR-057).
- **FR-007**: Each device MUST have a history view: every check result, reading and fault ticket
  recorded against it, chronologically. Opening a device MUST offer entry to its area's current
  check (the doctor's "icon inside the device" flow).

**Checklist templates and submission**

- **FR-008**: System MUST provide these templates: DC daily receiving, DC daily maintenance
  (morning shift only), CCTV daily receiving. Template item lists combine the area's active
  registered devices with the form's fixed facility sections; there is no custom template
  builder in this feature. Each template definition pins its items, reading definitions with
  plausibility bands and allowed ranges (FR-059), and its on-time window (FR-049).
- **FR-009**: DC receiving template MUST cover: registered systems (three-state + note);
  temperature and humidity readings; access-control, fire/smoke-alarm and CCTV-system state;
  cooling — CRAC/In-Row state, supply-air temperature, return-air temperature, filters/
  cleaning state; UPS — operating state, battery charge %, current load %, battery temperature;
  notes and actions taken. The **overall state is derived** — DOWN if any item is DOWN or any
  reading is out of range, else PARTIAL if any item is PARTIAL, else OK — with **no engineer
  override**; an optional overall note may be entered.
- **FR-010**: DC maintenance template MUST cover FR-009's sections plus: allowed-range judgment
  (temperature 18–27 °C, humidity 40–60 %), water-leak absence check, UPS alarms/faults check,
  and general notes with corrective actions. It is expected **once daily in the morning shift**
  (FR-034).
- **FR-011**: CCTV receiving template MUST cover: registered CCTV systems (three-state + note,
  down-count for roll-ups per FR-060); room temperature and humidity readings; ventilation/
  air-conditioning state; room cleanliness and cable organization; UPS — operating state,
  battery charge %, current load %, backup runtime (minutes); notes and actions taken. Overall
  state derived exactly as FR-009, no override, optional overall note.
- **FR-012**: Every checked item MUST use the harmonized three-state vocabulary يعمل بكفاءة /
  يعمل جزئيًا — يحتاج صيانة / لا يعمل. A note MUST be required when the state is PARTIAL or
  DOWN, and whenever the item is flagged critical (any state). Facility items follow the same
  rule.
- **FR-013**: Numeric readings MUST validate against the pinned plausibility bands in the
  template definition table (FR-059) and MUST be flagged in-range/out-of-range against their
  allowed range where one is defined (DC/CCTV temperature 18–27 °C; humidity 40–60 %).
  An out-of-range reading MUST require a note; a reading flagged critical MUST also require
  note + impact (FR-063). Boundary values are in-range.
- **FR-014**: Checks MUST be organized by date and shift (morning 08:00–16:00, evening
  16:00–24:00, Africa/Cairo) for **both** areas (Clarify Q10). Form number, date, day, shift
  and performer MUST be system-stamped, never typed. Inspected-at and submitted-at are both
  recorded (FR-049).
- **FR-015**: Submission MUST require every template item answered (exact-set validation,
  FR-051). Draft behavior is defined, not optional: drafts are client-only per FR-055 and
  MUST NOT count as a performed check in reports or compliance.
- **FR-016**: Every submitted check MUST permanently record performer identity (with Arabic
  name snapshot), inspected-at, submission timestamp, area, template, shift, item
  states/notes and readings as recorded (snapshot of device names), regardless of later
  registry edits. Approved corrections overlay values for reporting without erasing the
  original (FR-046).
- **FR-017**: Expected checks MUST be derivable for any date: **5/day** — DC receiving
  (morning+evening), CCTV receiving (morning+evening), DC maintenance (morning only) — every
  calendar day including weekends/holidays (FR-034). Each expected slot is in exactly one
  state: **done** (with an emergency-performed flag when FR-043 applies), **pending** (shift
  not ended), **missed** (shift ended, not submitted, not excused), **excused** (FR-042), or
  **not-expected** (before the module start date).
- **FR-018**: Late submission MUST be allowed within the cutoff (FR-044), stamped with real
  times and marked late against the template's on-time window (FR-049); backdating MUST be
  impossible.
- **FR-019**: A duplicate submission for the same area/template/shift/date MUST be **blocked**,
  showing who performed the first check and when (FR-033); silent overwrite is forbidden.
  Race and retry semantics are defined in FR-051.
- **FR-020**: A submitted check MUST be **locked immediately** (FR-033). Corrections follow
  FR-046; manager amendment notes may also be appended — never edits to the recorded results —
  each audited (who, when, text) and visible to Manager/Admin **only** (engineers never
  receive amendments, FR-048). An amendment may raise a linked fault and annotate report
  counts (FR-052). All checklist actions in the enumerated set (FR-056) MUST be written to the
  existing activity log.

**Critical findings and fault reports**

- **FR-021**: A finding is critical when an item is لا يعمل, a reading is out of range, or the
  engineer flags it critical — including a flagged OK/PARTIAL item, a flagged in-range
  reading, and facility items. Critical findings MUST be highlighted in the check, the manager
  view and reports. Note + impact are required on **any** critical flag (FR-063).
- **FR-022**: Each critical finding MUST, at check submission, either create a fault
  report/ticket linked to the device (or facility item) and the originating check, entering
  the manager's maintenance queue (FR-031), **or**, if an open fault already exists for the
  same device/facility item, append an occurrence to that fault/ticket (FR-047). No critical
  finding is dropped.
- **FR-023**: Fault reports MUST carry the MNU-DC-F-01 fields: report number (system-generated),
  reporter (stamped), report date/time (stamped), reporter department/internal phone/email
  (from profile only, FR-054; contact fields stripped for engineers other than the reporter,
  FR-048), fault type (Server, Storage, Network, Firewall, Backup, Cooling, UPS, Other —
  humidity and other facility findings map per the table in FR-063), description, fault
  occurrence date/time, service-impact degree (منخفض/متوسط/مرتفع/حرج), affected
  services/systems, actions already taken (restart, service check, log review, workaround,
  escalation to technical support, other), impact (affected users count, expected downtime
  <1h / 1–4h / >4h, work impact none/minor/medium/major — each nullable-until-assessed per
  the provenance rules in FR-063, printed blank when unassessed, never fabricated), final
  status (**derived on read** from the linked request/work order, FR-064: resolved & service
  restored / in progress / escalated / closed), and signature stamps.
- **FR-024**: Fault reports MUST also be raisable manually by ENGINEER, MAINTENANCE_MANAGER and
  SUPER_ADMIN without a check, with identical numbering, fields and tracking, subject to
  FR-054 validation and the FR-047 open-fault occurrence rule.
- **FR-025**: Manager and Admin MUST be notified of every newly created critical fault;
  repeat occurrences notify only on escalation/age (FR-047); assignees MUST be notified per
  existing maintenance notification behavior. Notification link targets are role-correct
  (FR-065). No checklist notification may reach Student/Employee accounts.
- **FR-026**: Device and check views MUST show linked fault tickets with live (derived) status
  and occurrence history; closing a ticket MUST NOT alter the originating check's recorded
  finding.

**Handover minutes**

- **FR-027**: System MUST support handover records (محضر استلام وتسلم), subject to mandatory
  manager approval before they are final (FR-032), for the CCTV room and the Data Center:
  record number, issue date, issuing party, assignment reference, handover/receiving dates,
  department, location, handing-over and receiving persons, record type and purpose (including
  نقل عهدة), area state at handover (يعمل بكفاءة/يعمل جزئيًا/متوقف), general notes. Party
  acceptance, approver separation, editing/withdrawal and clone-on-rejection follow FR-053.
- **FR-028**: A handover MUST list the area's registered devices with model, serial number (or
  explicit «غير مسجل / not recorded», FR-060), quantity, condition (three-state vocabulary)
  and notes — **snapshotted at approval** (FR-053), so the approved record shows custody as
  approved, not as first drafted.
- **FR-029**: A handover MUST include the maintenance-task checklist (done/not-done), the
  operational-performance checks (cleaned per the decisions above), KPI values vs. targets
  (uptime ≥ 99.9 %, temperature 18–27 °C, network latency ≤ 5 ms) labeled **self-reported**
  with source and measurement period and validated ranges (FR-053/FR-059), undertakings/
  suggestions, notes/recommendations, and management-approval stamp.
- **FR-030**: Approved handovers MUST be immutable (corrections via a new record or audited
  manager amendment note per FR-020/FR-052) and printable. A handover without manager approval
  is not final and MUST be visibly marked pending approval; only approved handovers feed
  report KPI attainment.

**Clarified operating rules**

- **FR-031**: A critical finding MUST auto-create its fault/maintenance ticket **the moment the
  check is submitted** (Clarify Q7), unless FR-047 occurrence-append applies. A newly created
  ticket enters the manager's queue for assignment directly — there is no approval gate on
  creation, and it is not a direct work order bypassing the manager.
- **FR-032**: Manager approval is **mandatory only for handover minutes**
  (محضر الاستلام والتسلم) (Clarify Q8). Daily checks are final on submission; the manager views
  them and the stamp is the performer's only (emergency checks carry the manager-performer
  stamp, FR-043).
- **FR-033**: A submitted check is **locked immediately** (Clarify Q9, as amended); the engineer
  cannot edit it directly. Change paths are exactly: manager amendment notes (FR-020/FR-052),
  the correction workflow and void-and-replace (FR-046). A second check for the same
  area/template/shift/date is blocked, showing who performed the first.
- **FR-034**: CCTV shifts equal DC shifts (**08:00–16:00 / 16:00–24:00**) (Clarify Q10, as
  amended). Checks are expected **every calendar day including weekends/holidays**. DC
  maintenance is **once daily, morning shift only**; receiving checks run both shifts in both
  areas. Total **5 expected checks/day, 35/week**.
- **FR-035**: (Reserved numbering; module language follows spec 002 FR-020: bilingual
  Arabic/English UI. Printed forms are Arabic official layout regardless, matching the paper
  forms. Navigation labels/landing routes are enumerated in FR-061.)

**Reports, statistics, print**

- **FR-036**: Daily report per area MUST show: expected/done/missed/excused checks by shift
  (emergency-performed flagged), performers and times, item-state summary, readings vs.
  allowed ranges, critical findings, fault tickets raised/still open/closed that day
  (definitions FR-066), generated-at/as-of stamp, and seeded-record labeling (FR-057).
- **FR-037**: Weekly report (Saturday–Friday, FR-045) MUST show: compliance % (done ÷
  denominator per FR-045) overall and per area; **per-engineer counts** (performed / late /
  critical findings — counts, not a fabricated per-engineer %; excused and emergency checks
  excluded from engineer performance; Manager/Admin only); recurring PARTIAL/DOWN items ranked
  by frequency deduped per device/day; temperature/humidity trend summary with out-of-range
  occurrences; fault tickets raised/closed and average closure time (FR-066); KPI attainment
  from approved handovers only, labeled self-reported.
- **FR-038**: All report numbers MUST be computed from stored records at generation time
  (constitution Principle II), applying approved-correction overlays (FR-046) and amendment
  annotations (FR-052); no hardcoded or manually entered statistics.
- **FR-039**: Any single check, fault report (showing document code MNU-DC-F-01), handover,
  daily report and weekly report MUST be printable in an official Arabic layout with university
  identity, recorded fields, and who/when stamps in place of handwritten signatures, meeting
  the concrete A4 acceptance criteria in FR-058.
- **FR-040**: History MUST be filterable by area, template, shift, engineer, device, date range
  and presence of critical findings; lists MUST be paginated. Engineers filtering history see
  the whole team (FR-048) minus stripped fields.

**Seed and demo**

- **FR-041**: Seed MUST create the two areas, form-derived devices (FR-006), **at least two**
  demo engineer accounts in a plausible rotation (the 5 daily checks split across engineers —
  never one person doing all 5), and a small set of sample submitted checks/faults across
  recent days so reports and dashboards are demonstrable; demo data only via seed, per
  constitution, and subject to FR-057 (seeded marking, reseed-before-showcase, production
  refusal).

**Goldfish remediation requirements**

- **FR-042**: **Excused slot**: a Manager (not Admin acting as performer; admin may also excuse
  as manager-equivalent approver — excusing is not performing) may mark an expected slot
  «excused — no engineer on duty» with a mandatory reason, before or after shift end but not
  after a check has been submitted for that slot. Excused slots are excluded from compliance
  denominators, shown separately in board/reports, audited, and reversible only by an audited
  un-excuse before the late cutoff. An excused slot accepts no submission unless un-excused.
- **FR-043**: **Emergency check**: only a Maintenance Manager may submit an emergency check for
  a slot with no engineer available, with a mandatory emergency reason. It is stamped
  distinctly manager-performed (performer role shown on board, history, reports and print),
  flagged in reports, excluded from per-engineer performance, and counts as done for area
  compliance. Admin submission is always refused. Emergency performance is audited and
  notified to Admin.
- **FR-044**: **Late cutoff and report stability**: submission for a service date is accepted
  until 23:59:59 Africa/Cairo on the next calendar day; after that it is refused
  (`LATE_CUTOFF_PASSED`) and the slot is permanently missed (or excused). The only exception
  path is a manager amendment/annotation on the missed slot explaining the exception — it does
  not create a backdated check. Report denominators include only shifts already ended at
  generation time; every report carries generated-at and as-of (the latest shift end included)
  stamps; regenerating a period whose cutoff has passed yields identical figures.
- **FR-045**: **Week and denominators**: the reporting week is **Saturday–Friday**
  Africa/Cairo; `weekStart` MUST be a Saturday (invalid values rejected or normalized with the
  effective Saturday echoed — never silently a different week). Compliance denominator =
  expected slots whose shift has ended at generation, **excluding** excused, not-yet-ended,
  not-expected and seeded slots. Emergency-performed slots count in the numerator as done.
- **FR-046**: **Correction workflow and void-and-replace**: (a) The performing engineer (or any
  engineer, for a team check, with reason) requests a correction to specific item/reading
  values with a mandatory reason; a Manager/Admin approves or rejects (reason required on
  reject); on approval the corrected values overlay the original in all reports/aggregates/
  derived overall state, the original values and the full request/decision trail are retained
  in audit and shown on the record to Manager/Admin (engineers see that a correction was
  applied, without amendment text). (b) If approval removes the criticality that auto-created
  a ticket, that ticket auto-closes «created in error» (excluded from closure statistics,
  FR-066); if approval introduces a new critical finding, FR-022/FR-047 applies at approval
  time. (c) A wholly wrong check may be voided by Manager/Admin with reason (audited, original
  retained as voided, excluded from reports/compliance, its auto-tickets handled as in (b)),
  freeing the slot for a replacement submission within the late cutoff (or, past cutoff, only
  with the void reason recorded as the exception). All steps are transactional (FR-056).
- **FR-047**: **Persistent fault / occurrences**: while a fault for the same device or facility
  item is open (linked request not completed/closed/rejected), a repeat critical finding
  appends an occurrence {timestamp, originating check link, note, reading/state snapshot} to
  the existing fault and its ticket; no new fault/ticket is created and the manager queue
  shows occurrence count + age. Notification fires on first creation, on escalation, and on
  age thresholds (open > 24 h, then daily while open — evaluated on read/login surfaces since
  there is no scheduler, FR-050), not on every occurrence. After closure, a new critical
  finding creates a new fault/ticket with `previousFaultReportId` linking the closed one.
- **FR-048**: **Permission matrix (exact)**:

  | Capability | ENGINEER | MANAGER | ADMIN | TECHNICIAN / STUDENT_EMPLOYEE |
  | --- | --- | --- | --- | --- |
  | Today board, team check history/detail | read (amendments stripped) | read full | read full | none |
  | Submit routine check | yes | no (emergency only, FR-043) | never | none |
  | Excuse / un-excuse slot | no | yes | yes | none |
  | Amendment notes read/write | **no / no** | yes / yes | yes / yes | none |
  | Correction request / decide | request / no | request* / decide | decide | none |
  | Void-and-replace | no | yes | yes | none |
  | Faults list/detail | team faults, reporter contact stripped unless own | full | full | none |
  | Manual fault create | yes | yes | yes | none |
  | Escalate / clear escalation | no | yes | yes | none |
  | Own fault-origin request read/confirm/reopen | yes (own) | queue rules | full | none |
  | Handovers read / create / approve | read / create / no | read / create / approve≠creator,parties | read / no / approve≠creator,parties | none |
  | Daily report | read (no per-engineer section) | full | full | none |
  | Weekly + per-engineer report | **no** | yes | yes | none |
  | Device registry read / write | read / no | read / write | read / write | none |
  | Checklist audit entries | no | yes (checklist scope) | yes (all) | none |
  | Checklist reference data (meta) | role-gated endpoint only | role-gated | role-gated | **none** |
  | Locations list | only the two checklist area locations | existing rules | existing rules | existing non-checklist rules |

  (*manager correction request applies to emergency checks he performed.) Checklist reference
  data MUST NOT be added to the authenticate-only `/meta` payload; it is served by its own
  role-gated checklist endpoint (or a role-gated section proven absent for other roles).
  Engineer locations exposure is limited to the two area locations (name/room needed for the
  check forms); the general locations list is not opened to ENGINEER. Amendment text and
  reporter contact fields (phone/email) are stripped server-side per role on every payload,
  including print data. Permission tests MUST cover every role against checklist routes,
  `/meta`, locations and dashboard payloads.
- **FR-049**: **Inspection semantics and windows**: each submission records `inspectedAt`
  (when the engineer states the inspection was performed, defaulting to form-open time,
  editable only within the shift/cutoff and never in the future) and `submittedAt` (server
  stamp). On-time windows: receiving templates — inspected within the **first 2 hours** of the
  shift; DC maintenance — any time within the morning shift. `late` is judged on inspectedAt
  against the window; submission after shift end is additionally flagged submitted-late.
  Reports show both flags distinctly; neither can be backdated past the cutoff.
- **FR-050**: **Overdue visibility without a scheduler**: the manager dashboard and today board
  show an overdue-previous-days strip (missed, unexcused slots from prior days within the
  cutoff window and permanently missed thereafter until acknowledged) that persists until a
  manager acknowledges it (acknowledgment audited, per slot or per day); manager login shows
  a badge/banner with the overdue count. The spec states plainly: **there is no scheduler**,
  so no timed missed-check notification is sent; visibility is on-login/on-read only.
- **FR-051**: **Duplicate race, idempotency, exact-set validation**: submission validates the
  item/reading key set **exactly** against the server template + active devices at submission
  time — duplicate, extra or omitted keys are rejected (`400 INCOMPLETE_CHECK` listing keys).
  If the registry/template changed since the form was loaded (version/registry fingerprint
  mismatch), submission is refused `409 TEMPLATE_STALE` and the client reloads; answers are
  never silently remapped. Concurrent duplicate submissions: the unique index decides; the
  loser receives `409 DUPLICATE_CHECK` naming the winner, looked up **outside** the aborted
  transaction. Submissions carry a client idempotency key: a retry with the same key (or a
  repeat submit by the same performer for a slot he already filled) returns the existing
  submission with `ownSubmission: true` instead of creating faults twice. Retry and race
  behavior MUST be covered by automated tests.
- **FR-052**: **Amendment powers**: a manager/admin amendment may (a) raise a linked fault
  (FR-022/FR-047 rules, source marked amendment-raised) and (b) annotate report counts (the
  annotation is displayed alongside the affected daily/weekly figures, never silently changing
  a computed number). Amendments are append-only, audited, Manager/Admin-visible only.
- **FR-053**: **Handover lifecycle**: creator ENGINEER or MANAGER; the receiving party either
  accepts with his own account (acceptance stamp: user + time, required before approval) or is
  recorded as an **external party** with an explicit paper-signature marker printed as such
  («توقيع ورقي — طرف خارجي») — a typed name alone is never presented as a signature. Approver
  is MANAGER/ADMIN who is **neither creator nor handing-over nor receiving party**.
  While pending, the creator may edit or withdraw (withdrawn = terminal, audited); approval
  snapshots device conditions at approval time; rejection requires a reason, is terminal, and
  the creator may **clone to a new draft** prefilled from the rejected record. KPI values are
  labeled self-reported with mandatory source note + measurement period, validated to pinned
  ranges (FR-059), and feed reports only from approved handovers.
- **FR-054**: **Manual fault validation and abuse position**: `occurredAt` MUST be ≤ now;
  `deviceId`, when given, MUST belong to the stated area; reporter department/phone/email are
  taken **from the profile only** — body-supplied reporter fields are ignored/rejected. If an
  open fault exists for the same device/item, the manual report follows FR-047 (occurrence
  append) with a clear warning shown before confirming — never a silent duplicate ticket. A
  manager who files a manual fault may still process it in the queue (no self-approval ban on
  fault tickets; separation of duties applies to handovers and corrections, not to acting on
  a fault), and this position is stated in the UI/audit. Manual fault creation is rate-limited
  per user (same limiter family as other creation endpoints; limit stated in contracts) and
  every creation is audited; bulk/spam creation is therefore bounded and attributable.
- **FR-055**: **Drafts**: drafts live **only in sessionStorage** (never persisted beyond the
  tab session), keyed by user + area + template + serviceDate + shift; they expire at shift
  end (and at the late cutoff), are cleared on submit success, on logout, on auth change/
  session end, and when a different user signs in on the same browser. On submit failure the
  draft is retained for retry (except TEMPLATE_STALE, which forces reload and re-entry against
  the current template). Drafts are never server records and never counted.
- **FR-056**: **Audit and transactions**: audited actions are enumerated in contracts (submit,
  emergency submit, excuse/un-excuse, amend, amendment-raised fault, correction
  request/approve/reject, void, fault create/occurrence/escalate/clear, handover
  create/edit/withdraw/accept/approve/reject/clone, registry create/update/deactivate,
  overdue acknowledge, bootstrap run). Each log entry snapshots actor name + role at action
  time. Managers may read **checklist-scoped** audit entries; Admin reads all; engineers read
  none. Approve/reject/escalate/clear/amend/correction/void/excuse/emergency-submit execute
  transactionally with their notifications and log entries.
- **FR-057**: **Production bootstrap vs demo seed**: production data (two areas, devices,
  indexes including the unique duplicate index, counters, engineer provisioning path via
  user management) is created by an **idempotent bootstrap/migration** separate from the demo
  seed, safe to re-run without duplicating or wiping. The demo seed is honestly described: it
  **drops the database and refuses to run in production**; new checklist models MUST be added
  to its `ALL_MODELS` list so indexes are recreated after the drop. Seeded records carry
  `seeded: true`, are excluded from compliance denominators and labeled in reports; seeded
  checks sit only in expected slots consistent with the module start date (module start is
  reconciled so seeded history is not in not-expected slots); open seeded faults and pending
  handovers are age-capped relative to the seed date; **reseed-before-showcase is required**
  (quickstart). `DEMO_MODE=true` in production MUST produce a loud boot warning and demo-login
  MUST be refused in production.
- **FR-058**: **Print acceptance (concrete)**: A4 portrait, margins ≥ 12 mm, repeating table
  headers on multi-page tables, no orphaned signature/stamp block (stamp block keeps with the
  preceding section or moves wholly to the next page), Western digits for numbers, dates as
  `YYYY-MM-DD` with Cairo time `HH:mm`, amendments and approved corrections printed (original
  + corrected value shown), daily-check print carries the note that the digital performer
  stamp replaces paper approval («الختم الرقمي للمنفذ يغني عن الاعتماد الورقي»), revision/issue
  fields only on MNU-DC-F-01 where real, other printables titled + record number +
  generated-by/at + «نموذج داخلي» with **no invented codes**, and a 15-device handover
  paginates cleanly (tested). Unassessed fault fields print blank with «لم يُقيَّم بعد» where
  the paper form expects a value.
- **FR-059**: **Mobile acceptance and plausibility bands**: check forms MUST pass a 390 px
  viewport test (no horizontal scroll), tap targets ≥ 44 px, an all-OK fast path (mark-all-OK
  then adjust exceptions), per-section completion state, sticky progress + submit bar, numeric
  inputs with `inputmode="decimal"` parsing both `.` and the Arabic decimal separator `٫`.
  Plausibility bands are pinned in the template definition table (data-model): room
  temperature 0–50 °C (allowed 18–27), supply-air 0–40 °C, return-air 0–50 °C, battery
  temperature 0–60 °C, humidity 0–100 % (allowed 40–60), UPS charge 0–100 %, UPS load
  0–100 %, backup runtime 0–1440 minutes, KPI uptime 0–100 %, KPI temperature 0–50 °C, KPI
  latency 0–10000 ms, affected users integer ≥ 0. Values outside a band are rejected; values
  inside a band but outside an allowed range are flagged, not rejected.
- **FR-060**: **Registry granularity**: individually custodied/serialised equipment is
  registered per unit; homogeneous fleets (e.g. CCTV cameras, monitoring screens) may be one
  category roll-up row with quantity, and its check item MUST capture a **down-count**
  (0 ≤ down ≤ quantity; PARTIAL/DOWN derivation: down = 0 → OK, 0 < down < quantity →
  PARTIAL, down = quantity → DOWN, unless the engineer marks a worse state with note).
  Model/serial are required for per-unit rows; where genuinely unknown the value is the
  explicit «غير مسجل / not recorded», printed as such — never a silent blank. Seed quantities
  are realistic and custody fields are never blank in seed/bootstrap data.
- **FR-061**: **Navigation and landing**: per-role nav is enumerated (AR/EN labels in
  contracts/plan): ENGINEER lands on the today board after login; checklist nav entries are
  Today / History / Devices / Faults / Handovers (engineer) and, for Manager/Admin, a single
  grouped «القوائم اليومية / Daily Checklists» section with tabs (Today, History, Devices,
  Faults, Handovers, Reports) so the manager hamburger stays bounded (checklist adds one
  top-level entry, not six). Labels MUST fit the mobile hamburger at 390 px in both languages
  (verified in the mobile acceptance pass).
- **FR-062**: **Bilingual print labels**: every printable field MUST have an Arabic label;
  device `categoryAr` is **required** (fallback rule: if a legacy/imported row lacks it, print
  shows the English category with «(غير مترجم)» and the row is flagged in registry admin —
  never a blank label). Performer `nameAr` is required for ENGINEER accounts at provisioning;
  fallback for pre-existing accounts is the English name printed with role, flagged for
  completion — never a blank stamp.
- **FR-063**: **Fault field provenance and mapping**: every MNU-DC-F-01 field has a stated
  provenance (derived from finding / entered by engineer at submit / not-assessed nullable
  until assessed by a named role / completed later by whom+when) in the data-model table.
  `expectedDowntime` and `workImpact` are nullable-until-assessed; print shows them blank/
  «لم يُقيَّم بعد», never a fabricated default. Note + impact degree are required on **any**
  critical flag, including flagged OK/PARTIAL items, flagged readings, humidity findings and
  facility items. The fault-type → maintenance-category mapping table is written in
  data-model (incl. humidity → Cooling, facility power → UPS/Electrical, access/fire/CCTV
  facility items → Other/General Maintenance as tabled).
- **FR-064**: **Final status derived; escalation lifecycle**: fault `finalStatus` is **derived
  on read** from the linked maintenance request/work order (mapping tabled in data-model) —
  there is no stored status field and no sync writer to drift. Escalation is a separate flag:
  Manager **or Admin** may escalate (note required) and clear escalation; escalation is
  displayed over the derived status while the fault is open, auto-clears on completion/
  closure, and on reopen the fault returns to derived status with escalation cleared (a fresh
  escalation decision is required). All transitions audited + transactional.
- **FR-065**: **Engineer fault follow-through**: the reporting engineer may read, **confirm**
  and **reopen** his own fault-origin requests (same state machine as standard requests);
  service **feedback is excluded** for fault-origin requests (no feedback prompt, excluded
  from feedback metrics, stated in UI). Notification links target role-openable pages:
  engineer → checklist fault view; manager/admin → manager queue/fault view; technician →
  work order.
- **FR-066**: **Report metric definitions**: closure time counts only true closures
  (completed/closed); rejections are **not** closures and «created in error» auto-closures are
  excluded from closure counts and average closure time (shown separately). Recurring-item
  ranking dedupes per device/facility item per day (multiple shifts/occurrences in a day
  count once). Per-engineer metrics are counts (performed / late / critical; excused excluded;
  emergency excluded) with no fabricated percentage. Compliance denominator per FR-045.

**Out of scope**: custom checklist-template builder; sensor/IoT automatic readings; offline
mobile app; student/employee access of any kind; areas beyond Data Center and CCTV room;
replacing the general maintenance request/work-order workflow; email/SMS notifications;
scheduler/cron-based missed-check notifications (FR-050); photo evidence of readings.

### Key Entities *(include if feature involves data)*

- **Checklist Area**: Data Center or CCTV Monitoring Room; linked Location; shift definitions;
  module start date.
- **Device**: registered system/equipment in an area — names (AR/EN), category (AR/EN),
  granularity (unit vs roll-up + quantity), model, serial (or «غير مسجل»), active flag, notes;
  history of results and faults.
- **Checklist Template**: DC receiving / DC maintenance (morning only) / CCTV receiving; fixed
  facility sections + registry-driven device items; reading definitions with units,
  plausibility bands, allowed ranges and on-time window; version + registry fingerprint.
- **Checklist Submission**: one performed check — area, template, date, shift, performer
  (+ role, emergency flag/reason), inspected-at, submitted-at, late/submitted-late flags,
  derived overall state + optional overall note, item results (device snapshot, three-state,
  down-count for roll-ups, note, critical flag), readings (value, unit, in-range flag),
  idempotency key, seeded flag, void state, correction overlays, manager amendment notes
  (Manager/Admin only), performer stamp (no manager approval, FR-032).
- **Excused Slot**: manager decision excusing an expected slot — slot identity, reason,
  excused-by/at, un-excuse trail; excluded from denominators, shown separately.
- **Correction Request**: target submission + field changes, reason, requester, decider,
  decision/reason, applied overlay, original retained in audit.
- **Fault Report**: MNU-DC-F-01 record — number, reporter (profile-sourced), fault type/fields
  with provenance (FR-063), optional originating check + device/facility links, occurrence
  list (FR-047), `previousFaultReportId` recurrence link, escalation flag, workflow status
  **derived** from the linked request/work order (FR-064).
- **Handover Record**: محضر استلام وتسلم — parties with acceptance stamp or external-party
  paper-signature marker, purpose, device-condition snapshot at approval, maintenance tasks,
  operational checks, self-reported KPIs with source/period, undertakings, mandatory
  approval stamp by a non-creator, non-party approver (FR-053).
- **Expected Check**: derived obligation (5/day schedule × date) with done (emergency flag) /
  pending / missed / excused / not-expected state; drives compliance and missed visibility.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An engineer completes and submits a full DC or CCTV shift check in under
  5 minutes with seeded devices, including on a 390 px mobile viewport (FR-059).
- **SC-002**: 100% of submitted checks carry performer identity, inspected-at and submission
  timestamp; 0 checks can be backdated, silently overwritten, or submitted past the late
  cutoff; duplicate races resolve to exactly one submission (tested, FR-051).
- **SC-003**: 100% of critical findings **as recorded by the engineer** produce a linked,
  trackable fault ticket in the manager's queue at submission (or an occurrence on the open
  fault, FR-047) and a manager/admin notification. This measures system handling of recorded
  findings; reading truthfulness itself is trust-based and is **not** claimed as verified.
- **SC-004**: Manager dashboard shows today's 5 expected slots (done/pending/missed/excused,
  emergency flagged) plus the overdue-previous-days strip with 0 manual data entry; a missed
  check is visible as missed within the same day and at next manager login (badge/banner).
- **SC-005**: Daily and weekly (Saturday–Friday) report figures match independent recomputation
  from stored checks/faults exactly (verified by automated tests on seeded data), are stable
  on regeneration after the late cutoff, and exclude excused/seeded/not-yet-ended slots from
  denominators.
- **SC-006**: Student/Employee and Technician accounts have 0 accessible checklist pages,
  endpoints, meta/locations/dashboard data or notifications, proven by automated permission
  tests per role (FR-048); engineers receive 0 amendment notes and no per-engineer report.
- **SC-007**: Every paper-form section of the three daily templates, the fault report and the
  handover is represented digitally or explicitly dropped in the cleanup decisions — 0 sections
  silently lost.
- **SC-008**: A submitted check, fault report and handover each print on A4 meeting FR-058:
  portrait, ≥12 mm margins, repeating table headers, no orphaned stamp block, Western digits,
  `YYYY-MM-DD HH:mm` Cairo stamps, amendments/corrections shown, unassessed fields blank,
  MNU-DC-F-01 on the fault report only, «نموذج داخلي» + record number elsewhere, and a
  15-device handover paginates without clipped rows — verified by print-preview tests/
  screenshots at A4.
- **SC-009**: Check forms pass the 390 px mobile acceptance (no horizontal scroll, tap targets
  ≥ 44 px, all-OK fast path, per-section completion, sticky progress/submit, `٫` decimal
  parsing) and nav labels fit the mobile hamburger in AR and EN (FR-059/FR-061).

## Assumptions

- Spec 002 (maintenance-only conversion) is implemented first; this module builds on the
  four-role system and reuses existing auth, locations, notifications, activity logs,
  dashboards and maintenance workflow.
- Existing maintenance request/work-order machinery is the tracking backbone for fault tickets;
  they enter the manager's queue at submission (FR-031); exact mapping is Plan's job, within
  FR-063/FR-064/FR-065.
- Humidity allowed range 40–60 % (from the DC maintenance form) also judges CCTV room humidity,
  whose paper form states no range; CCTV temperature uses 18–27 °C from the handover KPI.
- Supply/return air and battery temperatures have pinned plausibility bands (FR-059) but no
  invented allowed range; they are flagged only if a range is later defined.
- Templates are fixed to the cleaned paper forms in this feature; changing item lists happens
  through the device registry (devices) or a future spec (facility sections).
- Engineer real names/accounts are provisioned by Admin/Manager at rollout (with `nameAr`,
  FR-062); seed demo engineers are placeholders, not the named individuals.
- No scheduler exists in the stack; all time-based visibility is derived on read/login
  (FR-050), and age notifications are evaluated on those surfaces.

## Analyze amendments (2026-12-10)

Normative: where this section conflicts with earlier text in this package, this section wins.

- **FR-044/FR-046 void exception (resolved)**: void-and-replace past the late cutoff IS the
  single stated exception to FR-044; the replacement submission carries `voidExceptionOf`
  linking the voided submission, is stamped with real times, and reports flag it
  «استبدال بعد إلغاء / void replacement». No other backdated check exists.
- **FR-046 (amended)**: correction decider ≠ requester (manager correcting own emergency
  check needs Admin decision). Correctable fields are enumerated in contracts; corrected
  values pass the same bands/note+impact validation as submission. Created-in-error
  auto-close performs a real request transition: new SYSTEM rule
  `SUBMITTED|UNDER_REVIEW|APPROVED|IN_PROGRESS|REOPENED → CLOSED` for fault-origin requests
  only, cancelling any open work order (reason «created in error»), notifying manager +
  technician + engineer, excluding the request from queue/dashboard/AI aggregates and closure
  statistics. COMPLETED fault requests are not auto-closed (manager decides manually).
- **FR-047 (amended)**: open fault = linked request in SUBMITTED/UNDER_REVIEW/APPROVED/
  IN_PROGRESS/REOPENED **or COMPLETED awaiting confirmation** (occurrence appends; no parallel
  fault). REJECTED/CLOSED/CREATED_IN_ERROR → new fault with `previousFaultReportId`. If a
  completed request is reopened after an occurrence appended, it remains the single open fault.
  Open-fault uniqueness is enforced by a stored `openFaultKey` (deviceId or
  area+facilityItemKey) with a partial unique index, set at creation and cleared by the
  transition writers on completion/closure/rejection/created-in-error — check-then-append
  alone is not sufficient under concurrency.
- **FR-050 (amended)**: overdue acknowledgement is stored (`OverdueAcknowledgement`:
  slot identity, ackedBy/at; global per slot, not per manager). Age notifications
  (FR-047) are evaluated on manager/admin login + today-board read, deduplicated by
  `lastAgeNotifiedAt` on the fault; this read-side write is sanctioned and audited once per
  notification batch.
- **FR-053 (amended)**: clone is allowed from REJECTED only (contracts aligned; WITHDRAWN is
  terminal without clone). Draft `deviceConditions[]` are stored on the record from creation;
  approval freezes the snapshot merging draft conditions with the live registry (devices added
  since draft appear with condition unset → approval blocked until creator sets them;
  deactivated devices are marked as such in the snapshot).
- **FR-058 (amended)**: print is role-conditional — amendments and correction originals print
  only for Manager/Admin; engineer print shows corrected values + «تم تطبيق تصحيح» marker
  without originals/amendment text. `corrections[].originalValue` is stripped for engineers in
  every payload including print data.
- **FR-061 (amended)**: ENGINEER lands on `/checklist/today`; `/dashboard` redirects ENGINEER
  there; there is no separate EngineerDashboard. Manager/Admin dashboard gains checklist
  summary + overdue strip + login badge.
- **FR-045 (amended)**: non-Saturday `weekStart` is rejected `400 WEEK_START_NOT_SATURDAY`
  (no normalization). Engineer provisioning is Admin-only (user management); manager requests
  accounts from Admin. Overall state derivation ignores critical flags on OK items by design
  (a critical-flagged OK item still raises its fault; overall may read OK) — stated explicitly.
- **FR-022 deploy coupling**: the «منظومة الصيانة والمتابعة اليومية» /
  "Maintenance & Daily Follow-up System" subtitle (spec 002 FR-022) lands WITH this spec on
  login, shell/BrandMark, browser title/metadata, README/product docs and package
  descriptions, in the same release as the checklist UI.
- **Report metric edges (FR-036/037/066 amended)**: fault raised/closed "that day" is by
  Africa/Cairo calendar date of creation/closure; still-open is as-of generation time;
  temperature/humidity trends use receiving readings only (maintenance readings shown
  separately, never double-counted); KPI attainment aggregates approved handovers whose
  `kpiPeriod` intersects the week, latest approved per area wins; compliance with denominator
  0 renders «—» (not 0%/100%); future date/weekStart → 400; daily report without `areaCode`
  returns both areas.

## Phase 5 amendment (2026-12-10)

- **FR-047/FR-064 COMPLETED reconciliation (Phase 4 flag, resolved)**: the
  Analyze amendment text said transition writers clear `openFaultKey` on
  "completion/closure/rejection/created-in-error", while FR-047 (amended)
  also states a COMPLETED request awaiting confirmation still counts as an
  open fault (occurrence appends; no parallel fault). These conflicted.
  Ruling, as implemented in Phase 4 and confirmed in Phase 5:
  **COMPLETED awaiting confirmation = fault still open** — `openFaultKey`
  is retained through completion so a repeat critical finding appends an
  occurrence to the same fault; **completion clears escalation only**
  (FR-064: a fresh escalation decision is required after reopen).
  `openFaultKey` is released only on closure (requester/manager confirm),
  rejection, or created-in-error auto-close (FR-046). The data-model
  derived-status table and contracts are aligned to this reading.
