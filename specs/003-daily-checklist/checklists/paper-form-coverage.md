# Paper-Form Section Coverage Audit (T063, SC-007)

**Date**: 2026-12-10 · **Scope**: the six supervisor forms as documented in
[spec.md](../spec.md) Context + cleanup decisions, audited against the shipped
digital definitions (`server/src/modules/checklist/templates.ts`,
`fault.model.ts`, `handover.model.ts`, bootstrap registry in
`bootstrap.ts`). The machine-checked half of this audit lives in
`server/tests/integration/checklist-phase8.test.ts` (T063 describe block):
template facility/reading keys, registry system lists, handover task/check/
KPI lists and fault action kinds are pinned by assertions, so a silently
dropped section fails the suite.

**Verdict**: every paper-form section is represented digitally or recorded
below as dropped/transformed with its cleanup reason — **0 sections silently
lost (SC-007)**. No real coverage gap was found; no template/fault/handover
code change was needed for T063.

Legend: ✅ represented · 🔁 transformed (recorded decision) · 🗑 dropped
(recorded decision).

## 1. DC daily receiving form (نموذج الاستلام اليومي لمركز البيانات)

| Paper section | Digital representation | |
| --- | --- | --- |
| Form number, date, day, shift, responsible person | System-stamped `CHK-####`, `serviceDate`, weekday derived from date, `shift`, performer name/role snapshot (FR-014/FR-016) | 🔁 automated, never typed |
| General state (الحالة العامة) | Derived overall state DOWN > PARTIAL > OK, no override; optional overall note (FR-009) | 🔁 derived |
| 8 systems table | Registry device items: Servers, Storage (SAN/NAS), Core Switches, Routers, Firewall, PDU, Backup System, Monitoring/BMS — three-state + note, down-count on roll-ups | ✅ |
| Load balancer line (in handover equipment list; not in cleaned registry) | Not seeded; recorded in spec cleanup + `templates.ts` header + data-model amendment | 🗑 dropped |
| Room temperature / humidity | Readings `roomTemperature` (allowed 18–27 °C), `roomHumidity` (40–60 %) with plausibility bands | ✅ |
| Access control, fire/smoke alarm, CCTV system state | Facility items `accessControl`, `fireSmokeAlarm`, `cctvSystemState` | ✅ |
| CRAC cooling state, supply/return air temperature, filters/cleaning | `cracInRowCooling`, `filtersCleaning`; readings `supplyAirTemperature`, `returnAirTemperature` | ✅ |
| UPS operating state, charge %, load %, battery temperature | `upsOperatingState`; readings `upsChargePercent`, `upsLoadPercent`, `batteryTemperature` | ✅ |
| Notes and actions taken | `notesActions` + per-item notes (required PARTIAL/DOWN/critical) + `actionsTakenKinds` feeding fault reports | ✅ |
| Signature block | Performer account stamp (name + role + inspected/submitted times); daily checks carry no manager approval (FR-032) | 🔁 stamp |

## 2. DC daily maintenance form (نموذج الصيانة اليومية لمركز البيانات)

| Paper section | Digital representation | |
| --- | --- | --- |
| 6 systems (works efficiently / partially / not working) | Harmonized to the same 8 registered DC systems as receiving (PDU/BMS/Monitoring merged on paper, Backup restored); one three-state vocabulary يعمل بكفاءة / يعمل جزئيًا / لا يعمل | 🔁 harmonized |
| Temperature allowed 18–27 °C, humidity 40–60 % judgment | Allowed ranges pinned on `roomTemperature`/`roomHumidity`; out-of-range flagged + note/impact + fault | ✅ |
| Cooling incl. water-leak check | `cracInRowCooling`, `filtersCleaning`, plus maintenance-only `waterLeakAbsence` | ✅ |
| UPS incl. alarms/faults | `upsOperatingState`, maintenance-only `upsAlarmsFaults`, UPS readings as receiving | ✅ |
| General notes with corrective actions | `overallNote` + `notesActions` | ✅ |
| Two signatures | Performer stamp only; second (manager) signature not carried — manager approval is handover-only (FR-032) | 🔁 stamp / 🗑 second signature |
| Schedule | Once daily, morning shift only (Goldfish remediation, FR-034) | 🔁 |

## 3. CCTV daily receiving form (نموذج الاستلام اليومي لغرفة المراقبة بالكاميرات)

| Paper section | Digital representation | |
| --- | --- | --- |
| Shift (morning/evening), date, responsible person | Stamped `serviceDate` + `shift` (08:00–16:00 / 16:00–24:00, FR-034) + performer snapshot | 🔁 automated |
| General state | Derived overall state, optional overall note (FR-011) | 🔁 derived |
| 7 systems table | Registry items: NVR/DVR, Storage/NAS, Monitoring Screens/Video Wall, Network Switches/PoE, CCTV Cameras, VMS, UPS — three-state + note + roll-up down-count | ✅ |
| Temperature/humidity asked twice (general state + environment) | Recorded once as `roomTemperature`/`roomHumidity` readings | 🔁 duplicate collapsed |
| NVR/storage/network status asked twice | Recorded once as registry device items | 🔁 duplicate collapsed |
| Ventilation / air-conditioning state | Facility item `ventilationAirConditioning` | ✅ |
| Room cleanliness, cable organization | Facility items `roomCleanliness`, `cableOrganization` | ✅ |
| UPS readings (charge/load/runtime) | `upsOperatingState`; readings `upsChargePercent`, `upsLoadPercent`, `backupRuntimeMinutes` | ✅ |
| Notes and actions | `notesActions` + per-item notes | ✅ |
| Signature block | Performer stamp (FR-032) | 🔁 stamp |

