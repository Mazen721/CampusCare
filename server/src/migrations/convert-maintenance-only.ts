/**
 * Spec 002 owner-run conversion: export the removed module's stored data to a
 * verified, encrypted archive outside the repo, then delete/drop it inside
 * the FR-029 runbook window. Dry-run by default; --apply refuses without the
 * backup confirmation, signed image decision, custodian, retention date and
 * ARCHIVE_PASSPHRASE. --resume validates against the ORIGINAL manifest and
 * never re-exports. This file is exact-file-exempt from the zero-trace gate
 * (operator tooling that must name what it removes); obfuscation is forbidden.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { chmod, mkdir, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';

type Db = mongoose.mongo.Db;
type Doc = Record<string, unknown>;

export const OFFICER_ROLE = 'LOST_FOUND_OFFICER';
const LF_COLLECTIONS = ['lostfounditems', 'itemmatches', 'claimrequests'] as const;
const LF_ENTITY_TYPES = new Set(['LostFoundItem', 'ItemMatch', 'ClaimRequest']);
const MAINTENANCE_ENTITY_TYPES = new Set([
  'MaintenanceRequest',
  'WorkOrder',
  'PreventivePlan',
  'ServiceFeedback',
  'Location',
]);
const SET_NAMES = [
  'lostfounditems',
  'itemmatches',
  'claimrequests',
  'officer-users',
  'notifications',
  'activity-logs',
  'counters',
] as const;
type SetName = (typeof SET_NAMES)[number];

export class ConversionError extends Error {
  readonly code: string;
  readonly details?: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ConversionError';
    this.code = code;
    this.details = details;
  }
}

export interface ConversionOptions {
  apply?: boolean;
  resumeDir?: string;
  archiveDir?: string;
  backupLocation?: string;
  backupVerified?: boolean;
  imageDisposition?: 'delete' | 'retain';
  imageDecisionBy?: string;
  custodian?: string;
  retentionUntil?: string;
  confirmProduction?: boolean;
  acceptImageFailures?: string;
  passphrase?: string;
  nodeEnv?: string;
}

export interface ImageInventoryEntry {
  kind: 'cloudinary' | 'local';
  publicId: string;
  url?: string;
  filename?: string;
  referencedBy: 'exported' | 'orphan';
  sharedWithMaintenance: boolean;
}

export interface ImageResult extends ImageInventoryEntry {
  status: 'deleted' | 'already-absent' | 'retained' | 'shared-retained' | 'failed';
  detail?: string;
}

export interface ConversionDeps {
  uploadsDir?: string;
  repoRoot?: string;
  cloudinaryConfigured?: boolean;
  cloudinaryDestroy?: (publicId: string) => Promise<string>;
  cloudinaryListOrphans?: () => Promise<Array<{ publicId: string; url?: string }>>;
  sessionFactory?: () => Promise<mongoose.ClientSession>;
  now?: () => Date;
  log?: (line: string) => void;
}

export interface ManifestSet {
  file: string;
  count: number;
  fileSha256: string;
  recordChecksums: string[];
}

export interface ConversionManifest {
  version: 1;
  createdAt: string;
  dbName: string;
  backup: { location: string; verified: true };
  custodian: string;
  retentionUntil: string;
  imageDecision: { disposition: 'delete' | 'retain'; decisionBy: string };
  sets: Record<SetName, ManifestSet>;
  keptActivityLogIds: string[];
  imageInventory: ImageInventoryEntry[];
  imageInventoryNotes: string[];
}

interface ConversionState {
  status: 'in-progress' | 'complete' | 'incomplete';
  steps: { exportVerified: boolean; dbDisposition: boolean; images: boolean };
  imageResults: ImageResult[];
  imageFailuresAcceptedBy?: string;
  postCounts?: Record<string, number>;
  completedAt?: string;
}

export interface ConversionResult {
  mode: 'dry-run' | 'apply' | 'resume';
  status: string;
  archiveSubdir?: string;
  counts: Record<string, number>;
  abortReferences: Array<{ collection: string; field: string; count: number; sampleIds: string[] }>;
  imageInventory: ImageInventoryEntry[];
  imageInventoryNotes: string[];
  imageResults?: ImageResult[];
  postCounts?: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Canonical JSON + checksums (plan amendment: sorted keys, $oid/$date/$binary)
// ---------------------------------------------------------------------------

function isObjectId(value: unknown): value is mongoose.Types.ObjectId {
  return value instanceof mongoose.Types.ObjectId;
}

export function canonicalValue(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (isObjectId(value)) return { $oid: value.toHexString() };
  if (value instanceof Date) return { $date: value.toISOString() };
  if (Buffer.isBuffer(value)) return { $binary: value.toString('base64') };
  const bsonType = (value as { _bsontype?: string })?._bsontype;
  if (bsonType === 'Binary') {
    return { $binary: Buffer.from((value as { buffer: Uint8Array }).buffer).toString('base64') };
  }
  if (bsonType === 'Decimal128' || bsonType === 'Long') {
    return { $number: String(value) };
  }
  if (Array.isArray(value)) return value.map((entry) => canonicalValue(entry) ?? null);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Doc).sort()) {
      const canonical = canonicalValue((value as Doc)[key]);
      if (canonical !== undefined) out[key] = canonical;
    }
    return out;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalValue(value));
}

export function recordChecksum(doc: unknown): string {
  return createHash('sha256').update(canonicalJson(doc)).digest('hex');
}

function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

// ---------------------------------------------------------------------------
// Archive encryption: per-file AES-256-GCM, scrypt N=32768 r=8 p=1 (pinned)
// ---------------------------------------------------------------------------

const MAGIC = Buffer.from('CCAR1', 'ascii');
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 } as const;

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, 32, SCRYPT);
}

export function encryptArchiveBuffer(plaintext: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), ciphertext]);
}

export function decryptArchiveBuffer(payload: Buffer, passphrase: string): Buffer {
  if (payload.length < MAGIC.length + 16 + 12 + 16 || !payload.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new ConversionError('ARCHIVE_FORMAT', 'Archive file has an unknown format header.');
  }
  const salt = payload.subarray(5, 21);
  const iv = payload.subarray(21, 33);
  const tag = payload.subarray(33, 49);
  const ciphertext = payload.subarray(49);
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(passphrase, salt), iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new ConversionError(
      'ARCHIVE_DECRYPT_FAILED',
      'Archive decryption/verification failed (wrong passphrase or tampered file). Nothing was changed.',
    );
  }
}

async function writeEncrypted(filePath: string, plaintext: Buffer, passphrase: string): Promise<void> {
  await writeFile(filePath, encryptArchiveBuffer(plaintext, passphrase), { mode: 0o600 });
  await chmod(filePath, 0o600);
}

async function readEncrypted(filePath: string, passphrase: string): Promise<Buffer> {
  return decryptArchiveBuffer(await readFile(filePath), passphrase);
}

// ---------------------------------------------------------------------------
// Argument parsing + refusal matrix
// ---------------------------------------------------------------------------

export function parseArgs(argv: string[]): ConversionOptions {
  const options: ConversionOptions = {};
  const valueFlags: Record<string, keyof ConversionOptions> = {
    '--resume': 'resumeDir',
    '--archive-dir': 'archiveDir',
    '--backup-location': 'backupLocation',
    '--image-disposition': 'imageDisposition',
    '--image-decision-by': 'imageDecisionBy',
    '--custodian': 'custodian',
    '--retention-until': 'retentionUntil',
    '--accept-image-failures': 'acceptImageFailures',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === '--apply') options.apply = true;
    else if (arg === '--backup-verified') options.backupVerified = true;
    else if (arg === '--confirm-production') options.confirmProduction = true;
    else if (arg in valueFlags) {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new ConversionError('BAD_ARGS', `Flag ${arg} requires a value.`);
      }
      (options as Record<string, unknown>)[valueFlags[arg] as string] = value;
      i += 1;
    } else {
      throw new ConversionError('BAD_ARGS', `Unknown argument: ${arg}`);
    }
  }
  return options;
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export function validateApplyOptions(options: ConversionOptions, repoRoot: string): string[] {
  const refusals: string[] = [];
  if (!options.archiveDir) refusals.push('--archive-dir is required for --apply');
  else if (isInside(repoRoot, path.resolve(options.archiveDir))) {
    refusals.push('--archive-dir must be outside the repository working tree');
  }
  if (!options.backupLocation?.trim()) refusals.push('--backup-location is required (FR-029)');
  if (!options.backupVerified) refusals.push('--backup-verified is required (FR-029)');
  if (options.imageDisposition !== 'delete' && options.imageDisposition !== 'retain') {
    refusals.push('--image-disposition delete|retain is required (FR-030)');
  }
  if (!options.imageDecisionBy?.trim()) {
    refusals.push('--image-decision-by "<name> <date>" is required (FR-030 signed decision)');
  }
  if (!options.custodian?.trim()) refusals.push('--custodian is required (FR-028)');
  if (!options.retentionUntil || !/^\d{4}-\d{2}-\d{2}$/.test(options.retentionUntil)
    || Number.isNaN(Date.parse(options.retentionUntil))) {
    refusals.push('--retention-until YYYY-MM-DD is required (FR-028)');
  }
  if (!options.passphrase) refusals.push('ARCHIVE_PASSPHRASE environment variable is required');
  if ((options.nodeEnv ?? process.env.NODE_ENV) === 'production' && !options.confirmProduction) {
    refusals.push('--confirm-production is required when NODE_ENV=production');
  }
  return refusals;
}

// ---------------------------------------------------------------------------
// Collection of target sets, referential report and image inventory
// ---------------------------------------------------------------------------

interface Collected {
  sets: Record<SetName, Doc[]>;
  officerIds: mongoose.Types.ObjectId[];
  keptLogs: Doc[];
  abortReferences: ConversionResult['abortReferences'];
  imageInventory: ImageInventoryEntry[];
  imageInventoryNotes: string[];
}

function idKey(value: unknown): string {
  return isObjectId(value) ? value.toHexString() : String(value ?? '');
}

function collectAssets(value: unknown, found: Map<string, { publicId?: string; url?: string }>): void {
  if (Array.isArray(value)) {
    for (const entry of value) collectAssets(entry, found);
    return;
  }
  if (typeof value === 'string') {
    const local = value.match(/\/uploads\/([^/?#]+)/);
    if (local) found.set(`local:${local[1]}`, { publicId: `local:${local[1]}`, url: value });
    return;
  }
  if (value && typeof value === 'object' && !isObjectId(value) && !(value instanceof Date)) {
    const doc = value as Doc;
    if (typeof doc.publicId === 'string' && doc.publicId) {
      found.set(doc.publicId, {
        publicId: doc.publicId,
        url: typeof doc.url === 'string' ? doc.url : undefined,
      });
    } else if (typeof doc.url === 'string') {
      collectAssets(doc.url, found);
    }
    for (const entry of Object.values(doc)) collectAssets(entry, found);
  }
}

function toInventoryEntry(
  asset: { publicId?: string; url?: string },
  referencedBy: 'exported' | 'orphan',
  sharedKeys: Set<string>,
): ImageInventoryEntry | null {
  const publicId = asset.publicId ?? '';
  const localFromUrl = asset.url?.match(/\/uploads\/([^/?#]+)/)?.[1];
  if (publicId.startsWith('local:') || localFromUrl) {
    const filename = publicId.startsWith('local:') ? publicId.slice('local:'.length) : localFromUrl;
    if (!filename || filename.includes('/') || filename.includes('..')) return null;
    return {
      kind: 'local',
      publicId: `local:${filename}`,
      filename,
      url: asset.url,
      referencedBy,
      sharedWithMaintenance: sharedKeys.has(`local:${filename}`),
    };
  }
  if (!publicId) return null;
  return {
    kind: 'cloudinary',
    publicId,
    url: asset.url,
    referencedBy,
    sharedWithMaintenance: sharedKeys.has(publicId),
  };
}

async function findAbortReferences(
  db: Db,
  officerIds: mongoose.Types.ObjectId[],
): Promise<ConversionResult['abortReferences']> {
  if (officerIds.length === 0) return [];
  const checks: Array<[string, string, Doc]> = [
    ['maintenancerequests', 'requesterId', { requesterId: { $in: officerIds } }],
    ['maintenancerequests', 'reviewedBy', { reviewedBy: { $in: officerIds } }],
    ['workorders', 'assignedTechnicianId', { assignedTechnicianId: { $in: officerIds } }],
    ['workorders', 'technicianNotes.authorId', { 'technicianNotes.authorId': { $in: officerIds } }],
    ['preventiveplans', 'assignedTechnicianId', { assignedTechnicianId: { $in: officerIds } }],
    ['servicefeedbacks', 'technicianId', { technicianId: { $in: officerIds } }],
    ['servicefeedbacks', 'requesterId', { requesterId: { $in: officerIds } }],
  ];
  const report: ConversionResult['abortReferences'] = [];
  for (const [collection, field, filter] of checks) {
    const docs = await db.collection(collection).find(filter, { projection: { _id: 1 } }).limit(11).toArray();
    if (docs.length > 0) {
      const count = await db.collection(collection).countDocuments(filter);
      report.push({ collection, field, count, sampleIds: docs.slice(0, 10).map((d) => idKey(d._id)) });
    }
  }
  return report;
}

async function collect(db: Db, deps: ConversionDeps): Promise<Collected> {
  const officerDocs = await db.collection('users').find({ role: OFFICER_ROLE }).toArray() as Doc[];
  const officerIds = officerDocs.map((d) => d._id as mongoose.Types.ObjectId);
  const officerKeys = new Set(officerIds.map(idKey));

  const sets = {} as Record<SetName, Doc[]>;
  for (const name of LF_COLLECTIONS) {
    sets[name] = await db.collection(name).find({}).toArray() as Doc[];
  }
  sets['officer-users'] = officerDocs.map((doc) => {
    const copy = { ...doc };
    delete copy.passwordHash;
    return copy;
  });

  const allNotifications = await db.collection('notifications').find({}).toArray() as Doc[];
  sets.notifications = allNotifications.filter((doc) => {
    if (officerKeys.has(idKey(doc.userId))) return true;
    if (typeof doc.type === 'string' && /^(CLAIM|MATCH|ITEM)_/.test(doc.type)) return true;
    if (typeof doc.relatedEntityType === 'string' && LF_ENTITY_TYPES.has(doc.relatedEntityType)) return true;
    if (typeof doc.linkUrl === 'string' && doc.linkUrl.includes('/lost-found')) return true;
    return false;
  });

  const allLogs = await db.collection('activitylogs').find({}).toArray() as Doc[];
  sets['activity-logs'] = [];
  const keptLogs: Doc[] = [];
  for (const doc of allLogs) {
    const entityType = String(doc.entityType ?? '');
    const actorIsOfficer = officerKeys.has(idKey(doc.actorId));
    if (LF_ENTITY_TYPES.has(entityType)) sets['activity-logs'].push(doc);
    else if (entityType === 'User' && officerKeys.has(idKey(doc.entityId))) sets['activity-logs'].push(doc);
    else if (actorIsOfficer && (MAINTENANCE_ENTITY_TYPES.has(entityType) || entityType === 'User')) keptLogs.push(doc);
  }

  sets.counters = await db.collection('counters').find({ _id: { $in: ['LF', 'CLM'] as never[] } }).toArray() as Doc[];

  // Images: referenced by exported records, shared with maintenance, orphans.
  const exportedAssets = new Map<string, { publicId?: string; url?: string }>();
  for (const name of LF_COLLECTIONS) collectAssets(sets[name], exportedAssets);
  const sharedAssets = new Map<string, { publicId?: string; url?: string }>();
  for (const collection of ['maintenancerequests', 'workorders', 'preventiveplans', 'servicefeedbacks']) {
    collectAssets(await db.collection(collection).find({}).toArray(), sharedAssets);
  }
  const sharedKeys = new Set<string>();
  for (const asset of sharedAssets.values()) {
    const entry = toInventoryEntry(asset, 'exported', new Set());
    if (entry) sharedKeys.add(entry.publicId);
  }

  const inventory = new Map<string, ImageInventoryEntry>();
  for (const asset of exportedAssets.values()) {
    const entry = toInventoryEntry(asset, 'exported', sharedKeys);
    if (entry) inventory.set(entry.publicId, entry);
  }

  const notes: string[] = [];
  const uploadsDir = deps.uploadsDir ?? defaultUploadsDir();
  try {
    for (const filename of await readdir(uploadsDir)) {
      const publicId = `local:${filename}`;
      if (!inventory.has(publicId) && !sharedKeys.has(publicId)) {
        inventory.set(publicId, {
          kind: 'local', publicId, filename, referencedBy: 'orphan', sharedWithMaintenance: false,
        });
      }
    }
  } catch {
    notes.push(`Local uploads directory not readable (${uploadsDir}); orphan local inventory empty.`);
  }

  if (deps.cloudinaryListOrphans) {
    try {
      for (const asset of await deps.cloudinaryListOrphans()) {
        const entry = toInventoryEntry(asset, 'orphan', sharedKeys);
        if (entry && !inventory.has(entry.publicId) && !entry.sharedWithMaintenance) {
          inventory.set(entry.publicId, entry);
        }
      }
    } catch (error) {
      notes.push(`Cloudinary orphan inventory unavailable: ${(error as Error).message}`);
    }
  } else if (!deps.cloudinaryConfigured) {
    notes.push('Cloudinary credentials absent; orphan Cloudinary inventory unavailable.');
  }

  return {
    sets,
    officerIds,
    keptLogs,
    abortReferences: await findAbortReferences(db, officerIds),
    imageInventory: [...inventory.values()].sort((a, b) => a.publicId.localeCompare(b.publicId)),
    imageInventoryNotes: notes,
  };
}

function defaultUploadsDir(): string {
  return process.env.UPLOADS_DIR ?? path.resolve(__dirname, '../../uploads');
}

function defaultRepoRoot(): string {
  return path.resolve(__dirname, '../../..');
}

function countsOf(collected: Collected): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const name of SET_NAMES) counts[name] = collected.sets[name].length;
  counts['kept-activity-logs'] = collected.keptLogs.length;
  counts.images = collected.imageInventory.length;
  return counts;
}

// ---------------------------------------------------------------------------
// Disposition (FR-031) + drops
// ---------------------------------------------------------------------------

const SCRUB_PATTERNS: Array<[RegExp, string]> = [
  [/lost\s*&?\s*found/gi, 'removed module'],
  [/lost-found/gi, 'removed-module'],
  [/المفقودات|المفقود|مفقودات|مفقود|المعثورات|معثور/g, 'الوحدة المحذوفة'],
];

export function scrubText(value: string): string {
  let out = value;
  for (const [pattern, replacement] of SCRUB_PATTERNS) out = out.replace(pattern, replacement);
  return out;
}

function scrubValue(value: unknown): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (Array.isArray(value)) return value.map(scrubValue);
  if (value && typeof value === 'object' && !isObjectId(value) && !(value instanceof Date)) {
    const out: Doc = {};
    for (const [key, entry] of Object.entries(value as Doc)) out[key] = scrubValue(entry);
    return out;
  }
  return value;
}

interface ExportedData {
  manifest: ConversionManifest;
  sets: Record<SetName, Doc[]>;
}

async function runDisposition(
  db: Db,
  exported: ExportedData,
  deps: ConversionDeps,
): Promise<void> {
  const { manifest, sets } = exported;
  const officerById = new Map(sets['officer-users'].map((d) => [idKey(d._id), d]));
  const officerIds = sets['officer-users'].map((d) => d._id as mongoose.Types.ObjectId);

  const execute = async (session?: mongoose.ClientSession): Promise<void> => {
    const opts = session ? { session } : {};
    // FR-031c snapshot backfill on kept maintenance logs (sole audit exception).
    for (const logId of manifest.keptActivityLogIds) {
      const log = await db.collection('activitylogs').findOne(
        { _id: new mongoose.Types.ObjectId(logId) }, opts,
      ) as Doc | null;
      if (!log) continue;
      const officer = officerById.get(idKey(log.actorId));
      await db.collection('activitylogs').updateOne(
        { _id: log._id as mongoose.Types.ObjectId },
        {
          $set: {
            actorName: typeof officer?.name === 'string' ? officer.name : 'Former officer',
            ...(typeof officer?.nameAr === 'string' ? { actorNameAr: officer.nameAr } : {}),
            actorRole: OFFICER_ROLE,
            historical: true,
            description: scrubText(String(log.description ?? '')),
            ...(log.params !== undefined ? { params: scrubValue(log.params) } : {}),
            ...(log.metadata !== undefined ? { metadata: scrubValue(log.metadata) } : {}),
          },
        },
        opts,
      );
    }
    const deleteByIds = async (collection: string, docs: Doc[]): Promise<void> => {
      if (docs.length === 0) return;
      await db.collection(collection).deleteMany(
        { _id: { $in: docs.map((d) => d._id) } } as never, opts,
      );
    };
    await deleteByIds('notifications', sets.notifications);
    await deleteByIds('activitylogs', sets['activity-logs']);
    if (officerIds.length > 0) {
      await db.collection('users').deleteMany({ _id: { $in: officerIds } }, opts);
    }
    await db.collection('counters').deleteMany({ _id: { $in: ['LF', 'CLM'] as never[] } }, opts);
    await db.collection('aiinsightcaches').deleteMany({}, opts);
  };

  if (deps.sessionFactory) {
    const session = await deps.sessionFactory();
    try {
      await session.withTransaction(async () => execute(session));
    } catch (error) {
      const message = (error as Error).message ?? '';
      if (!/transaction|replica set|not supported/i.test(message)) throw error;
      await execute(undefined); // standalone deployment: sequenced idempotent steps
    } finally {
      await session.endSession();
    }
  } else {
    await execute(undefined);
  }

  for (const name of LF_COLLECTIONS) {
    try {
      await db.collection(name).drop();
    } catch (error) {
      if ((error as { code?: number }).code !== 26) throw error; // already dropped
    }
  }
}

async function postCounts(db: Db): Promise<Record<string, number>> {
  const collections = new Set((await db.listCollections().toArray()).map((c) => c.name));
  const count = async (name: string, filter: Doc = {}): Promise<number> =>
    collections.has(name) ? db.collection(name).countDocuments(filter as never) : 0;
  const officerIds = (await db.collection('users').find({ role: OFFICER_ROLE }, { projection: { _id: 1 } }).toArray())
    .map((d) => d._id);
  return {
    lostfounditems: await count('lostfounditems'),
    itemmatches: await count('itemmatches'),
    claimrequests: await count('claimrequests'),
    officerUsers: officerIds.length,
    notificationsToOfficers: officerIds.length
      ? await count('notifications', { userId: { $in: officerIds } }) : 0,
    lostFoundNotifications: await count('notifications', {
      $or: [
        { type: { $regex: '^(CLAIM|MATCH|ITEM)_' } },
        { relatedEntityType: { $in: [...LF_ENTITY_TYPES] } },
        { linkUrl: { $regex: '/lost-found' } },
      ],
    }),
    lostFoundActivityLogs: await count('activitylogs', { entityType: { $in: [...LF_ENTITY_TYPES] } }),
    lfClmCounters: await count('counters', { _id: { $in: ['LF', 'CLM'] } }),
    aiInsightCaches: await count('aiinsightcaches'),
  };
}

// ---------------------------------------------------------------------------
// Image disposition execution (FR-030)
// ---------------------------------------------------------------------------

async function defaultCloudinaryDestroy(publicId: string): Promise<string> {
  const { v2: cloudinary } = await import('cloudinary');
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  return String((result as { result?: string }).result ?? 'unknown');
}

async function defaultCloudinaryListOrphans(): Promise<Array<{ publicId: string; url?: string }>> {
  const { v2: cloudinary } = await import('cloudinary');
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  const assets: Array<{ publicId: string; url?: string }> = [];
  let nextCursor: string | undefined;
  do {
    const page = await cloudinary.api.resources({
      type: 'upload', prefix: 'campuscare/', max_results: 500, next_cursor: nextCursor,
    }) as { resources: Array<{ public_id: string; secure_url?: string }>; next_cursor?: string };
    for (const resource of page.resources) {
      assets.push({ publicId: resource.public_id, url: resource.secure_url });
    }
    nextCursor = page.next_cursor;
  } while (nextCursor);
  return assets;
}

function cloudinaryConfiguredFromEnv(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME
    && process.env.CLOUDINARY_API_KEY
    && process.env.CLOUDINARY_API_SECRET,
  );
}

async function executeImages(
  manifest: ConversionManifest,
  archiveSubdir: string,
  passphrase: string,
  deps: ConversionDeps,
  previous: ImageResult[],
): Promise<ImageResult[]> {
  const uploadsDir = deps.uploadsDir ?? defaultUploadsDir();
  const previousById = new Map(previous.map((r) => [r.publicId, r]));
  const results: ImageResult[] = [];

  for (const entry of manifest.imageInventory) {
    const prior = previousById.get(entry.publicId);
    if (prior && prior.status !== 'failed') {
      results.push(prior);
      continue;
    }
    if (entry.sharedWithMaintenance) {
      results.push({ ...entry, status: 'shared-retained', detail: 'Also referenced by a maintenance record; never deleted.' });
      continue;
    }
    try {
      if (entry.kind === 'local') {
        const filename = entry.filename as string;
        const source = path.join(uploadsDir, filename);
        if (manifest.imageDecision.disposition === 'delete') {
          try {
            await unlink(source);
            results.push({ ...entry, status: 'deleted' });
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
              results.push({ ...entry, status: 'already-absent' });
            } else throw error;
          }
          await stat(source).then(
            () => { throw new Error(`local file still present after delete: ${filename}`); },
            () => undefined,
          );
        } else {
          const retainedDir = path.join(archiveSubdir, 'retained-images');
          await mkdir(retainedDir, { recursive: true, mode: 0o700 });
          await chmod(retainedDir, 0o700);
          const encryptedPath = path.join(retainedDir, `${filename}.enc`);
          const alreadyRetained = await stat(encryptedPath).then(() => true, () => false);
          if (!alreadyRetained) {
            const bytes = await readFile(source).catch((error: NodeJS.ErrnoException) => {
              if (error.code === 'ENOENT') return null;
              throw error;
            });
            if (bytes === null) {
              results.push({ ...entry, status: 'already-absent' });
              continue;
            }
            await writeEncrypted(encryptedPath, bytes, passphrase);
            await unlink(source);
          }
          results.push({ ...entry, status: 'retained', detail: 'Moved into archive custody and encrypted.' });
        }
      } else if (manifest.imageDecision.disposition === 'retain') {
        results.push({ ...entry, status: 'retained', detail: 'Cloudinary asset kept, recorded as retained-with-archive.' });
      } else {
        const configured = deps.cloudinaryConfigured ?? cloudinaryConfiguredFromEnv();
        if (!configured && !deps.cloudinaryDestroy) {
          results.push({ ...entry, status: 'failed', detail: 'Cloudinary credentials absent; asset not deleted.' });
          continue;
        }
        const destroy = deps.cloudinaryDestroy ?? defaultCloudinaryDestroy;
        const outcome = await destroy(entry.publicId);
        if (outcome === 'ok') results.push({ ...entry, status: 'deleted' });
        else if (outcome === 'not found') results.push({ ...entry, status: 'already-absent' });
        else results.push({ ...entry, status: 'failed', detail: `Cloudinary destroy returned: ${outcome}` });
      }
    } catch (error) {
      results.push({ ...entry, status: 'failed', detail: (error as Error).message });
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// Archive write / verify / resume
// ---------------------------------------------------------------------------

function timestampSlug(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-');
}

async function writeState(subdir: string, state: ConversionState, passphrase: string): Promise<void> {
  await writeEncrypted(path.join(subdir, 'state.json.enc'), Buffer.from(JSON.stringify(state, null, 2)), passphrase);
}

async function readState(subdir: string, passphrase: string): Promise<ConversionState> {
  const raw = await readEncrypted(path.join(subdir, 'state.json.enc'), passphrase);
  return JSON.parse(raw.toString('utf8')) as ConversionState;
}

function verifySetContents(
  name: SetName,
  plaintext: Buffer,
  expected: ManifestSet,
): Doc[] {
  const text = plaintext.toString('utf8');
  if (text.includes('"passwordHash"')) {
    throw new ConversionError('ARCHIVE_VERIFY_FAILED', `passwordHash present in exported set ${name}.`);
  }
  const lines = text.split('\n').filter((line) => line.trim().length > 0);
  if (lines.length !== expected.count) {
    throw new ConversionError(
      'ARCHIVE_VERIFY_FAILED',
      `Set ${name}: manifest count ${expected.count} != file lines ${lines.length}.`,
    );
  }
  if (sha256(plaintext) !== expected.fileSha256) {
    throw new ConversionError('ARCHIVE_VERIFY_FAILED', `Set ${name}: file checksum mismatch.`);
  }
  const docs = lines.map((line, index) => {
    try {
      return JSON.parse(line) as Doc;
    } catch {
      throw new ConversionError('ARCHIVE_VERIFY_FAILED', `Set ${name} line ${index + 1} does not JSON-parse.`);
    }
  });
  docs.forEach((doc, index) => {
    if (recordChecksum(doc) !== expected.recordChecksums[index]) {
      throw new ConversionError(
        'ARCHIVE_VERIFY_FAILED',
        `Set ${name} record ${index + 1}: record-level checksum mismatch.`,
      );
    }
  });
  return docs;
}

function denormalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(denormalize);
  if (value && typeof value === 'object') {
    const doc = value as Doc;
    const keys = Object.keys(doc);
    if (keys.length === 1 && typeof doc.$oid === 'string') {
      return new mongoose.Types.ObjectId(doc.$oid);
    }
    if (keys.length === 1 && typeof doc.$date === 'string') return new Date(doc.$date);
    if (keys.length === 1 && typeof doc.$binary === 'string') {
      return Buffer.from(doc.$binary, 'base64');
    }
    const out: Doc = {};
    for (const [key, entry] of Object.entries(doc)) out[key] = denormalize(entry);
    return out;
  }
  return value;
}

async function loadArchive(subdir: string, passphrase: string): Promise<ExportedData> {
  const manifestRaw = await readEncrypted(path.join(subdir, 'manifest.json.enc'), passphrase);
  const manifest = JSON.parse(manifestRaw.toString('utf8')) as ConversionManifest;
  const sets = {} as Record<SetName, Doc[]>;
  for (const name of SET_NAMES) {
    const expected = manifest.sets[name];
    const plaintext = await readEncrypted(path.join(subdir, expected.file), passphrase);
    sets[name] = verifySetContents(name, plaintext, expected).map((doc) => denormalize(doc) as Doc);
  }
  return { manifest, sets };
}

async function createArchive(
  db: Db,
  collected: Collected,
  options: ConversionOptions,
  deps: ConversionDeps,
): Promise<{ subdir: string; exported: ExportedData }> {
  const passphrase = options.passphrase as string;
  const parent = path.resolve(options.archiveDir as string);
  await mkdir(parent, { recursive: true, mode: 0o700 });
  const now = (deps.now ?? (() => new Date()))();
  let subdir = '';
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = path.join(
      parent,
      `conversion-${timestampSlug(now)}-${randomBytes(3).toString('hex')}`,
    );
    try {
      await mkdir(candidate, { mode: 0o700 });
      subdir = candidate;
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (!subdir) throw new ConversionError('ARCHIVE_DIR', 'Could not create a fresh timestamped archive subdirectory.');
  await chmod(subdir, 0o700);

  const manifest: ConversionManifest = {
    version: 1,
    createdAt: now.toISOString(),
    dbName: db.databaseName,
    backup: { location: options.backupLocation as string, verified: true },
    custodian: options.custodian as string,
    retentionUntil: options.retentionUntil as string,
    imageDecision: {
      disposition: options.imageDisposition as 'delete' | 'retain',
      decisionBy: options.imageDecisionBy as string,
    },
    sets: {} as Record<SetName, ManifestSet>,
    keptActivityLogIds: collected.keptLogs.map((d) => idKey(d._id)),
    imageInventory: collected.imageInventory,
    imageInventoryNotes: collected.imageInventoryNotes,
  };

  const plaintextFiles: string[] = [];
  try {
    for (const name of SET_NAMES) {
      const docs = collected.sets[name];
      const ndjson = docs.map((doc) => canonicalJson(doc)).join('\n') + (docs.length ? '\n' : '');
      const plaintext = Buffer.from(ndjson, 'utf8');
      const plainPath = path.join(subdir, `${name}.ndjson`);
      await writeFile(plainPath, plaintext, { mode: 0o600 });
      await chmod(plainPath, 0o600);
      plaintextFiles.push(plainPath);
      manifest.sets[name] = {
        file: `${name}.ndjson.enc`,
        count: docs.length,
        fileSha256: sha256(plaintext),
        recordChecksums: docs.map(recordChecksum),
      };
      // Verify live -> manifest -> re-read file BEFORE any delete (FR-028c).
      const reread = await readFile(plainPath);
      const verified = verifySetContents(name, reread, manifest.sets[name]);
      verified.forEach((doc, index) => {
        if (recordChecksum(doc) !== recordChecksum(docs[index])) {
          throw new ConversionError('ARCHIVE_VERIFY_FAILED', `Set ${name} record ${index + 1} differs from live record.`);
        }
      });
    }
    const manifestPlain = path.join(subdir, 'manifest.json');
    await writeFile(manifestPlain, JSON.stringify(manifest, null, 2), { mode: 0o600 });
    await chmod(manifestPlain, 0o600);
    plaintextFiles.push(manifestPlain);

    for (const plainPath of plaintextFiles) {
      await writeEncrypted(`${plainPath}.enc`, await readFile(plainPath), passphrase);
    }
  } finally {
    for (const plainPath of plaintextFiles) await rm(plainPath, { force: true });
  }

  await writeFile(
    path.join(subdir, 'README.txt'),
    [
      'CampusCare maintenance-only conversion archive (format version 1).',
      `Created: ${manifest.createdAt}`,
      'Contents are AES-256-GCM encrypted per file (scrypt N=32768 r=8 p=1,',
      'salt+IV+tag in each file header after the CCAR1 magic). The manifest',
      '(manifest.json.enc) records counts, record-level checksums, custodian,',
      'retention date, backup location and the signed image decision.',
      'Losing the ARCHIVE_PASSPHRASE makes this archive unreadable.',
      'Decrypt/verify/resume: npm run convert:maintenance-only -w server -- --resume <this directory>',
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  await chmod(path.join(subdir, 'README.txt'), 0o600);

  // Decrypt-and-verify the encrypted archive before anything is deleted.
  const exported = await loadArchive(subdir, passphrase);
  await writeState(subdir, {
    status: 'in-progress',
    steps: { exportVerified: true, dbDisposition: false, images: false },
    imageResults: [],
  }, passphrase);
  return { subdir, exported };
}

async function finishConversion(
  db: Db,
  subdir: string,
  exported: ExportedData,
  options: ConversionOptions,
  deps: ConversionDeps,
  state: ConversionState,
): Promise<ConversionResult> {
  const passphrase = options.passphrase as string;
  const log = deps.log ?? ((line: string) => console.log(line));

  if (!state.steps.dbDisposition) {
    const officerIds = exported.sets['officer-users'].map((d) => d._id as mongoose.Types.ObjectId);
    const abort = await findAbortReferences(db, officerIds);
    if (abort.length > 0) {
      throw new ConversionError(
        'ABORT_MAINTENANCE_REFERENCES',
        'Maintenance records reference Officer users (FR-031d). Conversion aborted before any delete; owner decision required.',
        abort,
      );
    }
    await runDisposition(db, exported, deps);
    state.steps.dbDisposition = true;
    await writeState(subdir, state, passphrase);
    log('Database disposition complete (snapshots, deletes, drops).');
  }

  if (!state.steps.images) {
    state.imageResults = await executeImages(
      exported.manifest, subdir, passphrase, deps, state.imageResults,
    );
    const failures = state.imageResults.filter((r) => r.status === 'failed');
    if (failures.length === 0) {
      state.steps.images = true;
    } else if (options.acceptImageFailures?.trim()) {
      state.steps.images = true;
      state.imageFailuresAcceptedBy = options.acceptImageFailures.trim();
      log(`Image failures accepted in writing by: ${state.imageFailuresAcceptedBy}`);
    }
    await writeState(subdir, state, passphrase);
  }

  const counts = await postCounts(db);
  const failures = state.imageResults.filter((r) => r.status === 'failed');
  const complete = state.steps.dbDisposition && state.steps.images
    && Object.values(counts).every((value) => value === 0);
  state.status = complete ? 'complete' : 'incomplete';
  state.postCounts = counts;
  if (complete) state.completedAt = (deps.now ?? (() => new Date()))().toISOString();
  await writeState(subdir, state, passphrase);

  log(`Post-conversion counts: ${JSON.stringify(counts)}`);
  log(`Archive: ${subdir}`);
  if (!complete) {
    log(`Conversion INCOMPLETE. Image failures: ${JSON.stringify(failures)}`);
    log(`Resume with: --resume ${subdir}`);
  }
  return {
    mode: options.resumeDir ? 'resume' : 'apply',
    status: state.status,
    archiveSubdir: subdir,
    counts: Object.fromEntries(SET_NAMES.map((n) => [n, exported.manifest.sets[n].count])),
    abortReferences: [],
    imageInventory: exported.manifest.imageInventory,
    imageInventoryNotes: exported.manifest.imageInventoryNotes,
    imageResults: state.imageResults,
    postCounts: counts,
  };
}

export async function runConversion(
  db: Db,
  options: ConversionOptions,
  deps: ConversionDeps = {},
): Promise<ConversionResult> {
  const repoRoot = deps.repoRoot ?? defaultRepoRoot();
  const log = deps.log ?? ((line: string) => console.log(line));
  const effectiveDeps: ConversionDeps = {
    ...deps,
    cloudinaryConfigured: deps.cloudinaryConfigured ?? cloudinaryConfiguredFromEnv(),
    cloudinaryListOrphans: deps.cloudinaryListOrphans
      ?? ((deps.cloudinaryConfigured ?? cloudinaryConfiguredFromEnv())
        ? defaultCloudinaryListOrphans
        : undefined),
  };

  if (options.resumeDir) {
    if (!options.passphrase) {
      throw new ConversionError('REFUSED', 'ARCHIVE_PASSPHRASE environment variable is required for --resume.');
    }
    if ((options.nodeEnv ?? process.env.NODE_ENV) === 'production' && !options.confirmProduction) {
      throw new ConversionError('REFUSED', '--confirm-production is required when NODE_ENV=production.');
    }
    const subdir = path.resolve(options.resumeDir);
    if (isInside(repoRoot, subdir)) {
      throw new ConversionError('REFUSED', 'Archive directory must be outside the repository working tree.');
    }
    const exported = await loadArchive(subdir, options.passphrase);
    const state = await readState(subdir, options.passphrase);
    log(`Resuming against original manifest in ${subdir} (no re-export).`);
    return finishConversion(db, subdir, exported, options, effectiveDeps, state);
  }

  const collected = await collect(db, effectiveDeps);
  const counts = countsOf(collected);

  if (!options.apply) {
    log('DRY-RUN (nothing written, nothing deleted)');
    log(`Counts: ${JSON.stringify(counts)}`);
    log(`FR-031d maintenance-reference report: ${JSON.stringify(collected.abortReferences)}`);
    log(`Image inventory (${collected.imageInventory.length}): ${JSON.stringify(collected.imageInventory)}`);
    for (const note of collected.imageInventoryNotes) log(`Note: ${note}`);
    return {
      mode: 'dry-run',
      status: collected.abortReferences.length > 0 ? 'dry-run-abort-references-found' : 'dry-run',
      counts,
      abortReferences: collected.abortReferences,
      imageInventory: collected.imageInventory,
      imageInventoryNotes: collected.imageInventoryNotes,
    };
  }

  const refusals = validateApplyOptions(options, repoRoot);
  if (refusals.length > 0) {
    throw new ConversionError('REFUSED', `Conversion refused:\n- ${refusals.join('\n- ')}`, refusals);
  }
  if (collected.abortReferences.length > 0) {
    throw new ConversionError(
      'ABORT_MAINTENANCE_REFERENCES',
      'Maintenance records reference Officer users (FR-031d). Conversion aborted before export; owner decision required.',
      collected.abortReferences,
    );
  }

  const { subdir, exported } = await createArchive(db, collected, options, effectiveDeps);
  log(`Verified encrypted archive written: ${subdir}`);
  const state = await readState(subdir, options.passphrase as string);
  return finishConversion(db, subdir, exported, options, effectiveDeps, state);
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  options.passphrase = process.env.ARCHIVE_PASSPHRASE;
  options.nodeEnv = process.env.NODE_ENV;
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new ConversionError('REFUSED', 'MONGODB_URI environment variable is required.');
  await mongoose.connect(uri);
  try {
    const db = mongoose.connection.db;
    if (!db) throw new ConversionError('NO_DB', 'MongoDB connection has no database handle.');
    const result = await runConversion(db, options, {
      sessionFactory: () => mongoose.startSession(),
    });
    console.log(JSON.stringify(result, null, 2));
    if (result.status === 'incomplete') process.exitCode = 3;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    if (error instanceof ConversionError && error.details) {
      console.error(JSON.stringify(error.details, null, 2));
    }
    process.exitCode = 1;
  });
}
