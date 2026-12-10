import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ConversionError,
  decryptArchiveBuffer,
  parseArgs,
  runConversion,
  validateApplyOptions,
  type ConversionDeps,
  type ConversionOptions,
} from '../../src/migrations/convert-maintenance-only';

// Spec 002 T049/T050 (FR-028..FR-031, SC-008): conversion rehearsal against
// a disposable memory replica set seeded with old-shape data. Never remote.

const PASSPHRASE = 'throwaway-test-passphrase';
let replSet: MongoMemoryReplSet;
let db: mongoose.mongo.Db;
let workDir: string;
let uploadsDir: string;
let archiveParent: string;

const oid = () => new mongoose.Types.ObjectId();

async function seedOldShape(options: { abortReference?: boolean } = {}) {
  const officerId = oid();
  const studentId = oid();
  const managerId = oid();
  const itemId = oid();
  const claimId = oid();
  const requestId = oid();
  await db.collection('users').insertMany([
    {
      _id: officerId, name: 'Former Officer', nameAr: 'مسؤول سابق',
      email: 'officer@example.edu', passwordHash: 'secret-hash', role: 'LOST_FOUND_OFFICER',
      isActive: true, createdAt: new Date(), updatedAt: new Date(),
    },
    {
      _id: studentId, name: 'Student', email: 'student@example.edu', passwordHash: 'x',
      role: 'STUDENT_EMPLOYEE', isActive: true, createdAt: new Date(), updatedAt: new Date(),
    },
    {
      _id: managerId, name: 'Manager', email: 'manager@example.edu', passwordHash: 'x',
      role: 'MAINTENANCE_MANAGER', isActive: true, createdAt: new Date(), updatedAt: new Date(),
    },
  ]);
  await db.collection('lostfounditems').insertOne({
    _id: itemId, title: 'Wallet', privateIdentificationDetails: 'national-id-123',
    images: [
      { url: 'https://cdn.example/lf-item.jpg', publicId: 'campuscare/lf-item' },
      { url: 'http://localhost:5000/uploads/lf-local.jpg', publicId: 'local:lf-local.jpg' },
      { url: 'http://localhost:5000/uploads/shared.jpg', publicId: 'local:shared.jpg' },
      { url: 'http://localhost:5000/uploads/missing.jpg', publicId: 'local:missing.jpg' },
    ],
    createdAt: new Date(),
  });
  await db.collection('itemmatches').insertOne({ _id: oid(), itemId, createdAt: new Date() });
  await db.collection('claimrequests').insertOne({
    _id: claimId, itemId,
    supportingEvidence: [{ url: 'https://cdn.example/evidence.jpg', publicId: 'campuscare/evidence' }],
    createdAt: new Date(),
  });
  await db.collection('notifications').insertMany([
    { _id: oid(), userId: officerId, type: 'REQUEST_SUBMITTED', title: 't', message: 'm', isRead: false, createdAt: new Date() },
    { _id: oid(), userId: studentId, type: 'CLAIM_APPROVED', title: 't', message: 'm', relatedEntityType: 'ClaimRequest', relatedEntityId: claimId, linkUrl: '/lost-found/claims/1', isRead: false, createdAt: new Date() },
    { _id: oid(), userId: studentId, type: 'REQUEST_APPROVED', title: 't', message: 'm', relatedEntityType: 'MaintenanceRequest', relatedEntityId: requestId, isRead: false, createdAt: new Date() },
  ]);
  await db.collection('activitylogs').insertMany([
    { _id: oid(), actorId: officerId, action: 'ITEM_CREATED', entityType: 'LostFoundItem', entityId: itemId, description: 'created lost & found item', createdAt: new Date() },
    { _id: oid(), actorId: managerId, action: 'USER_UPDATED', entityType: 'User', entityId: officerId, description: 'updated officer', createdAt: new Date() },
    {
      _id: oid(), actorId: officerId, action: 'REQUEST_REVIEWED', entityType: 'MaintenanceRequest',
      entityId: requestId, description: 'Reviewed request near المفقودات office',
      params: { note: 'lost & found desk' }, createdAt: new Date(),
    },
    { _id: oid(), actorId: managerId, action: 'REQUEST_APPROVED', entityType: 'MaintenanceRequest', entityId: requestId, description: 'approved', createdAt: new Date() },
  ]);
  await db.collection('counters').insertMany([
    { _id: 'LF' as never, seq: 7 }, { _id: 'CLM' as never, seq: 3 }, { _id: 'MR' as never, seq: 42 },
  ]);
  await db.collection('aiinsightcaches').insertOne({ _id: oid(), lang: 'ar', prose: 'old prose', createdAt: new Date() });
  await db.collection('maintenancerequests').insertOne({
    _id: requestId, requestNumber: 'MR-1',
    requesterId: options.abortReference ? officerId : studentId,
    title: 'Fix AC', description: 'd', category: 'HVAC', priority: 'HIGH',
    locationId: oid(), attachments: [{ url: 'http://localhost:5000/uploads/shared.jpg', publicId: 'local:shared.jpg' }],
    status: 'SUBMITTED', reopenCount: 0, createdAt: new Date(), updatedAt: new Date(),
  });
  await writeFile(path.join(uploadsDir, 'lf-local.jpg'), 'lf-image');
  await writeFile(path.join(uploadsDir, 'shared.jpg'), 'shared-image');
  await writeFile(path.join(uploadsDir, 'orphan.jpg'), 'orphan-image');
  return { officerId, studentId, managerId, itemId, claimId, requestId };
}

