# Data Model: Maintenance-Only Conversion (deltas)

No new collections. This document records what is removed, what changes shape, the per-class
referential disposition (FR-031), and the conversion map for stored data. Baseline: specs/001
data-model (13 collections). Revised in the Goldfish remediation session 2026-12-10.

## Enums (`server/src/config/constants.ts`, mirrored in client types)

| Enum | Before | After |
| --- | --- | --- |
| Role | SUPER_ADMIN, MAINTENANCE_MANAGER, TECHNICIAN, LOST_FOUND_OFFICER, STUDENT_EMPLOYEE | LOST_FOUND_OFFICER removed (4); `authenticate` rejects any stored role ∉ `ROLES` (FR-007) |
| LostFoundCategory, ItemStatus, ClaimStatus, MatchStatus, MatchLevel, ReportType | present | **deleted** |
| Priority, MaintenanceCategory, RequestStatus, WorkOrderStatus, SourceType, RecurrenceType, TechnicianAvailability, LocationType | present | unchanged |
| Counter prefixes | MR, WO, LF, CLM | MR, WO (spec 003 later adds its own) |

## Collections and referential disposition (FR-031)

| Collection / class | Disposition |
| --- | --- |
| `lostfounditems`, `itemmatches`, `claimrequests` | Raw-driver export (incl. `select: false` fields, e.g. `privateIdentificationDetails`) → manifest verify (record-level checksums) → **drop** (FR-014/FR-028) |
| `users` — Officer documents | Export **without `passwordHash`** (absence verified) → **delete** (FR-010), after FR-031 disposition of everything referencing them |
| `notifications` addressed TO an Officer user (`userId` ∈ Officer set), **any type** | Export → delete (FR-031a) |
| `notifications` to other users referencing a Lost & Found entity (type `CLAIM_*`/`MATCH_*`/`ITEM_*` or Lost & Found `relatedEntityType`) | Export → delete (FR-031a) |
| `notifications` — all other (maintenance, non-Officer recipient) | **Untouched** |
| `activitylogs` about Lost & Found entities (`entityType` ∈ `LostFoundItem`, `ItemMatch`, `ClaimRequest`), any actor | Export → delete (FR-031b) |
| `activitylogs` about maintenance entities with an Officer **actor** | **KEPT**: actor name/role snapshot (`actorName`, `actorRole`, plus `actorNameAr` when present) backfilled onto the entry before the user is deleted; `actorId` value retained; listings render from the snapshot when populate finds no user (FR-031c, audit preserved per FR-018). This conversion-only backfill is the sole exception to audit immutability |
| `activitylogs` — all other | **Untouched** |
| Maintenance records referencing an Officer user as requester / reviewer / assignee / creator or equivalent (`maintenancerequests`, `workorders`, `preventiveplans`, `servicefeedbacks`, `locations`) | **`--apply` aborts** and reports them (FR-031d); conversion proceeds only after a recorded owner decision. Never silently deleted/reassigned/orphaned. Dry-run reports them in advance |
| `counters` | Export → delete `_id: LF` and `_id: CLM` |
| `aiinsightcaches` | Purge all (regenerable; may contain Lost & Found prose) |
| Images referenced by exported records | Inventoried in manifest (Cloudinary `{url, publicId}` from item `images[]` / claim `supportingEvidence[]`; local `/uploads/<file>` paths); deleted or retained per the owner-signed decision, executed + verified in-conversion (FR-030). No Lost & Found file remains in the served `server/uploads/` either way |
| `locations`, `maintenancerequests`, `workorders`, `preventiveplans`, `servicefeedbacks` (other than the FR-031d abort check) | **Untouched** — no field changes in 002 |

Schema delta: `ActivityLog` gains optional `actorName` / `actorNameAr` / `actorRole` snapshot
fields (written only by the conversion backfill; new entries keep populating from `actorId`).
No other schema changes; the `users.role` enum shrinks to 4 (existing Officer documents are
deleted by conversion, and refused by `authenticate` in the deploy-before-convert window).

## Shape changes (API-visible, see contracts/api.md)

- `GET /meta`: loses `lostFoundCategories`, `itemStatuses`, `claimStatuses`, `matchStatuses`,
  `matchLevels`, `reportTypes`, `matching`; `roles` has 4 entries.
