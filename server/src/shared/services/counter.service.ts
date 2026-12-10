import type { ClientSession } from 'mongoose';
import { Counter } from '../models/Counter.model';

// MR/WO: maintenance. CHK/DCF/HND: daily-checklist submissions, fault
// reports and handover records (spec 003 data-model).
export const COUNTER_PREFIXES = ['MR', 'WO', 'CHK', 'DCF', 'HND'] as const;
export type CounterPrefix = (typeof COUNTER_PREFIXES)[number];

/**
 * Prefixes of the module being removed in spec 002 Phase 4. They are no
 * longer seeded (COUNTER_PREFIXES above) and existing counter rows are
 * deleted by the conversion (Phase 7); the literals stay accepted here
 * only so the still-present module compiles until its deletion slice.
 */
type LegacyCounterPrefix = 'LF' | 'CLM';

/**
 * Atomically increments a human-readable number series.
 * MR -> MR-1001, WO -> WO-1001.
 */
export async function nextNumber(
  prefix: CounterPrefix | LegacyCounterPrefix,
  session?: ClientSession,
): Promise<string> {
  const counter = await Counter.findOneAndUpdate(
    { _id: prefix },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session },
  );

  if (!counter) {
    throw new Error(`Unable to increment the ${prefix} counter`);
  }

  return `${prefix}-${1000 + counter.seq}`;
}
