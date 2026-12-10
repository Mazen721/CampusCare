# SC-001–SC-009 Evidence (Phase 8 final gate, 2026-12-10)

Automated gates: root `npm test` green (zero-trace gate tests + zero-trace
gate 0 hits / 438 files + server suite 320/320, 27 files, sequential);
server + client typecheck clean; root `npm run build` green (only the
pre-existing >500 kB chunk warning).

Live walk (seeded real stack, `test-artifacts/003/phase-8/`, uncommitted):
106 pages — every nav entry × 5 roles, desktop 1440 + mobile 390, AR full,
EN + 360px spots, forbidden spots for TECHNICIAN/STUDENT_EMPLOYEE.
0 error pages, 0 overflow, 0 NaN/undefined, 0 raw i18n keys, 0 empty pages.
API avg 55 ms / max 290 ms; page settle avg 2,847 ms incl. networkidle +
700 ms dwell under Vite dev (no API-side lag).

Journey (same run): today board 4 done / 1 pending → manager excuse (201)
→ un-excuse (200) → engineer UI submit of DC evening receiving at 390px in
12.6 s wall-clock including page loads (all-OK fast path + readings) →
board 5/5 done → manual fault filed (200), fault-origin requests visible
in manager queue (3) → correction requested (201) and manager-approved
(200) → seeded pending handover manager-approved (200) → daily report
(expected 5, done 5, seededDone 4) → audit: manager checklist-scoped 200,
engineer 403 → print previews check/fault/handover/daily all render with
required stamps (MNU-DC-F-01 on fault only, «نموذج داخلي» elsewhere), A4
PDFs produced.

- **SC-001** (<5 min submit): live UI submit 12.6 s at 390px incl. loads.
- **SC-002** (identity/stamps/no backdate/duplicate race): phase 3 + phase 8
  suites; submission lock, cutoff, idempotency and race tests green.
- **SC-003** (critical → queue ticket/occurrence + notification): phase 4
  suite (critical matrix, occurrence concurrency, queue-spam scenario) +
  live manual-fault → manager queue leg.
- **SC-004** (dashboard 5 slots + overdue strip): phase 7 suite + live
  manager dashboard screenshot (5/5 card, overdue banner «عندك 1 قائمة
  يومية فائتة») with 0 manual entry.
- **SC-005** (report recomputation/denominators): phase 7 suite independent
  recomputation; live daily summary excludes seeded from denominator.
- **SC-006** (permission isolation): T062 matrix — 45 routes × 5 roles =
  225 assertions + meta/locations/dashboard/notifications/stripping, in
  `checklist-phase8.test.ts` (16/16); live forbidden spots clean.
- **SC-007** (paper-form coverage): `paper-form-coverage.md` audit — every
  section mapped or explicitly dropped, 0 silently lost.
- **SC-008** (A4 print): phase 7 print evidence (15-device handover
  pagination) + phase 8 print previews/PDFs for check/fault/handover/daily.
- **SC-009** (390px acceptance): live walk 390 + 360 spots, 0 overflow;
  all-OK fast path used in timed submit; AR/EN nav labels walked.

Alive-vs-dead sign-off: alive — navy focal heroes with real numbers
(today board 4/5, manager dashboard checklist card + rose overdue banner),
status colour system, mobile bottom dock with raised centre action; no
dead/empty sections found in 106 pages.

Defect found and fixed in-phase: manager opening `/activity-logs` triggered
an admin-only `/users` call (403 console errors). Actor directory query is
now admin-only and the actor filter is hidden for managers (their audit
read is checklist-scoped server-side). Re-walked clean (0 error pages).

**Reseed-before-showcase**: seeded samples are relative to the seed date
and age (open fault / pending handover age-capped at seed time). Before any
showcase re-run, on a disposable/demo database only:
`npm run seed -w server` — WARNING: seed DROPS the database and refuses
production. Never seed a database holding real data.