function applyOptions(overrides: Partial<ConversionOptions> = {}): ConversionOptions {
  return {
    apply: true,
    archiveDir: archiveParent,
    backupLocation: 'backup-2026-12-10',
    backupVerified: true,
    imageDisposition: 'delete',
    imageDecisionBy: 'Mazen 2026-12-10',
    custodian: 'Mazen',
    retentionUntil: '2027-12-10',
    passphrase: PASSPHRASE,
    nodeEnv: 'test',
    ...overrides,
  };
}

function deps(overrides: Partial<ConversionDeps> = {}): ConversionDeps {
  return {
    uploadsDir,
    repoRoot: path.resolve(__dirname, '../../..'),
    cloudinaryConfigured: true,
    cloudinaryDestroy: async () => 'ok',
    cloudinaryListOrphans: async () => [{ publicId: 'campuscare/orphan-cloud', url: 'https://cdn.example/orphan.jpg' }],
    sessionFactory: () => mongoose.startSession(),
    log: () => undefined,
    ...overrides,
  };
}

beforeAll(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(replSet.getUri('campuscare-convert-test'));
  db = mongoose.connection.db as mongoose.mongo.Db;
}, 240_000);

beforeEach(async () => {
  await db.dropDatabase();
  workDir = await mkdtemp(path.join(os.tmpdir(), 'campuscare-convert-'));
  uploadsDir = path.join(workDir, 'uploads');
  archiveParent = path.join(workDir, 'archive');
  await mkdir(uploadsDir, { recursive: true });
  await mkdir(archiveParent, { recursive: true });
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) await replSet.stop();
});

describe('conversion refusals (T043)', () => {
  it('parseArgs rejects unknown flags and missing values', () => {
    expect(() => parseArgs(['--nope'])).toThrow(/Unknown argument/);
    expect(() => parseArgs(['--archive-dir'])).toThrow(/requires a value/);
    expect(parseArgs(['--apply', '--backup-verified']).apply).toBe(true);
  });

  it('validateApplyOptions lists every missing requirement', () => {
    const refusals = validateApplyOptions({ apply: true, nodeEnv: 'production' }, '/repo');
    expect(refusals.join(' ')).toMatch(/archive-dir/);
    expect(refusals.join(' ')).toMatch(/backup-location/);
    expect(refusals.join(' ')).toMatch(/backup-verified/);
    expect(refusals.join(' ')).toMatch(/image-disposition/);
    expect(refusals.join(' ')).toMatch(/image-decision-by/);
    expect(refusals.join(' ')).toMatch(/custodian/);
    expect(refusals.join(' ')).toMatch(/retention-until/);
    expect(refusals.join(' ')).toMatch(/ARCHIVE_PASSPHRASE/);
    expect(refusals.join(' ')).toMatch(/confirm-production/);
    const inside = validateApplyOptions(
      applyOptions({ archiveDir: '/repo/archive' }), '/repo',
    );
    expect(inside.join(' ')).toMatch(/outside the repository/);
  });

  it('apply refuses without flags and deletes nothing', async () => {
    await seedOldShape();
    await expect(runConversion(db, { apply: true, nodeEnv: 'test' }, deps()))
      .rejects.toThrow(/Conversion refused/);
    expect(await db.collection('lostfounditems').countDocuments()).toBe(1);
    expect(await readdir(archiveParent)).toEqual([]);
  });
});

describe('dry-run (T043)', () => {
  it('reports counts, referential report and image inventory, writes nothing', async () => {
    await seedOldShape({ abortReference: true });
    const result = await runConversion(db, {}, deps());
    expect(result.mode).toBe('dry-run');
    expect(result.counts.lostfounditems).toBe(1);
    expect(result.counts['officer-users']).toBe(1);
    expect(result.counts.notifications).toBe(2);
    expect(result.counts['activity-logs']).toBe(2);
    expect(result.counts['kept-activity-logs']).toBe(1);
    expect(result.abortReferences).toEqual([
      expect.objectContaining({ collection: 'maintenancerequests', field: 'requesterId', count: 1 }),
    ]);
    const publicIds = result.imageInventory.map((i) => i.publicId);
    expect(publicIds).toContain('campuscare/lf-item');
    expect(publicIds).toContain('local:orphan.jpg');
    expect(publicIds).toContain('campuscare/orphan-cloud');
    expect(result.imageInventory.find((i) => i.publicId === 'local:shared.jpg')?.sharedWithMaintenance).toBe(true);
    expect(await readdir(archiveParent)).toEqual([]);
    expect(await db.collection('users').countDocuments()).toBe(3);
  });
});