- `GET /dashboard`: Officer payload deleted; student/admin payloads lose Lost & Found fields
  (`lostItems`, `openLostFoundItems`, per-building `lostFound`, module-mix Lost & Found rows,
  admin `lostFound` block + match ledgers). Composition per FR-032. These shape changes are
  explicitly excluded from FR-018 "identical".
- Notification/activity-log payloads: no Lost & Found types can exist after conversion;
  `notificationLocalization` derivation for `CLAIM_*`/`ITEM_*` deleted; kept maintenance
  activity-log entries render the actor from snapshot fields when the actor user is gone.

## Conversion archive (FR-028)

- Fresh **timestamped subdirectory** inside `--archive-dir` (outside the repo); a non-empty
  target is refused — never overwrite/merge/supersede.
- Contents: NDJSON per exported set (raw-driver documents, `passwordHash` excluded) +
  `manifest.json`: per-file record count, file SHA-256, **per-record SHA-256 list** (canonical
  JSON), source DB name, exported-at timestamp, backup location (FR-029), image inventory +
  signed disposition decision (FR-030), **named custodian**, **retention/deletion date**.
- Completeness proof before any delete: every line JSON-parses; counts and record-level
  checksums match live records → manifest → re-read archive files.
- **Encrypted at rest** (AES-256-GCM, passphrase via environment) before the conversion is
  complete; files `0600`, directory `0700`; plaintext working files removed. The custodian
  holds the passphrase — losing it makes the archive unreadable, which the runbook records.
- **Resume** (`--resume <subdir>`) validates against the ORIGINAL manifest and completes only
  remaining steps; it never re-exports. Failure before a verified manifest = nothing deleted;
  start a new timestamped archive.

## Conversion map (script: `convert-maintenance-only.ts`)

Runs only inside the FR-029 runbook window (write-freeze → verified backup → deploy new code →
convert → smoke checks → reopen). Order is binding; every delete happens only after manifest
verification (research R4):

1. Dry-run: counts for every target set, FR-031d maintenance-reference report, FR-030 image
   inventory. Nothing written.
2. `--apply` gate checks: archive dir empty/nonexistent + outside repo; backup-confirmation
   flag with location; signed image decision; custodian + retention date; passphrase present;
   `--confirm-production` in production. Refuse otherwise.
3. Raw-driver export NDJSON + `manifest.json` to the timestamped subdirectory.
4. Verify manifest (parse + counts + record checksums vs live; `passwordHash` absence);
   abort untouched on mismatch. Encrypt archive; remove plaintext.
5. FR-031d abort check → actor-snapshot backfill (FR-031c) → delete exported
   notifications/activity logs → delete Officer users → delete `LF`/`CLM` counters → purge
   `aiinsightcaches` → drop `lostfounditems`, `itemmatches`, `claimrequests`.
6. Execute + verify image disposition (FR-030); failures listed, conversion incomplete until
   resolved/accepted in writing.
7. Print post-conversion counts (all zero), archive path, manifest summary. Smoke checks and
   reopen per quickstart (FR-029).

## Analyze amendments (2026-12-10)

- Dashboard/AI fields removed (complete enumeration): student `claims{}`, `reports{}` blocks,
  `openLostFoundItems`, `lostItems`; admin totals `foundItems`, `pendingMatches`,
  `pendingClaims`, `usersByRole` Officer row, `moduleVolume` Lost & Found rows, per-building
  `lostFoundReports`; AI stats `stats.lostFound{...}` + same per-building field. There is no
  admin `lostFound` block in the dashboard payload (that block is AI-stats only).
- Actor snapshot serialization: activity-log actor serializes as
  `{id: null, name, nameAr, email: null, role: 'LOST_FOUND_OFFICER', historical: true}` when
  the user document is gone; client renders name + «مسؤول المفقودات (سابقًا) / Lost & Found
  Officer (former)» from a dedicated historical-label constant (not the deleted role label
  map), in activity-log page, governance ledgers and dashboard recent-activity alike.
- AI insight cache: purge WITHOUT export (regenerable). Post-conversion zero counts =
  `lostfounditems`, `itemmatches`, `claimrequests` collections dropped; Officer users 0;
  Lost-&-Found notifications/logs 0; notifications to former Officers 0; `LF`/`CLM` counters
  0; `aiinsightcaches` 0; served local uploads Lost-&-Found files 0.
