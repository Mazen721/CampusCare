# Quickstart & Validation: Daily Checklist

**Precondition**: spec 002 implemented (maintenance-only, 4 roles, zero-trace gate green).

## Setup (demo)
```bash
npm install
cp server/.env.example server/.env   # MONGODB_URI (replica set), JWT_SECRET, DEMO_MODE=true
cp client/.env.example client/.env   # VITE_API_URL, VITE_DEMO_MODE=true
npm run seed -w server               # WARNING: seed DROPS the database and refuses
                                     # NODE_ENV=production. Creates areas, devices,
                                     # 2 demo engineers in 3/2 rotation
                                     # (demo.engineer@ / demo.engineer2@mansnu.edu.eg),
                                     # 14 days of seeded:true sample checks, 3 faults
                                     # (1 open, age-capped), 2 handovers (1 pending)
npm run dev                          # server :5000, client :5173
```

**Reseed-before-showcase is required**: seeded checks/faults/handovers are relative to the
seed date (open fault / pending handover age-capped). Re-run the seed on the showcase morning
so today board, overdue strip and reports demo correctly. Never seed a database with real data.

## Production bootstrap (separate from seed)
```bash
# Idempotent: upserts the 2 areas + form-derived devices, ensures indexes
# (incl. unique duplicate index) + counters. Safe to re-run; never wipes.
npm run bootstrap:checklist -w server
```
Then Admin provisions real ENGINEER accounts via user management (Arabic name `nameAr`
required). `DEMO_MODE=true` in production boots with a loud warning and demo-login is refused.

## Automated checks
```bash
npm run check:zero-trace             # still green (003 vocabulary must not trip the gate)
npm run typecheck -w server && npm run typecheck -w client
npm test -w server                   # incl. cairoTime (windows/cutoff/Saturday week),
                                     # expected derivation (5/day, excused/emergency),
                                     # exact-set/TEMPLATE_STALE, duplicate race + retry,
                                     # critical->ticket/occurrence, correction overlay,
                                     # handover SM, derived fault status, permission
                                     # matrix incl. /meta + locations + dashboard,
                                     # report recomputation, bootstrap idempotency
```

## Manual validation
1. **Engineer check (5 slots)**: demo-login as Engineer → lands on today board showing exactly
   **5 slots** (DC receiving ×2, CCTV receiving ×2, DC maintenance morning only — no evening
   maintenance) → submit DC morning receiving (one system لا يعمل + note + impact, temperature
   29 °C + note + impact) → locked, stamped inspected-at/submitted-at, overall state derived;
   fault tickets in Manager queue + notifications, expected-downtime/work-impact shown
   not-assessed (blank) until manager assesses; second submit same slot → blocked naming the
   first performer; retry/double-click → `ownSubmission: true`, no duplicate faults.
2. **Persistent fault**: next shift, same device still DOWN → submit → occurrence appended to
   the existing fault (count/age on queue), **no new ticket**, no repeat notification; close
   the ticket, find it DOWN again → new fault linked as recurrence.
3. **Manager visibility, excused, emergency**: Manager dashboard/today board shows
   done/pending/missed/excused + overdue-previous-days strip + login badge until acknowledged;
   Manager cannot submit a routine check (API 403) and Admin never can; mark a slot
   «excused — no engineer on duty» with reason → excluded from compliance, shown separately;
   perform an emergency check → stamped manager-performed, flagged in reports, Admin notified,
   not counted as engineer performance. Amendment note appends, is audited, can raise a linked
   fault/annotate counts; engineer view shows no amendments.
4. **Correction + void**: engineer requests correction of a wrong reading with reason →
   manager approves → reports use corrected value, original in audit; a ticket auto-created in
   error auto-closes «created in error» (excluded from closure stats). Void a wholly wrong
   check → slot freed, original retained voided, replacement submittable within cutoff.
   Late submission after end of next calendar day → refused, slot permanently missed.
5. **Fault chain**: Manager approves fault request → WO created → assigns Technician →
   technician completes → fault derived status RESOLVED on check/device/fault views; engineer
   reads/confirms/reopens own fault request, gets no feedback prompt, cannot create general
   requests; manual fault with future occurredAt / wrong-area device / body reporter fields →
   rejected; manual fault duplicating an open fault → warning → occurrence append.
6. **CCTV + handover**: submit CCTV evening check (roll-up down-count for cameras); create CCTV
   handover (KPIs self-reported + source/period) → receiver accepts with own account (or
   external-paper marker) → Manager (not creator, not a party) approves → device snapshot
   frozen at approval, printable, immutable; rejection requires reason → clone to new draft;
   edit/withdraw while pending works.
7. **Reports/print**: daily report and Saturday–Friday weekly report match seeded records
   (denominators ended-shifts only, excused/seeded excluded, per-engineer counts manager-only,
   generated-at/as-of stamps; regeneration after cutoff identical); print one check, one fault
   (MNU-DC-F-01 only code), one 15-device handover, daily + weekly reports — Arabic RTL A4
   portrait, repeating headers, no orphan stamp block, Western digits, amendments/corrections
   shown, unassessed blank, «نموذج داخلي» + record number on non-fault printables, no data
   beyond the printing role's screen access.
8. **Mobile**: 390 px viewport — check form no horizontal scroll, tap targets ≥44 px, all-OK
   fast path then exceptions, per-section completion, sticky progress/submit, Arabic decimal
   separator `٫` parses; nav labels fit hamburger in AR and EN; manager checklist is one
   grouped entry with tabs. Draft survives submit failure, dies at shift end/logout/user switch
   (sessionStorage only).
9. **Exclusion**: Student and Technician see no checklist nav; direct `/checklist` URL →
   forbidden; `GET /api/v1/checklist/today`, `/checklist/reference` with their tokens → 403;
   `GET /api/v1/meta`, locations and dashboard payloads contain no checklist data for them;
   engineer locations = only the two area locations.

## Analyze amendments (2026-12-10)

- `bootstrap:checklist` server script is created by the bootstrap task (does not exist yet);
  `check:zero-trace` comes from spec 002. Manual acceptance: SC-001 stopwatch run at 390px,
  SC-008 A4 print-preview checklist, SC-009 390px screenshots — evidence recorded at the
  final gate. Reseed before showcase remains required.