describe('apply end-to-end, delete disposition (T044-T047, T050)', () => {
  it('exports verified encrypted archive, disposes, drops, deletes images', async () => {
    const ids = await seedOldShape();
    const destroyed: string[] = [];
    const result = await runConversion(db, applyOptions(), deps({
      cloudinaryDestroy: async (publicId) => { destroyed.push(publicId); return 'ok'; },
    }));
    expect(result.status).toBe('complete');
    expect(Object.values(result.postCounts ?? {}).every((v) => v === 0)).toBe(true);

    const subdir = result.archiveSubdir as string;
    const files = await readdir(subdir);
    expect(files).toContain('manifest.json.enc');
    expect(files).toContain('README.txt');
    expect(files.filter((f) => f.endsWith('.ndjson'))).toEqual([]);
    expect(files.filter((f) => f === 'manifest.json')).toEqual([]);
    expect((await stat(subdir)).mode & 0o777).toBe(0o700);
    expect((await stat(path.join(subdir, 'manifest.json.enc'))).mode & 0o777).toBe(0o600);

    const manifest = JSON.parse(
      decryptArchiveBuffer(await readFile(path.join(subdir, 'manifest.json.enc')), PASSPHRASE).toString('utf8'),
    );
    expect(manifest.custodian).toBe('Mazen');
    expect(manifest.retentionUntil).toBe('2027-12-10');
    expect(manifest.backup).toEqual({ location: 'backup-2026-12-10', verified: true });
    expect(manifest.sets.lostfounditems.count).toBe(1);
    expect(manifest.sets.lostfounditems.recordChecksums).toHaveLength(1);

    const itemsText = decryptArchiveBuffer(
      await readFile(path.join(subdir, 'lostfounditems.ndjson.enc')), PASSPHRASE,
    ).toString('utf8');
    expect(itemsText).toContain('privateIdentificationDetails');
    expect(itemsText).toContain('national-id-123');
    const officersText = decryptArchiveBuffer(
      await readFile(path.join(subdir, 'officer-users.ndjson.enc')), PASSPHRASE,
    ).toString('utf8');
    expect(officersText).not.toContain('passwordHash');
    expect(officersText).not.toContain('secret-hash');

    // Kept maintenance audit entry renders from snapshot, wording scrubbed.
    const kept = await db.collection('activitylogs').findOne({ actorId: ids.officerId });
    expect(kept?.actorName).toBe('Former Officer');
    expect(kept?.actorNameAr).toBe('مسؤول سابق');
    expect(kept?.actorRole).toBe('LOST_FOUND_OFFICER');
    expect(kept?.historical).toBe(true);
    expect(String(kept?.description)).not.toContain('المفقودات');
    expect(JSON.stringify(kept?.params)).not.toMatch(/lost & found/i);
    // Maintenance notification to student untouched; MR counter kept.
    expect(await db.collection('notifications').countDocuments()).toBe(1);
    expect(await db.collection('counters').countDocuments()).toBe(1);
    expect(await db.collection('users').countDocuments()).toBe(2);

    // Images: local deleted, orphan deleted, shared retained, missing recorded.
    expect(destroyed.sort()).toEqual(['campuscare/evidence', 'campuscare/lf-item', 'campuscare/orphan-cloud']);
    const remainingUploads = await readdir(uploadsDir);
    expect(remainingUploads).toEqual(['shared.jpg']);
    const byId = new Map((result.imageResults ?? []).map((r) => [r.publicId, r.status]));
    expect(byId.get('local:lf-local.jpg')).toBe('deleted');
    expect(byId.get('local:orphan.jpg')).toBe('deleted');
    expect(byId.get('local:shared.jpg')).toBe('shared-retained');
    expect(byId.get('local:missing.jpg')).toBe('already-absent');
  });

  it('idempotent re-run on converted DB creates a fresh empty archive, first untouched', async () => {
    await seedOldShape();
    const first = await runConversion(db, applyOptions(), deps());
    const firstManifest = await readFile(path.join(first.archiveSubdir as string, 'manifest.json.enc'));
    const firstHash = createHash('sha256').update(firstManifest).digest('hex');
    const second = await runConversion(db, applyOptions(), deps({
      cloudinaryListOrphans: async () => [],
    }));
    expect(second.status).toBe('complete');
    expect(second.archiveSubdir).not.toBe(first.archiveSubdir);
    expect(second.counts.lostfounditems).toBe(0);
    const afterHash = createHash('sha256')
      .update(await readFile(path.join(first.archiveSubdir as string, 'manifest.json.enc')))
      .digest('hex');
    expect(afterHash).toBe(firstHash);
    expect((await readdir(archiveParent)).length).toBe(2);
  });
});

