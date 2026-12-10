# Research: Maintenance-Only Conversion

Decisions grounded in the codebase at main @ `9ce3067`. Checklist references are to
[checklists/conversion-safety.md](./checklists/conversion-safety.md). R1–R8 were revised in the
Goldfish remediation session 2026-12-10 (spec.md Clarifications); R9 is new.

## R1. Where the footprint actually is
- **Decision**: Treat `server/src/config/constants.ts` (`ROLES`, `LOST_FOUND_CATEGORIES`,
  `ITEM/CLAIM/MATCH_STATUSES`, `REPORT_TYPES`, `DEMO_ACCOUNTS`) and its client mirror
  `client/src/types/auth.ts` as the compiler-driven checklist: shrink the enums first and let
  TypeScript enumerate every consumer.
- **Rationale**: User model enum, user/demo-login Zod schemas, meta service, seed and
  `Record<Role,…>` maps (demo accounts, role labels, navigation, dashboard switch) all derive
  from these tuples. Grep baseline: 72 files match `LOST_FOUND|lostFound|lost-found` in
  `server/src`+`client/src` (77 incl. tests/docs per spec audit).
- **Alternatives**: Manual file-by-file deletion list (misses shared-component references:
  AppShell, NotificationBell, StatusBadge, student/admin dashboards, AI insights prompt).

## R2. Removal order
- **Decision**: Compile-green slices (plan.md Key Design Elements), preceded by recording the
  FR-025 test-name inventory; server before client, tests pruned with the code they cover,
  docs/branding last, gate throughout.
- **Rationale**: Constitution IX (verified slices); each slice ends typecheck-clean so a
  regression is attributable to one slice. Client has no test suite, so client slices rely on
  typecheck + build + SC-007 walkthrough.
- **Alternatives**: One big-bang delete (unreviewable, breaks bisect); feature-flag hide
  (explicitly forbidden by FR-003).

## R3. Zero-trace gate implementation (CHK004, CHK030)
- **Decision**: `scripts/check-zero-trace.mjs` (Node stdlib), root script `check:zero-trace`,
  **wired into root `test` and `build`** (FR-026, User Story 6 scenario 2). Scope: contents
  AND filenames of tracked + untracked-not-ignored files
  (`git ls-files --cached --others --exclude-standard`), exits 1 listing
  `path:line:pattern` (or `path (filename):pattern`). Patterns exactly as FR-026:
  `lost-found`, `lostFound`, `LostFound`, `LOST_FOUND`, `Lost & Found`, `Lost and Found`,
  word-boundary `officer` (case-insensitive) + `OfficerDashboard`/`officerDashboard`,
  word-boundary `claims`, word-boundary `matches`, `HANDOVER_COMPLETED`, `CLAIM_APPROVED` and
  all `CLAIM_*`/`MATCH_*`/`ITEM_*` strings, `APPROVED_FOR_HANDOVER`,
  `privateIdentificationDetails`, `itemMatch`, `claimRequest`, `LF-`, `CLM-`, Arabic مفقود,
  المفقود, مفقودات, المفقودات, مكتب المفقودات, معثور, المعثورات (substring match — Arabic
  prefixes attach; معثور/المعثورات added on evidence: 61 occurrences in the Arabic locale,
  the "found items" half of the vocabulary the original list missed). Exceptions are the
  **exact `*.md` files enumerated in FR-026** (specs/001, 002 and 003 packages file by file,
  `MASTER_SPEC.md`, `SPECKIT_PROMPTS.md`, `arabic_i18n_plan.md`,
  `.specify/memory/constitution.md`) — no directory-prefix exemptions. The gate script is
  exempt only inside its marked pattern-literal region
  (`// zero-trace-patterns:start` … `:end`); the rest of the script and its filename are
  scanned.
- **Rationale**: Tracked-only scanning missed untracked files a reviewer would still see, and
  filename traces (e.g. a leftover `lostFound.ts`) entirely. Directory exemptions would let a
  future file under `specs/002…/` smuggle terms in; exact files keep the exception auditable
  and FR-026 is amended to add any future package. Generic words stay unflagged (FR-027);
  `officer`/`claims`/`matches` are patterns because in this codebase they only named the
  removed module. The proven claim is the supervisor wording: «no trace in the running system
  and current-product docs; archived history retained and marked».
