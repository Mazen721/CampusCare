// Gate tests (spec 002 T039, FR-026/FR-027, SC-001). Run: node --test scripts/
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanFiles } from './check-zero-trace.mjs';

const fixtureRoots = [];
after(() => {
  for (const root of fixtureRoots) rmSync(root, { recursive: true, force: true });
});

function fixture(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'zero-trace-'));
  fixtureRoots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const absolute = path.join(root, rel);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return { root, files: Object.keys(files) };
}

test('reintroduced term in content fails', () => {
  const { root, files } = fixture({ 'client/src/page.ts': "export const x = 'lost-found';\n" });
  const hits = scanFiles(root, files);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].path, 'client/src/page.ts');
});

test('reintroduced term in filename fails', () => {
  const { root, files } = fixture({ 'client/src/OfficerCharts.tsx': 'export const x = 1;\n' });
  const hits = scanFiles(root, files);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].filename, true);
});

test('Arabic removed-module term fails', () => {
  const { root, files } = fixture({ 'client/src/copy.ts': "export const x = 'مكتب المفقودات';\n" });
  assert.equal(scanFiles(root, files).length, 1);
});

test('spec 003 vocabulary passes (FR-027)', () => {
  const { root, files } = fixture({
    'client/src/checklist.ts':
      "export const title = 'محضر استلام وتسلم';\n// checklist item, handover minutes, generic item/found words\n",
  });
  assert.equal(scanFiles(root, files).length, 0);
});

test('binary and vendored files are skipped', () => {
  const { root, files } = fixture({
    'client/public/badge.png': 'lost-found officer المفقودات',
    'client/src/blob.dat': Buffer.from([0x6c, 0x00, 0x6f, 0x73, 0x74]),
    '.agents/skills/x/SKILL.md': 'lost-found officer\n',
    '.specify/templates/spec-template.md': 'lost-found officer\n',
  });
  assert.equal(scanFiles(root, files).length, 0);
});

test('exact exception file passes, non-exception sibling fails', () => {
  const { root, files } = fixture({
    'specs/002-maintenance-only/spec.md': 'Lost & Found removal\n',
    'specs/002-maintenance-only/sibling.md': 'Lost & Found removal\n',
  });
  const hits = scanFiles(root, files);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].path, 'specs/002-maintenance-only/sibling.md');
});

test('allow-region honored only in enumerated files, sibling line fails', () => {
  const { root, files } = fixture({
    'client/src/lib/labels.ts':
      "// zero-trace-allow:start\nconst a = 'مسؤول المفقودات (سابقًا)';\n// zero-trace-allow:end\nconst b = 'officer';\n",
    'client/src/other.ts':
      "// zero-trace-allow:start\nconst a = 'officer';\n// zero-trace-allow:end\n",
  });
  const hits = scanFiles(root, files);
  assert.deepEqual(
    hits.map((h) => `${h.path}:${h.line}`),
    ['client/src/lib/labels.ts:4', 'client/src/other.ts:2'],
  );
});

test('gate script pattern region exempt, outside it scanned', () => {
  const { root, files } = fixture({
    'scripts/check-zero-trace.mjs':
      "// zero-trace-patterns:start\nconst p = /officer/;\n// zero-trace-patterns:end\nconst x = 'lost-found';\n",
  });
  const hits = scanFiles(root, files);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 4);
});

test('number prefixes need a non-letter boundary; vitest matcher passes', () => {
  const { root, files } = fixture({
    'client/src/a.ts': "export const a = 'self-service';\nexpect(x).toMatchObject({});\n",
    'client/src/b.ts': "export const b = 'LF-123';\n",
    'client/src/c.ts': 'export const c = MatchSuggestion;\n',
  });
  const hits = scanFiles(root, files);
  assert.deepEqual(hits.map((h) => h.path), ['client/src/b.ts', 'client/src/c.ts']);
});
