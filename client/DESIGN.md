---
name: CampusCare — MNU Maintenance Design System
description: Navy-and-gold institutional design system for CampusCare, Mansoura National University's maintenance operations platform, across its four role workspaces (student/employee, technician, maintenance manager, super admin).
colors:
  mnu-navy: "#04153E"
  mnu-gold: "#D4AF37"
  mnu-gold-ink: "#8A6D1F"
  mnu-gold-tint: "#FAF3DC"
  portal-paper: "#F5F7FA"
  surface-white: "#FFFFFF"
  hairline-border: "#CAD1E2"
  destructive-crimson: "#B0251C"
  emerald-positive: "#059669"
  rose-unread: "#F43F5E"
typography:
  fontFamily: 'Cairo, "IBM Plex Sans Arabic", Inter, ui-sans-serif, system-ui, sans-serif'
rounded:
  md: "10px"
  lg: "12px"
  "2xl": "16px"
  full: "9999px"
---

# Design System: CampusCare — MNU Maintenance

## Overview

**Creative North Star: "Alive, calm, official."**

CampusCare is Mansoura National University's maintenance operations platform. The design
synthesizes two proven references into CampusCare's own identity: a top-navbar + drawer shell
with an app-style mobile bottom bar, and an alive, coloured dashboard built around one big
focal moment per role. The target impression is premium and smooth — instant-feeling
navigation, fluid micro-motion, soft depth — without noise, rainbow colour, or invented
statistics. Every number on screen comes from real data.

Four role workspaces: `STUDENT_EMPLOYEE` (report and track), `TECHNICIAN` (field workbench),
`MAINTENANCE_MANAGER` (triage and dispatch), `SUPER_ADMIN` (whole-operation oversight).

## Identity

- **MNU navy** (`#04153E`) anchors ink, the navbar/hero zones, and primary actions.
- **One gold family** (`#D4AF37`, ink `#8A6D1F` on light surfaces, tint `#FAF3DC` for washes)
  signals focus, active navigation (gold underline/pill), and the raised centre mobile action.
  Gold is never a large body-text colour and never a KPI top strip.
- **Rose** is reserved for unread-count badges. **Emerald** means completed/healthy.
  **Crimson** means overdue, critical, rejected, or error — nothing else.
- Typography: Cairo first (Arabic + Latin), with IBM Plex Sans Arabic / Inter fallbacks.
  Arabic RTL is the default; English LTR is at parity via CSS logical properties.

## Shell & Navigation

- **Top navbar**: brand mark + tagline, role navigation links with gold-underlined active
  state, ghost notification bell with rose unread badge, language toggle, user menu.
- **Nav drawer**: full role menu slides in from the start edge; overflow destinations live
  here, never crowding the bar.
- **Mobile bottom bar** (< lg): 4–5 tabs per role, gold active state, rose unread badge, a
  raised centre primary action per role (report issue / queue / next job), safe-area insets
  respected, content never hidden behind it. It hides while typing in a form.
- **Navy hero zone** on dashboard surfaces is continuous with the navbar, so the page opens
  with one composed moment instead of a grey table.

## Dashboards

Each role dashboard opens with **one big focal hero built from real data**:

- Student/employee: report/track focal card with active-request state, plus a My-requests card.
- Technician: next or overdue job, with location first.
- Manager: critical + overdue queue, now.
- Admin: system health — overdue, preventive-due, governance ledgers.

Below the hero: a calm status + category colour system (chips, dots, chart colours),
wide rich rows/cards instead of dead tables (tables only where genuinely tabular), and a
journey/progress line for the request lifecycle (submitted → review → assigned → in progress
→ completed → confirmed) and the preventive cycle. Empty states are designed, never blank
sections. Photo moments, if any, use only real campus imagery already in the product.

## Motion & Loading

- Motion is transform/opacity only, short (150–360ms) and smooth; `prefers-reduced-motion`
  is respected. No heavy animation libraries.
- Loading states are shaped skeletons matching the surface layout, not bare text spinners.
- Font loading must survive an external-request failure (robust fallback stack); no layout
  shift that makes content feel late.
- Performance is a design requirement: navigation must feel instant; lag is a defect.

## Components

- **Buttons**: navy primary, white outlined secondary, gold only for the raised centre mobile
  action and focus rings. 44px touch targets on mobile; form controls 16px below lg (no iOS
  focus zoom).
- **Cards**: white surfaces, 1px hairline border, soft shadow, 12–16px radius. No coloured
  top strips on KPI cards, no nested card boxes inside ledgers.
- **Status/priority badges**: one restrained semantic system — navy (submitted/assigned),
  gold tint (pending/in progress), emerald (completed/approved/confirmed), crimson
  (overdue/critical/rejected), muted (closed/cancelled).
- **Inputs**: 44px, hairline stroke, gold focus ring, crimson error state with hint text.
  Credential inputs are LTR-locked.
- **Historical actor label**: kept maintenance audit rows whose actor held a former role
  render that historical label from the snapshot — audit history only, never a current role,
  filter, or navigation surface.

## Do's and Don'ts

### Do
- Judge every screen: alive and coloured like a modern product, or dead? Fix dead screens.
- Use logical properties (`start`/`end`, `ps-`/`pe-`) so RTL/LTR mirror cleanly.
- Keep colour purposeful: status, category, and the one focal moment.

### Don't
- No AI slop: no coloured KPI strips, generic gradient/diagram filler, or invented numbers.
- No rainbow dashboards, no gold body text, no crimson outside danger semantics.
- No bare-text loading states, no layout that hides content behind the mobile bar.
- No uppercase letter-spacing on Arabic strings (guard with `ltr:`).
