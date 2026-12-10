import type {
  ChecklistAreaCode,
  ChecklistShift,
  ChecklistTemplateCode,
} from '../../config/constants';

/** Identity of one expected daily check slot (spec 003 FR-017/FR-034). */
export interface ExpectedSlotIdentity {
  areaCode: ChecklistAreaCode;
  templateCode: ChecklistTemplateCode;
  shift: ChecklistShift;
}

/** The 5 expected checks per day (FR-017/FR-034), in board order. */
export const EXPECTED_DAILY_SLOTS: ExpectedSlotIdentity[] = [
  { areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'MORNING' },
  { areaCode: 'DATA_CENTER', templateCode: 'DC_MAINTENANCE', shift: 'MORNING' },
  { areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'MORNING' },
  { areaCode: 'DATA_CENTER', templateCode: 'DC_RECEIVING', shift: 'EVENING' },
  { areaCode: 'CCTV_ROOM', templateCode: 'CCTV_RECEIVING', shift: 'EVENING' },
];

export function slotKey(slot: ExpectedSlotIdentity): string {
  return `${slot.areaCode}|${slot.templateCode}|${slot.shift}`;
}

export function datedSlotKey(
  slot: ExpectedSlotIdentity & { serviceDate: string },
): string {
  return `${slot.serviceDate}|${slotKey(slot)}`;
}

export function isExpectedSlot(slot: ExpectedSlotIdentity): boolean {
  return EXPECTED_DAILY_SLOTS.some(
    (expected) => slotKey(expected) === slotKey(slot),
  );
}
