<!--
Sync Impact Report
- Version change: 1.0.0 → 2.0.0 (MAJOR: principle removal + scope redefinition)
- Modified principles:
  - IV. State Machines Govern Status: removed Lost & Found item/claim machines (MASTER_SPEC
    sections 6.2, 6.4); maintenance request/work-order machines remain.
  - V. Transactional Integrity: removed claim-approval/handover examples.
  - VIII → VII. Privacy by Default: removed `privateIdentificationDetails` (Lost & Found field).
  - IX → VIII. Frozen Scope: scope redefined as maintenance-only plus the daily checklist
    module (specs 002/003); Lost & Found reintroduction forbidden; MASTER_SPEC Lost & Found
    sections superseded.
  - X → IX. Verified Vertical Slices: renumbered only.
- Removed principles: VII. Deterministic Matching (Lost & Found only; no maintenance analogue).
- Added sections: none.
- Other changes: intro now names specs 002/003 as governing for the new scope; Technology &
  Scope Constraints drops the fixed 13-collection count; Development Workflow drops the 7-day
  plan/cut order and Lost & Found test list; workflow now records the Spec Kit + Goldfish flow
  and the no-push-without-order rule.
- Templates: plan/spec/tasks templates read this file at runtime; no edits required.
- Follow-up TODOs: MASTER_SPEC.md, README and product docs still describe Lost & Found; spec 002
  governs their cleanup. Until then, where they conflict with this constitution, this file wins.
-->
# CampusCare Constitution

CampusCare is a maintenance-only platform for Mansoura National University. Scope and behavior
are governed by the feature specs under `specs/` — currently 002 (maintenance-only conversion:
complete Lost & Found removal) and 003 (daily checklist for the Data Center and CCTV monitoring
room). MASTER_SPEC.md (v4.0 Lean) remains the reference for pre-existing maintenance behavior;
its Lost & Found sections (6, and Lost & Found parts of sections 2–4, 8–16) are superseded and
MUST NOT be implemented or reintroduced.

## Core Principles

### I. Modular Monolith Monorepo
The system MUST be a TypeScript monorepo with `/server` (Express, Mongoose, MongoDB Atlas) and
`/client` (React, Vite, Tailwind, shadcn/ui). The backend MUST be one deployable organized as one
folder per module (routes, controller, service, model, validation). Microservices are forbidden.
Rationale: a small team cannot afford distributed-system overhead.

### II. Real Persistence Only
All data shown in the app MUST come from MongoDB. Mock data, hardcoded dashboard numbers and
placeholder pages are forbidden. Demo data MUST be created only by the seed script.

### III. Secured, Layered API
Every `/api/v1` route MUST require JWT Bearer authentication, except `POST /auth/login`,
`POST /auth/demo-login` (exists only when `DEMO_MODE=true`) and `GET /health`. Every route MUST
apply Zod validation, role authorization and service-layer ownership checks. Controllers MUST
handle HTTP only; business rules, state transitions and side effects (notifications, activity
logs) MUST live in services.

### IV. State Machines Govern Status
Status changes MUST occur only through the state machines for maintenance requests and work
orders (MASTER_SPEC sections 5.2, 5.3) and any state machine a later spec defines (e.g.
checklist submission lifecycle in spec 003). Free-form status update endpoints are forbidden.
Each machine MUST be a validator that rejects disallowed transitions.

### V. Transactional Integrity
Multi-document operations (approve request + create WO, reopen, and any multi-record operation a
later spec defines, such as a critical checklist finding raising a fault ticket) MUST use
Mongoose transactions. Development MUST use MongoDB Atlas or a replica set.

### VI. Bounded, Fail-Safe AI
Gemini MUST be called via `@google/genai` from the backend only, with `GEMINI_API_KEY` and
`GEMINI_MODEL` read from env. AI is limited to the two features in MASTER_SPEC section 7 (Work
Order summary, Maintenance Insights), both maintenance-scoped. AI MUST NOT invent statistics;
all numbers come from database aggregates. Every AI call MUST have a non-crashing fallback.

### VII. Privacy by Default
`passwordHash` and any field a spec marks sensitive MUST use `select: false` and MUST never
appear in public responses. Privileged paths MUST opt in explicitly, and tests MUST prove
restricted data (including the daily checklist module, spec 003) is never returned to roles
without access.

### VIII. Frozen Scope
Only features in the governing specs under `specs/` may be built. The product scope is
maintenance (requests, work orders, preventive maintenance, technicians, locations, dashboards,
notifications, activity logs, the two AI features) plus the daily checklist module of spec 003.
Lost & Found is out of scope permanently: no Lost & Found pages, routes, roles, data or wording
may be added back. Anything a spec lists as out of scope MUST NOT be added.

### IX. Verified Vertical Slices
Work MUST proceed as vertical slices (model → service → route/controller → UI). Each slice MUST
be verified end to end before the next one starts.

## Technology & Scope Constraints

- Stack per MASTER_SPEC section 1; env vars per section 12; data model and API contract per the
  governing feature specs (MASTER_SPEC sections 4 and 9 apply only where a spec has not
  superseded them).
- Resolved decisions in MASTER_SPEC section 2 remain final except those concerning Lost & Found,
  which are void.
- Images are stored as `{ url, publicId }` via Cloudinary; binaries are never stored in MongoDB.

## Development Workflow & Quality Gates

- A phase is complete only when server and client compile with zero TypeScript errors, its vitest
  tests pass, and its workflow is manually verified.
- Unit tests for state machines, recurrence, permission boundaries and any calculation a spec
  defines (e.g. checklist report aggregates) MUST ship in the same phase as the code they cover.
- Spec Kit flow per feature: constitution → specify → clarify → checklist → plan → Goldfish
  review (two zero-context reviewers attack spec + plan; the product owner approves which
  findings get fixed) → tasks → analyze → implement. `taskstoissues` is not used.
- Nothing is pushed to GitHub without the product owner's explicit order.

## Governance

This constitution supersedes other practices. Amendments require updating this file with a Sync
Impact Report and a semantic version bump (MAJOR: principle removal/redefinition; MINOR: new
principle or section; PATCH: wording). Every spec, plan, task list and implementation review MUST
check compliance with these principles; deviations MUST be justified in writing.

**Version**: 2.0.0 | **Ratified**: 2026-11-05 | **Last Amended**: 2026-12-10
