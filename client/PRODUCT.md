# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

CampusCare is Mansoura National University's (MNU) maintenance operations platform. Four roles,
and each person only does their own job:

- Students and employees report maintenance problems (with photos), then follow their own
  requests through review, repair, confirmation, and feedback.
- Maintenance managers review requests, approve or reject them, assign technicians, run
  preventive-maintenance plans, and track overdue and critical work.
- Technicians carry out the work orders assigned to them and record progress and completion.
- The super admin creates accounts, manages locations, reads the activity log, and oversees the
  whole operation. Managers may create technician accounts. Nobody can sign themselves up.

## Product Purpose

CampusCare exists so campus maintenance moves through a recorded path instead of informal
messages: a problem is reported, reviewed, assigned, fixed, and confirmed, with every step
stamped by who did it and when. Success means a person can sign in, see only their own work,
and carry a maintenance issue through to a recorded outcome — and management can see the state
of campus maintenance at a glance.

The committed institution is Mansoura National University (MNU).

## Positioning

It is the university's own maintenance operations tool, not a public board. A maintenance
request becomes a work order only through manager review. Preventive plans generate due work
orders so recurring upkeep is scheduled, not remembered. AI assistance (work-order summaries,
manager insights) supports the workflow and degrades to a structured fallback without a key;
it never invents operational numbers.

## Operating Context

People use it in a browser while signed in, on desktop and on phones. Places are shared records
of building, floor, and room. Notifications stay inside the product. The admin keeps users,
locations, and an activity log. Arabic is the default language, laid out right to left; English
is also available at parity.

Governing documents: `.specify/memory/constitution.md` (v2.0.0) and the spec packages under
`specs/` (002 maintenance-only conversion, 003 daily checklist). Older documents carrying an
archived/superseded banner are history, not requirements.

## Capabilities and Constraints

- Four roles only; admin-created accounts (no self-registration).
- Maintenance requests, work orders, preventive maintenance, technician directory, locations,
  users, notifications, activity logs, AI insights with fallback.
- Bilingual Arabic/English with RTL parity; official printed reports are Arabic.
- Real persistence only: every number shown comes from the database; demo data comes only from
  the seed script, which refuses to run in production.

## Brand Commitments

The product name is **CampusCare** for Mansoura National University (MNU). The committed brand
assets are `client/public/Mansoura National University Emblem.png` and
`client/public/Mansoura National University Entrance.png` (`client/public/favicon.svg` remains
the browser favicon). Identity: MNU navy and crest gold, Cairo/IBM Plex Sans Arabic + Inter.

## Evidence on Hand

- `.specify/memory/constitution.md` and `specs/` — the written product behavior.
- `client/src/i18n/locales/ar.ts` and `client/src/i18n/locales/en.ts` — Arabic and English copy.
- `client/public/Mansoura National University Emblem.png`,
  `client/public/Mansoura National University Entrance.png`, and `client/public/favicon.svg`.
- Demo accounts for the four roles can be created by the project's seed script. They are demo
  data, not evidence of a live campus.

Do not invent testimonials, unverified campus photography, usage numbers, or press.

## Product Principles

- One job done well: campus maintenance, recorded end to end.
- Each person only reaches the work their role allows.
- Work must be visible: dashboards show real state — overdue, critical, due — not decoration.
- Arabic and English both have to work, including right-to-left Arabic.
- Alive, calm, official: premium smoothness without noise; no invented statistics.

## Accessibility & Inclusion

The product must work in Arabic, laid out right to left, and in English. Arabic is the
default. Motion respects `prefers-reduced-motion`. No further accessibility standard was set.
