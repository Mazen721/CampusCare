# Spec 002 final gate evidence (Phase 8, 2026-12-10)

- SC-001: zero-trace gate 0 hits (393 files); root test and build run the
  gate first; planted-trace failure proven in Phase 6 and gate tests 9/9.
- SC-002: former API routes return standard 404 (18 calls anon/admin/
  student in final walk; automated coverage in removed-role-auth suite);
  former client URL goes to login signed-out and NotFound signed-in.
- SC-003: meta roles exactly the 4 maintenance roles; removed-role
  demo-login 400; pre/post-conversion token and login refusal covered by
  the 6-test removed-role-auth suite.
- SC-004: root npm test green — gate tests 9/9, server 190/190 in 18
  files; inventory final diff 205 baseline, 37 removed-module tests
  removed, 22 added, 0 other tests lost; typecheck 0 errors both sides.
- SC-005: seeded journey submit (MR-1001 SUBMITTED) -> approve (WO-1001)
  -> assign -> start -> complete -> confirm (CLOSED) -> feedback 5 stars;
  manager dashboard numbers moved at every stage (totalRequests 17->18,
  SUBMITTED 3->4->3, APPROVED 2->3->2, completedWorkOrders 8->9,
  feedback total 4->5). Permission spots: student/technician review 403,
  student/technician/manager users list 403, admin 200, anon 401,
  duplicate feedback 409.
- SC-006: fresh seed 13 accounts, 4 demo roles sign in 200, removed
  role 400; seed creates maintenance data only.
- SC-007: final live walk 146 pages, every nav entry x 4 roles, AR full
  + EN spot, desktop 1440 + 390px + 360px spot: 0 console/page/network
  errors, 0 overflow, 0 removed-module text, 0 NaN, 0 raw i18n keys,
  0 dead links, 0 empty pages. Screenshots uncommitted in
  test-artifacts/002/phase-8/.
- SC-008: conversion rehearsal evidence from Phase 7 (11/11 conversion
  tests: encrypted verified archive, refusals, resume, idempotent
  re-run, post-counts zero, snapshot rendering); suite re-run green in
  the Phase 8 root test.
- SC-009: per-phase live-walk evidence recorded Phases 3-8
  (test-artifacts/002/phase-N/, uncommitted) before each phase commit.
- SC-010: dashboards judged alive vs the Dorak reference in the final
  walk (navy focal heroes with real numbers, status colour system,
  gold-underlined nav, rose unread badge, mobile bottom bar with raised
  centre action); 0 dead/empty sections found.
- Lag: API avg 11 ms, max 51 ms over 58 calls; page settle avg 2122 ms
  including network-idle + 600 ms dwell in Vite dev, max 4710 ms; no
  API-side lag.
- Docs/branding: current docs maintenance-only, archived banners on the
  three superseded documents, exact title/description strings, 002-alone
  tagline with no daily-follow-up promise, constitution supersession
  intact.
- Delivery: local git bundle for owner review; no push.
