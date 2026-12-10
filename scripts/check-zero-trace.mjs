#!/usr/bin/env node
// Zero-trace gate (spec 002 FR-026/FR-027, SC-001).
//
// Scans file contents AND filenames across tracked + untracked-not-ignored
// files (`git ls-files --cached --others --exclude-standard`) for every
// identifier of the removed module. Exceptions are exact named files only
// (archived history + owner-run conversion tooling, enumerated in FR-026 as
// amended); vendored tooling dirs and binary files are out of scope.
// Marked allow-regions are honored ONLY in the enumerated files below
// (historical-actor label + absence-assertion tests); a marker anywhere else
// is ignored and its content is scanned like everything else. Obfuscating
// strings to dodge this gate is forbidden (FR-026 amendment).
//
// Usage: node scripts/check-zero-trace.mjs [rootDir]
// Exit 0 = 0 hits. Exit 1 = hits printed as path:line:pattern.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// zero-trace-patterns:start
// Pinned regexes (research R3 amendment). Case-insensitive unless noted.
export const PATTERNS = [
  /lost[-_ ]?found/i,
  /lost\s*&\s*found/i,
  /lost and found/i,
  /lostFound/i,
  /LOST_FOUND/i,
  /officer/i,
  /\bclaims\b/i,
  /Claims(?=[A-Z]|$)/,
  /(?<=[a-z])Claims\b/,
  /\bmatches\b/i,
  /Matches(?=[A-Z]|$)/,
  /Claim[A-Z]/,
  /Match(?=[A-Z])(?!Object)/,
  /matching\.config/i,
  /claim\.sm/i,
  /item-claim/i,
  /HANDOVER_COMPLETED/,
  /CLAIM_[A-Z_]+/,
  /MATCH_[A-Z_]+/,
  /ITEM_[A-Z_]+/,
  /APPROVED_FOR_HANDOVER/,
  /privateIdentificationDetails/,
  /itemMatch/,
  /claimRequest/,
  /(?<![A-Za-z])LF-/,
  /(?<![A-Za-z])CLM-/,
  /مفقود/,
  /المفقود/,
  /مفقودات/,
  /المفقودات/,
  /مكتب المفقودات/,
  /معثور/,
  /المعثورات/,
  /مطالب/,
  /المطالبات/,
  /تطابق/,
  /التطابقات/,
];
// zero-trace-patterns:end

// Exact-file exceptions (FR-026 + Analyze/Phase-6 amendments). No directory
// exemptions: a new file under specs/ is scanned until FR-026 is amended.
export const EXCEPTION_FILES = new Set([
  'MASTER_SPEC.md',
  'SPECKIT_PROMPTS.md',
  'arabic_i18n_plan.md',
  '.specify/memory/constitution.md',
  'specs/001-campuscare-platform/spec.md',
  'specs/001-campuscare-platform/plan.md',
  'specs/001-campuscare-platform/research.md',
  'specs/001-campuscare-platform/data-model.md',
  'specs/001-campuscare-platform/quickstart.md',
  'specs/001-campuscare-platform/tasks.md',
  'specs/001-campuscare-platform/contracts/api.md',
  'specs/001-campuscare-platform/checklists/requirements.md',
  'specs/002-maintenance-only/spec.md',
  'specs/002-maintenance-only/plan.md',
  'specs/002-maintenance-only/research.md',
  'specs/002-maintenance-only/data-model.md',
  'specs/002-maintenance-only/quickstart.md',
  'specs/002-maintenance-only/tasks.md',
  'specs/002-maintenance-only/contracts/api.md',
  'specs/002-maintenance-only/checklists/requirements.md',
  'specs/002-maintenance-only/checklists/conversion-safety.md',
  'specs/002-maintenance-only/checklists/test-inventory.md',
  'specs/003-daily-checklist/spec.md',
  'specs/003-daily-checklist/plan.md',
  'specs/003-daily-checklist/research.md',
  'specs/003-daily-checklist/data-model.md',
  'specs/003-daily-checklist/quickstart.md',
  'specs/003-daily-checklist/tasks.md',
  'specs/003-daily-checklist/contracts/api.md',
  'specs/003-daily-checklist/checklists/requirements.md',
  'specs/003-daily-checklist/checklists/checklist-operations.md',
  // Owner-run conversion tooling: must name what it removes (Phase 7).
  'server/src/migrations/convert-maintenance-only.ts',
  'server/tests/integration/convert-maintenance-only.test.ts',
  // Removed-role refusal test: its whole purpose is naming the removed role/routes.
  'server/tests/integration/removed-role-auth.test.ts',
  // Gate tests: fixtures must contain the planted terms they prove are caught.
  'scripts/check-zero-trace.test.mjs',
]);