## 4. DC fault report MNU-DC-F-01 (نموذج بلاغ عطل لمركز البيانات)

Both supplied versions merge into one digital record (FR-023/FR-063
provenance table in data-model.md).

| Paper section | Digital representation | |
| --- | --- | --- |
| Document code + report number | `documentCode: MNU-DC-F-01` (only real code anywhere), system `DCF-####` | ✅ |
| Reporter, department, internal phone, email | Profile-sourced reporter snapshot; body-supplied reporter fields rejected (FR-054); contact stripped for other engineers (FR-048) | ✅ |
| Report date/time, fault occurrence date/time | Stamped `createdAt`/`reportedAt`; `occurredAt` derived from inspection or entered ≤ now | ✅ |
| Fault type (Server/Storage/Network/Firewall/Backup/Cooling/UPS/Other) | `faultType` enum + written type→category/priority mapping (humidity → Cooling etc.) | ✅ |
| Description | `description` (derived from finding or entered manually) | ✅ |
| Service-impact degree (منخفض/متوسط/مرتفع/حرج) | `impactDegree`, required on any critical flag | ✅ |
| Affected services/systems | `affectedServices` | ✅ |
| Actions already taken (restart, service check, log review, workaround, escalation, other) | `actionsTaken[]` kinds RESTART/SERVICE_CHECK/LOG_REVIEW/WORKAROUND/ESCALATION/OTHER | ✅ |
| Impact: affected users, expected downtime (<1h/1–4h/>4h), work impact | `impact{}` nullable-until-assessed, assessed-by/at stamp, printed «لم يُقيَّم بعد» — never fabricated | ✅ |
| Final status (resolved / in progress / escalated / closed) | Derived on read from linked request/work order + escalation flag (FR-064); no stored status | 🔁 derived |
| Reporter signature | Reporter account stamp | 🔁 stamp |
| Second signature block (مدير مركز التحول الرقمي / فريق الدعم الفني — differs between versions) | Handling stamp of the maintenance workflow (manager queue, review/work-order transitions); no second paper signature | 🔁 transformed |

## 5. CCTV handover minutes (محضر استلام وتسلم غرفة المراقبة بالكاميرات)

Also used for the Data Center area (FR-027).

| Paper section | Digital representation | |
| --- | --- | --- |
| General info (issue date, issuing party, assignment reference, handover/receiving dates, department, location, parties, record type/purpose incl. نقل عهدة, area state, general notes) | `HandoverRecord` fields of the same names; `areaState` OK/PARTIAL/STOPPED (يعمل بكفاءة/يعمل جزئيًا/متوقف) | ✅ |
| Equipment list (paper list is a misplaced Data Center list: servers, SAN/NAS, core switches, routers, firewall, load balancer, backup) | Replaced by the area's live registry (CCTV 7 systems / DC 8 systems) with model, serial or «غير مسجل», quantity, condition, notes — snapshotted at approval | 🔁 replaced (load balancer 🗑 with it) |
| 9 maintenance tasks | `HANDOVER_MAINTENANCE_TASKS` per area, done/not-done: periodic maintenance to plan, system/camera updates & records, network integrity, firewall settings review, backup/restore test, UPS/generator check, cooling check, fire-detection test, access-control verification | ✅ |
| Operational-performance checks (paper items about servers, firewall IDS/IPS, backup-restore are DC items) | CCTV-adapted list: recording continuity, playback/retention, camera availability, network/link stability, display wall, storage headroom, UPS/power stability, cooling/temperature, room access control. DC area gets its own adapted 9 (server/storage/core-network/firewall/backup/cooling/UPS/monitoring/access) | 🔁 adapted |
| KPIs vs targets | Uptime ≥ 99.9 %, room temperature 18–27 °C, network latency ≤ 5 ms — self-reported with mandatory source + period, validated ranges | ✅ |
| KPI "average power consumption (KW) ≥ 95 %" | Incoherent as written; not carried over. Power is recorded as UPS load % in daily checks | 🗑 dropped |
| Undertakings/suggestions | `undertakings` | ✅ |
| Notes/recommendations | `notesRecommendations` | ✅ |
| Handing-over / receiving signatures | Party records + receiver account-acceptance stamp or explicit external-party marker «توقيع ورقي — طرف خارجي» (FR-053) | 🔁 stamp/marker |
| Senior-management approval | Mandatory approval stamp by manager/admin who is neither creator nor either party; pending visibly marked; approved immutable (FR-030/FR-032/FR-053) | ✅ |

## Cross-cutting recorded decisions

- **One status vocabulary** replaces the paper mix (يعمل بكفاءة/يعمل/لا يعمل,
  سليم/يوجد ملاحظات, جيد/يحتاج صيانة/غير فعال, مناسب/ملاحظات): OK / PARTIAL /
  DOWN + note everywhere; handover tasks stay done/not-done. 🔁
- **No invented document codes**: only MNU-DC-F-01; other printables carry
  Arabic title + record number + generated-by/at + «نموذج داخلي» (FR-058). 🔁
- **Paper bookkeeping automated**: numbers/dates/shifts/performers stamped,
  never typed; handwritten signatures become account stamps. 🔁
- **Humidity/temperature ranges for CCTV** reuse the DC/handover ranges
  (paper CCTV form states none) — recorded assumption in spec.md. 🔁

## Gaps found

None. Every section above maps to a shipped field/definition or a recorded
cleanup decision in spec.md Context, data-model.md amendments, or
`templates.ts` header comments. The T063 assertions in
`checklist-phase8.test.ts` pin the digital side (3 tests).