describe('abort + retain + failure/resume (T046-T048)', () => {
  it('aborts before export when maintenance records reference an Officer', async () => {
    await seedOldShape({ abortReference: true });
    await expect(runConversion(db, applyOptions(), deps()))
      .rejects.toMatchObject({ code: 'ABORT_MAINTENANCE_REFERENCES' });
    expect(await readdir(archiveParent)).toEqual([]);
    expect(await db.collection('lostfounditems').countDocuments()).toBe(1);
    expect(await db.collection('users').countDocuments()).toBe(3);
  });

  it('retain disposition moves local files into encrypted archive custody', async () => {
    await seedOldShape();
    const result = await runConversion(
      db, applyOptions({ imageDisposition: 'retain' }), deps(),
    );
    expect(result.status).toBe('complete');
    expect(await readdir(uploadsDir)).toEqual(['shared.jpg']);
    const retained = await readdir(path.join(result.archiveSubdir as string, 'retained-images'));
    expect(retained.sort()).toEqual(['lf-local.jpg.enc', 'orphan.jpg.enc']);
    const bytes = decryptArchiveBuffer(
      await readFile(path.join(result.archiveSubdir as string, 'retained-images', 'lf-local.jpg.enc')),
      PASSPHRASE,
    );
    expect(bytes.toString()).toBe('lf-image');
    const byId = new Map((result.imageResults ?? []).map((r) => [r.publicId, r.status]));
    expect(byId.get('campuscare/lf-item')).toBe('retained');
  });

  it('image failure marks incomplete; resume completes without re-export', async () => {
    await seedOldShape();
    let failDestroy = true;
    const flaky = deps({
      cloudinaryDestroy: async () => (failDestroy ? 'error' : 'ok'),
    });
    const first = await runConversion(db, applyOptions(), flaky);
    expect(first.status).toBe('incomplete');
    expect(first.postCounts?.lostfounditems).toBe(0);
    const manifestBefore = await readFile(path.join(first.archiveSubdir as string, 'manifest.json.enc'));

    failDestroy = false;
    const resumed = await runConversion(db, {
      resumeDir: first.archiveSubdir, passphrase: PASSPHRASE, nodeEnv: 'test',
    }, flaky);
    expect(resumed.status).toBe('complete');
    expect(resumed.mode).toBe('resume');
    const manifestAfter = await readFile(path.join(first.archiveSubdir as string, 'manifest.json.enc'));
    expect(manifestAfter.equals(manifestBefore)).toBe(true);
  });

  it('resume detects tampered archive and wrong passphrase', async () => {
    await seedOldShape();
    const result = await runConversion(db, applyOptions(), deps());
    await expect(runConversion(db, {
      resumeDir: result.archiveSubdir, passphrase: 'wrong-passphrase', nodeEnv: 'test',
    }, deps())).rejects.toThrow(/decryption\/verification failed/);

    const itemsPath = path.join(result.archiveSubdir as string, 'lostfounditems.ndjson.enc');
    const bytes = await readFile(itemsPath);
    bytes[bytes.length - 1] = (bytes[bytes.length - 1] as number) ^ 0xff;
    await writeFile(itemsPath, bytes);
    await expect(runConversion(db, {
      resumeDir: result.archiveSubdir, passphrase: PASSPHRASE, nodeEnv: 'test',
    }, deps())).rejects.toBeInstanceOf(ConversionError);
  });

  it('absent Cloudinary credentials with cloud assets = incomplete, resumable', async () => {
    await seedOldShape();
    const result = await runConversion(db, applyOptions(), deps({
      cloudinaryConfigured: false,
      cloudinaryDestroy: undefined,
      cloudinaryListOrphans: undefined,
    }));
    expect(result.status).toBe('incomplete');
    const failed = (result.imageResults ?? []).filter((r) => r.status === 'failed');
    expect(failed.map((r) => r.publicId).sort()).toEqual(['campuscare/evidence', 'campuscare/lf-item']);
    const resumed = await runConversion(db, {
      resumeDir: result.archiveSubdir, passphrase: PASSPHRASE, nodeEnv: 'test',
      acceptImageFailures: 'Mazen 2026-12-10',
    }, deps({ cloudinaryConfigured: false, cloudinaryDestroy: undefined, cloudinaryListOrphans: undefined }));
    expect(resumed.status).toBe('complete');
  });
});
