import { CHECKLIST_TEMPLATE_LABELS } from '../../config/constants';
import {
  addServiceDays,
  cairoDateString,
  isPastLateCutoff,
} from '../../shared/utils/cairoTime';
import { ChecklistArea } from './area.model';
import { ChecklistExcusedSlot } from './excused-slot.model';
import { ChecklistOverdueAcknowledgement } from './overdue-ack.model';
import { EXPECTED_DAILY_SLOTS, datedSlotKey } from './slots';
import { ChecklistSubmission } from './submission.model';

/**
 * Overdue visibility without a scheduler (spec 003 FR-050): missed,
 * unexcused slots from prior Cairo days — inside the late-cutoff window
 * they can still be submitted, afterwards they are permanently missed —
 * until a manager acknowledges them. Derived on read; acknowledgement
 * is the only stored state.
 */
export interface OverdueSlot {
  areaCode: string;
  templateCode: string;
  templateLabel: string;
  templateLabelAr: string;
  shift: string;
  serviceDate: string;
  /** True once the late cutoff passed: permanently missed. */
  permanentlyMissed: boolean;
}

export interface OverdueSummary {
  count: number;
  slots: OverdueSlot[];
}

export async function computeOverdueSlots(
  now: Date = new Date(),
  limit = 100,
): Promise<OverdueSummary> {
  const today = cairoDateString(now);
  const yesterday = addServiceDays(today, -1);
  const areas = await ChecklistArea.find({}).select('code moduleStartDate');
  if (areas.length === 0) return { count: 0, slots: [] };
  const moduleStartByArea = new Map(
    areas.map((area) => [area.code, area.moduleStartDate]),
  );
  const earliest = [...moduleStartByArea.values()].sort()[0] as string;
  if (earliest > yesterday) return { count: 0, slots: [] };

  const [submissions, excused, acknowledged] = await Promise.all([
    ChecklistSubmission.find({
      serviceDate: { $gte: earliest, $lte: yesterday },
      isVoided: false,
    }).select('areaCode templateCode shift serviceDate'),
    ChecklistExcusedSlot.find({
      serviceDate: { $gte: earliest, $lte: yesterday },
      unexcused: { $exists: false },
    }).select('areaCode templateCode shift serviceDate'),
    ChecklistOverdueAcknowledgement.find({
      serviceDate: { $gte: earliest, $lte: yesterday },
    }).select('areaCode templateCode shift serviceDate'),
  ]);
  const doneKeys = new Set(submissions.map((row) => datedSlotKey(row)));
  const excusedKeys = new Set(excused.map((row) => datedSlotKey(row)));
  const ackedKeys = new Set(acknowledged.map((row) => datedSlotKey(row)));

  const slots: OverdueSlot[] = [];
  let count = 0;
  // Newest first so the strip leads with the most recent missed day.
  for (
    let serviceDate = yesterday;
    serviceDate >= earliest;
    serviceDate = addServiceDays(serviceDate, -1)
  ) {
    for (const slot of EXPECTED_DAILY_SLOTS) {
      const moduleStart = moduleStartByArea.get(slot.areaCode);
      if (!moduleStart || serviceDate < moduleStart) continue;
      const key = datedSlotKey({ ...slot, serviceDate });
      if (doneKeys.has(key) || excusedKeys.has(key) || ackedKeys.has(key)) {
        continue;
      }
      count += 1;
      if (slots.length < limit) {
        const labels = CHECKLIST_TEMPLATE_LABELS[slot.templateCode];
        slots.push({
          areaCode: slot.areaCode,
          templateCode: slot.templateCode,
          templateLabel: labels.en,
          templateLabelAr: labels.ar,
          shift: slot.shift,
          serviceDate,
          permanentlyMissed: isPastLateCutoff(serviceDate, now),
        });
      }
    }
  }
  return { count, slots };
}