- **Alternatives**: Vitest test (server suite shouldn't own repo-wide doc scanning; script
  also runs without DB/deps — but it must still run in the test/build flow, hence the root
  script wiring); grep in CI only (no CI exists in repo); whole-file self-exemption for the
  gate script (hides real traces planted in its comments/strings).

## R4. Export-then-drop conversion (CHK009, CHK013, CHK014, CHK015)
- **Decision**: `server/src/migrations/convert-maintenance-only.ts`, run via
  `npm run convert:maintenance-only -w server -- [--apply] [--resume <subdir>] …`. Dry-run
  default prints counts, the FR-031 referential report and the FR-030 image inventory.
  `--apply` requires `--archive-dir` (empty/nonexistent, outside repo; script creates a fresh
  timestamped subdirectory and **refuses a non-empty target — never overwrites**),
  `--backup-location` + `--backup-verified` (FR-029), `--image-disposition` +
  `--image-decision-by` (FR-030), `--custodian` + `--retention-until` (FR-028), archive
  passphrase via environment, `--confirm-production` in production. Apply: (1) **raw-driver**
  export (bypasses Mongoose projection, so `select: false` fields incl.
  `privateIdentificationDetails` are included; `passwordHash` stripped from Officer users and
  its absence verified) of `lostfounditems`, `itemmatches`, `claimrequests`, Officer `users`,
  notifications per FR-031a, activity logs per FR-031b, `counters` `LF`/`CLM`, plus the image
  inventory; (2) `manifest.json` with per-file count + file SHA-256 + **per-record SHA-256
  list**, DB name, timestamp, backup location, image inventory/decision, custodian, retention
  date; (3) verify before any delete: JSON-parse every exported line, counts and record
  checksums match live → manifest → re-read files — abort untouched on any mismatch;
  (4) encrypt the archive at rest (Node `crypto`, AES-256-GCM, passphrase from env; files
  `0600`, dir `0700`; plaintext working files removed); (5) FR-031d abort check (maintenance
  records referencing Officer users); (6) actor-snapshot backfill on kept maintenance activity
  logs (FR-031c); (7) delete exported notifications/logs, Officer users, `LF`/`CLM` counters,
  purge `aiinsightcaches`, drop the three collections; (8) execute + verify image disposition
  (R6); (9) print post-counts (all zero) + archive path. **Resume**: `--resume <subdir>`
  re-validates the ORIGINAL manifest (decrypt, parse, checksums) and completes only remaining
  steps — never re-exports, never supersedes. Failure before a verified manifest = nothing
  deleted; start a new timestamped archive. Runbook order, window behavior and rollback are
  FR-029/quickstart, binding.
- **Rationale**: FR-014 order is export → drop; record-level checksums make "exported"
  provable per record before destruction (counts alone cannot detect a truncated/corrupted
  record set of the same size). Raw-driver export is required because schema-level export
  silently omits `select: false` data — the archive would be incomplete exactly where it is
  most sensitive. Drops cannot run inside a Mongoose transaction, so safety comes from
  verify-before-delete + manifest-bound resume rather than atomicity; the old "re-run
  no-ops / exports empty sets" idempotency claim was unsafe (a re-run after partial deletion
  would export the remainder as if complete and could overwrite the real archive) and is
  replaced by refuse-non-empty + resume-against-manifest. Encryption/custodian/retention
  because the archive contains `privateIdentificationDetails` and claim evidence references.
- **Alternatives**: `mongodump` of whole DB (archives everything incl. secrets, not targeted);
  soft-delete flags (forbidden stored-but-invisible); automatic migration on server boot
  (forbidden: owner-run only); counts-only manifest (rejected by Goldfish, see above).

## R5. Sessions and authorization after role deletion (CHK008)
- **Decision**: `authenticate` gains an explicit role-membership check: a stored role not in
  the current `ROLES` tuple → 401. No token blocklist. `authorizeRoles` call sites lose the
  Officer role; Zod `z.enum(ROLES)` rejects creating/demo-signing-in as Officer with 400.
  Test (FR-007): pre-conversion Officer token against `/meta`, `/locations`,
  `/notifications`, `/auth/me`, `/dashboard` — all refuse (401, no 500) with the Officer
  document still present, and again after deletion.