// Files where a marked allow-region may exempt its exact lines: the FR-015
// historical-actor label constant, and absence-assertion tests that must
// name the removed module to prove it is gone. Regions are tight by review;
// everything outside a region in these files is scanned normally.
export const REGION_FILES = new Set([
  'client/src/lib/labels.ts',
  'server/tests/integration/day1.test.ts',
  'server/tests/integration/day2.test.ts',
  'server/tests/integration/day6.test.ts',
]);

const VENDORED_PREFIXES = [
  '.agents/',
  '.opencode/',
  '.specify/templates/',
  '.specify/scripts/',
  '.specify/integrations/',
  '.specify/workflows/',
];

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.gz',
  '.woff', '.woff2', '.ttf', '.otf', '.eot', '.mp3', '.mp4', '.mov', '.bin',
  '.exe', '.dll', '.so', '.dylib', '.class', '.jar', '.wasm',
]);

const REGION_START = 'zero-trace-allow:start';
const REGION_END = 'zero-trace-allow:end';
const PATTERN_REGION_START = 'zero-trace-patterns:start';
const PATTERN_REGION_END = 'zero-trace-patterns:end';

function isVendored(rel) {
  return VENDORED_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

function isBinary(rel, buffer) {
  if (BINARY_EXTENSIONS.has(path.extname(rel).toLowerCase())) return true;
  return buffer.subarray(0, 8192).includes(0);
}

function scanText(rel, text, hits) {
  const lines = text.split('\n');
  const regionHonored = REGION_FILES.has(rel);
  const isGateScript = rel === 'scripts/check-zero-trace.mjs';
  let inRegion = false;
  let inPatternRegion = false;
  lines.forEach((line, index) => {
    if (regionHonored && line.includes(REGION_START)) inRegion = true;
    if (isGateScript && line.includes(PATTERN_REGION_START)) inPatternRegion = true;
    const exempt = inRegion || inPatternRegion;
    if (!exempt) {
      for (const pattern of PATTERNS) {
        if (pattern.test(line)) {
          hits.push({ path: rel, line: index + 1, pattern: String(pattern) });
          break;
        }
      }
    }
    if (regionHonored && line.includes(REGION_END)) inRegion = false;
    if (isGateScript && line.includes(PATTERN_REGION_END)) inPatternRegion = false;
  });
}

export function scanFiles(root, files) {
  const hits = [];
  for (const rel of files) {
    const normalized = rel.split(path.sep).join('/');
    if (EXCEPTION_FILES.has(normalized) || isVendored(normalized)) continue;
    for (const pattern of PATTERNS) {
      if (pattern.test(normalized)) {
        hits.push({ path: normalized, line: 0, pattern: String(pattern), filename: true });
        break;
      }
    }
    const absolute = path.join(root, normalized);
    if (!existsSync(absolute)) continue;
    const buffer = readFileSync(absolute);
    if (isBinary(normalized, buffer)) continue;
    scanText(normalized, buffer.toString('utf8'), hits);
  }
  return hits;
}

export function listRepoFiles(root) {
  const output = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
    { cwd: root, encoding: 'utf8' },
  );
  return output.split('\0').filter(Boolean);
}

function main() {
  const root = path.resolve(process.argv[2] || process.cwd());
  const files = listRepoFiles(root);
  const hits = scanFiles(root, files);
  if (hits.length > 0) {
    console.error(`zero-trace gate: ${hits.length} hit(s) outside documented exceptions:`);
    for (const hit of hits) {
      console.error(
        hit.filename
          ? `${hit.path} (filename): ${hit.pattern}`
          : `${hit.path}:${hit.line}: ${hit.pattern}`,
      );
    }
    process.exit(1);
  }
  console.log(`zero-trace gate: 0 hits (${files.length} files scanned scope)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
