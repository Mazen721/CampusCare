# Quickstart & Validation: Maintenance-Only Conversion

Revised in the Goldfish remediation session 2026-12-10. The conversion runbook below is
**binding** (FR-029) — the order is not a suggestion.

## Prerequisites
- Node.js 20 LTS, npm 10; MongoDB Atlas/replica set (transactions)
- For conversion of a real database: a scheduled maintenance window, a backup whose restore
  point is **verified** (not just taken), an archive directory **outside** the repo working
  tree (empty), a named archive custodian + retention/deletion date, the archive passphrase
  (environment variable, held by the custodian), and the owner-signed image decision
  (delete vs retain, FR-030) recorded below before starting

## Automated checks (after implementation)
```bash
npm run check:zero-trace              # 0 hits outside FR-026 exact-file exceptions (SC-001)
npm run typecheck -w server && npm run typecheck -w client   # zero errors (SC-004)
npm test                              # root test runs the gate, then the server suite
npm run build                         # root build runs the gate first, then builds
```
Reintroducing a Lost & Found term (content or filename, tracked or untracked-not-ignored)
must fail both `npm test` and `npm run build` (User Story 6 scenario 2). Test pruning is
verified against the FR-025 name-level inventory: 0 non-Lost-&-Found tests lost.

## Fresh-seed validation (SC-005, SC-006, SC-007)
```bash
npm run seed -w server                # 4 demo accounts, maintenance data only
npm run dev                           # server :5000, client :5173
```
1. Demo sign-in offers exactly Admin / Manager / Technician / Student; each lands on a working
   maintenance dashboard. Login/brand show "CampusCare" — the «منظومة الصيانة والمتابعة
   اليومية» / "Maintenance & Daily Follow-up System" subtitle appears only once spec 003 has
   landed (FR-022 deploy coupling); 002 alone must not promise daily follow-up.
2. Maintenance journey: student submits request → manager approves (WO created) → assigns →
   technician starts/completes → student confirms + feedback. Dashboard numbers move.
3. Student dashboard: two maintenance action cards (Report issue; My requests), 2-column on
   desktop, stacked on mobile; tracker + recent-updates below. Admin dashboard: two domain
   monitors, single-series building chart, ledgers with no Lost & Found filter. AI insights
   drawer (admin/manager) maintenance-only (FR-032).
4. Former URLs (`/lost-found`, `/lost-found/items`, `/lost-found/claims`, …) show NotFound;
   `GET /api/v1/lost-found/items` returns 404 with any token.

## Converting an existing database (owner-run runbook, FR-029)

Record before starting (sign-off block — fill in, keep with the archive manifest):

- Backup location/identifier: __________  Restore point verified by/at: __________
- Archive custodian (named): __________  Retention/deletion date: __________
- Image decision (FR-030): delete / retain (circle one) — signed: __________ date: ______

Binding order:

1. **Maintenance window / write-freeze.** Announce the window; put the system in maintenance
   mode. Signed-in users see a maintenance notice and the API refuses writes; sessions are
   preserved and nobody works against a half-converted system.
2. **Backup + verify restore point.** Take the backup and verify it can be restored; record
   its location above. No verified backup = do not proceed.
3. **Deploy new code** (still frozen). From this moment `authenticate` rejects Officer tokens
   (stored role ∉ `ROLES`, FR-007) even though Officer documents still exist.
4. **Convert.** Dry-run first, read the referential report and image inventory, then apply:
   ```bash
   # Dry-run: counts + FR-031 reference report + image inventory, nothing written
   npm run convert:maintenance-only -w server

   # Apply: refuses without backup confirmation, signed image decision, custodian,
   # retention date and an empty archive dir; writes a fresh timestamped subdir
   ARCHIVE_PASSPHRASE=... npm run convert:maintenance-only -w server -- \
     --apply --archive-dir /path/outside/repo/campuscare-lf-archive \
     --backup-location <backup-id-or-path> --backup-verified \
     --image-disposition delete --image-decision-by "<owner name> <date>" \
     --custodian "<name>" --retention-until <YYYY-MM-DD>
   # Production additionally requires: --confirm-production
   ```
   The script exports (raw driver, incl. `select: false`, excl. `passwordHash`), verifies
   record-level checksums against the manifest before deleting anything, encrypts the archive
   (`0600`), aborts if maintenance records reference Officer users (FR-031d — owner decision
   required, then re-run), backfills actor snapshots, deletes/drops, then executes and
   verifies the image disposition. If it fails partway, resume against the ORIGINAL manifest
   — never re-export over it:
   ```bash
   ARCHIVE_PASSPHRASE=... npm run convert:maintenance-only -w server -- \
     --resume /path/outside/repo/campuscare-lf-archive/<timestamped-subdir>
   ```
5. **Smoke checks** (still frozen): `/health` ok; sign-in works for the 4 remaining
   roles; Officer sign-in fails and a pre-conversion Officer token gets 401 on `/meta`,
   `/locations`, `/notifications`, `/auth/me`, `/dashboard`; `/meta` shows 4 roles and no
   Lost & Found fields; former `/lost-found/*` routes 404; dashboards match FR-032;
   notifications/activity logs show no Lost & Found entries (kept maintenance audit entries
   render actor snapshots); post-conversion counts zero; image disposition verified (or
   failures listed and accepted in writing); zero-trace gate green on the deployed tree.
6. **Reopen.** Lift the maintenance window. Remaining-role sessions continue; Officer sessions
   get 401 and land on the login page.

**Rollback**: before step 4, redeploy the previous code and unfreeze. After step 4, restore
the verified backup and redeploy the previous code — the export archive is a record, not a
rollback mechanism, and images deleted under the signed FR-030 decision are not restored by a
database restore.

Keep the encrypted archive with the standalone Lost & Found system's records under the named
custodian until the retention/deletion date — it is the only copy. Losing the passphrase
makes it unreadable.

## Manual walkthrough (SC-007)
Every navigation entry for each of the 4 roles, in Arabic and English, desktop and mobile:
no Lost & Found mention, empty section or dead link; dashboards per FR-032; every document in
the FR-021 inventory describes maintenance-only; MASTER_SPEC.md / SPECKIT_PROMPTS.md /
arabic_i18n_plan.md open with the superseded banner. Supervisor wording: «no trace in the
running system and current-product docs; archived history retained and marked».

## Analyze amendments (2026-12-10)

- Smoke check is `GET /health` (not `/api/health`). Conversion runs from an operator repo
  checkout (archive lands on that machine); `--archive-dir` is a parent directory that may
  already contain earlier timestamped archives. Maintenance window: set
  `MAINTENANCE_MODE=true` on the server (writes 503, banner shows), verify `/health` reports
  `maintenance:true`, deploy, convert, smoke, unset, reopen.