- **Rationale**: The earlier claim "deleting Officer documents kills live sessions" is true
  only after conversion. Verified in code: `shared/middleware/authenticate.ts` checks token
  validity, user existence and `isActive` — it does NOT validate role. The FR-029 runbook
  deploys new code before converting, so in that window an Officer token would pass
  `authenticate` and reach every authenticated-only route (and role-switching code could 500
  on the unknown role). The membership check closes the sequencing window and any future
  stale-role document.
- **Alternatives**: Token blocklist/versioning (heavier, unnecessary); convert before deploy
  (old code would break against converted data and the window would still exist in reverse).

## R6. Images and AI cache (CHK014)
- **Decision**: Image disposition is decided and executed **inside** the conversion (FR-030),
  not an owner follow-up. The manifest inventories every referenced image: Cloudinary
  `{url, publicId}` from item `images[]` and claim `supportingEvidence[]`, and local files
  where the URL path is `/uploads/<file>` (served from `server/uploads/`,
  `shared/services/upload.service.ts` local fallback). `--apply` requires the owner-signed
  decision (`--image-disposition delete|retain`, `--image-decision-by "<name> <date>"`,
  recorded in manifest + runbook). Delete: Cloudinary `destroy` per `publicId` + local file
  removal, each verified (destroy result `ok`/`not found`, file absent); failures are listed
  and the conversion reports **incomplete** until resolved or accepted in writing. Retain:
  Cloudinary assets stay, recorded as retained-with-archive; local files are moved out of the
  served uploads directory into archive custody. Either way no Lost & Found file remains in
  the served uploads directory (the uploads mechanism itself stays — maintenance uses it).
  AI insight cache is purged in-script (regenerable, may contain Lost & Found prose — FR-013).
- **Rationale**: "Optional follow-up" meant the trace could persist indefinitely on shared
  external storage with nobody accountable; the signed in-conversion decision makes the
  irreversible choice explicit and auditable, including the rollback consequence (a database
  restore does not bring deleted images back, FR-029).
- **Alternatives**: Silent remote deletion (irreversible, cross-system blast radius, unsigned);
  leaving assets unreferenced (the rejected follow-up model).

## R7. Documents inventory, subtitle, deploy coupling (CHK005, CHK022)
- **Decision**: Current-product docs rewritten maintenance-only, complete inventory in FR-021:
  `README.md`, `client/PRODUCT.md`, `client/DESIGN.md`, `client/index.html` title/meta,
  root/server/client `package.json` descriptions, login/brand subtitle surfaces. Archived
  with superseded banner: `MASTER_SPEC.md`, `SPECKIT_PROMPTS.md` (FR-024) and
  `arabic_i18n_plan.md`. English subtitle fixed in spec FR-022: "Maintenance & Daily
  Follow-up System"; Arabic «منظومة الصيانة والمتابعة اليومية». **Both land with spec 003**;
  if 002 ships alone, titled surfaces show "CampusCare" without the daily-follow-up promise
  (maintenance-only descriptor at most).
- **Rationale**: Closes the inventory gap; banner-archiving the i18n plan matches FR-024's
  principle without rewriting history. Subtitle coupling prevents advertising a capability
  (daily follow-up) that does not exist until 003.
- **Alternatives**: Shipping the subtitle with 002 (rejected: false promise if 003 slips);
  rewriting arabic_i18n_plan.md as current docs (it is a historical plan).

## R8. Seed and demo after conversion
- **Decision**: Seed creates 4 demo accounts (admin, manager, technician, student) +
  technicians, locations, maintenance/preventive/feedback demo data; `demoData.ts` Lost &
  Found sections and `DemoDataCounts.lostItems` removed; seed still refuses production.
  Demo-login offers 4 roles.
- **Rationale**: FR-009/FR-016/SC-006; `DEMO_ACCOUNTS: Record<Role,…>` forces the shape.

## R9. Preservation evidence: test inventory floor + dashboard composition (CHK019)
- **Decision**: FR-018 is enumerated (a)–(n) with named suites; dashboard/meta shape changes
  and AI prose are explicitly excluded from "identical" (AI acceptance: shape + fallback +
  no-Lost-&-Found-content assertions). Pre-conversion baseline recorded at main @ `9ce3067`
  (test declarations per suite): integration — ai-cache-migration 1, day1 13, day2 35, day3
  17, day4 7, day5 4, day6 17, demo-off 2, public-items 10; unit — dateLocale 7,
  i18n-phase5 12, i18n-phase7 11, i18n-phase8 4, item-claim.sm 10, matching 9,
  notification-localization 9, projection 3, recurrence 10, request.sm 5, workOrder.sm 4.
  Wholly-Lost-&-Found suites deleted entire: `public-items`, `item-claim.sm`, `matching`,
  `projection` (32 declarations). All other suites are pruned case-by-case under the FR-025
  rule: record every test name before deletion; post-conversion name diff proves every
  removed name was a Lost & Found case and every non-Lost-&-Found test survives by name.
  Dashboard composition is FR-032 (student 2-card Row 1 `lg:grid-cols-2` / stacked mobile,
  tracker 8/4 + rail; admin 2 domain monitors, single-series building chart, ledgers without
  Lost & Found filter; AI drawer placement unchanged, maintenance-only content).
- **Rationale**: "Behavior identical" without enumeration is untestable, and pruning shared
  suites without a name floor silently drops maintenance coverage. Counts alone are not the
  floor (declaration counts ≠ expanded cases where `it.each` is used) — names are.
- **Alternatives**: Coverage-percentage floor (gameable, doesn't prove specific behaviors
  survive); leaving dashboard layout to implementer reflow (CHK019 gap: "no empty sections"
  had no acceptance shape).

## Analyze amendments (2026-12-10)

- **R3 gate regexes (pinned)**: case-insensitive unless noted — `lost[-_ ]?found`, `lostFound`,
  `LOST_FOUND`, `officer` (substring), `\bclaims\b`, `Claims(?=[A-Z]|$)`, `(?<=[a-z])Claims\b`,
  `\bmatches\b`, `Matches(?=[A-Z]|$)`, `Claim[A-Z]`, `Match[A-Z]`, `matching\.config`,
  `claim\.sm`, `item-claim`, `HANDOVER_COMPLETED`, `CLAIM_[A-Z_]+`, `MATCH_[A-Z_]+`,
  `ITEM_[A-Z_]+`, `APPROVED_FOR_HANDOVER`, `privateIdentificationDetails`, `itemMatch`,
  `claimRequest`; case-sensitive `(?<![A-Za-z])LF-`, `(?<![A-Za-z])CLM-`; Arabic substrings
  مفقود، المفقود، مفقودات، المفقودات، مكتب المفقودات، معثور، المعثورات، مطالب، المطالبات،
  تطابق، التطابقات. Binary skip: known binary extensions or NUL byte in first 8 KB. Vendored
  tooling dirs excluded (spec FR-026 amendment). Inventory extraction: `vitest list` expanded
  names + declaration grep, both recorded; renames via old→new map.
- **R9 baseline correction**: footprint numbers in spec/plan are context only; verified
  72 src files match the narrow pattern, 20 suites, five wholly-Lost-&-Found suites incl.
  `day5`. FR-018 item→suite mapping: (a)(b) request/workOrder SM + day2/day3; (c) recurrence +
  day6; (d) calendar day4; (e) feedback day3; (f) technicians day3; (g) locations day2;
  (h) users day1/day2; (i) notification-localization; (j) activity logs day6; (k) dashboards
  day6; (l) ai-cache-migration + day4 AI summary; (m) demo-off; (n) i18n-phase5/7/8 +
  dateLocale.
- **R7 exact 002-alone strings**: tagline stays «عمليات الحرم الجامعي» / "Campus operations";
  browser title «CampusCare | إدارة عمليات الحرم الجامعي»; meta description rewritten without
  المفقودات (maintenance wording); package descriptions "CampusCare — university maintenance
  operations platform" (root/server/client, lockfile regenerated); banner template:
  «مستند مؤرشف — مستبدَل بـ specs/002-maintenance-only و specs/003-daily-checklist (2026-12-10) /
  ARCHIVED — superseded by specs/002 + 003». `.env.example` files and `client/components.json`
  added to the docs inventory check (no Lost & Found text expected; verified by gate).
