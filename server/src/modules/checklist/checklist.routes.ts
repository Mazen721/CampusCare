import { Router } from 'express';
import { CHECKLIST_ROLES } from '../../config/constants';
import { authenticate } from '../../shared/middleware/authenticate';
import { authorizeRoles } from '../../shared/middleware/authorizeRoles';
import { validate } from '../../shared/middleware/validate';
import {
  assessFault,
  clearFaultEscalation,
  createDevice,
  createFault,
  escalateFault,
  getFault,
  listFaults,
  createSubmission,
  getSubmission,
  getTemplate,
  getTodayBoard,
  listSubmissions,
  getDeviceHistory,
  getReference,
  listAreas,
  listDevices,
  listEngineers,
  relinkArea,
  updateDevice,
  acknowledgeOverdue,
  addAmendment,
  approveCorrection,
  createEmergencySubmission,
  excuseSlot,
  listCorrections,
  rejectCorrection,
  requestCorrection,
  unexcuseSlot,
  voidSubmission,
  acceptHandover,
  addHandoverAmendment,
  approveHandover,
  cloneHandover,
  createHandover,
  getHandover,
  listHandovers,
  rejectHandover,
  updateHandover,
  withdrawHandover,
  getDailyReport,
  getWeeklyReport,
} from './checklist.controller';
import {
  assessFaultSchema,
  checklistAreaCodeParamSchema,
  checklistFaultIdParamSchema,
  clearEscalationSchema,
  createManualFaultSchema,
  escalateFaultSchema,
  listFaultsQuerySchema,
  checklistSubmissionIdParamSchema,
  checklistTemplateCodeParamSchema,
  createSubmissionSchema,
  listSubmissionsQuerySchema,
  todayBoardQuerySchema,
  checklistDeviceIdParamSchema,
  createDeviceSchema,
  deviceHistoryQuerySchema,
  listDevicesQuerySchema,
  relinkAreaSchema,
  updateDeviceSchema,
  acknowledgeOverdueSchema,
  checklistCorrectionIdParamSchema,
  createAmendmentSchema,
  createCorrectionSchema,
  createEmergencySubmissionSchema,
  excuseSlotSchema,
  listCorrectionsQuerySchema,
  rejectCorrectionSchema,
  unexcuseSlotSchema,
  voidSubmissionSchema,
  checklistHandoverIdParamSchema,
  createHandoverAmendmentSchema,
  createHandoverSchema,
  emptyHandoverActionSchema,
  listHandoversQuerySchema,
  rejectHandoverSchema,
  updateHandoverSchema,
  withdrawHandoverSchema,
  dailyReportQuerySchema,
  weeklyReportQuerySchema,
} from './checklist.validation';

export const checklistRouter = Router();

// FR-001/FR-048: the whole module is closed to TECHNICIAN and
// STUDENT_EMPLOYEE; registry/area writes are manager/admin only. There is
// intentionally no DELETE route — devices are deactivated, never removed.
checklistRouter.use(authenticate, authorizeRoles(...CHECKLIST_ROLES));

const managerOrAdmin = authorizeRoles('MAINTENANCE_MANAGER', 'SUPER_ADMIN');

checklistRouter.get('/reference', getReference);

checklistRouter.get('/areas', listAreas);
checklistRouter.patch(
  '/areas/:code',
  managerOrAdmin,
  validate(checklistAreaCodeParamSchema, 'params'),
  validate(relinkAreaSchema),
  relinkArea,
);

checklistRouter.get(
  '/devices',
  validate(listDevicesQuerySchema, 'query'),
  listDevices,
);
checklistRouter.post(
  '/devices',
  managerOrAdmin,
  validate(createDeviceSchema),
  createDevice,
);
checklistRouter.get(
  '/devices/:id/history',
  validate(checklistDeviceIdParamSchema, 'params'),
  validate(deviceHistoryQuerySchema, 'query'),
  getDeviceHistory,
);
checklistRouter.patch(
  '/devices/:id',
  managerOrAdmin,
  validate(checklistDeviceIdParamSchema, 'params'),
  validate(updateDeviceSchema),
  updateDevice,
);

checklistRouter.get('/engineers', listEngineers);

// Phase 3 (T020–T024): templates, today board, locked submission, history.
// Routine submission is ENGINEER-only (FR-048): manager emergency submission
// is Phase 5, admin never submits. No PATCH/DELETE submission route exists
// — the lock is structural (FR-033).
checklistRouter.get(
  '/templates/:code',
  validate(checklistTemplateCodeParamSchema, 'params'),
  getTemplate,
);
checklistRouter.get('/today', validate(todayBoardQuerySchema, 'query'), getTodayBoard);
checklistRouter.post(
  '/submissions',
  authorizeRoles('ENGINEER'),
  validate(createSubmissionSchema),
  createSubmission,
);
checklistRouter.get(
  '/submissions',
  validate(listSubmissionsQuerySchema, 'query'),
  listSubmissions,
);
checklistRouter.get(
  '/submissions/:id',
  validate(checklistSubmissionIdParamSchema, 'params'),
  getSubmission,
);

// Phase 4 fault reports (T032/T033, FR-048): team faults for ENG/MGR/ADM,
// manual create for all three, assess/escalate/clear manager+admin only.
checklistRouter.post('/faults', validate(createManualFaultSchema), createFault);
checklistRouter.get('/faults', validate(listFaultsQuerySchema, 'query'), listFaults);
checklistRouter.get(
  '/faults/:id',
  validate(checklistFaultIdParamSchema, 'params'),
  getFault,
);
checklistRouter.patch(
  '/faults/:id/assess',
  managerOrAdmin,
  validate(checklistFaultIdParamSchema, 'params'),
  validate(assessFaultSchema),
  assessFault,
);
checklistRouter.patch(
  '/faults/:id/escalate',
  managerOrAdmin,
  validate(checklistFaultIdParamSchema, 'params'),
  validate(escalateFaultSchema),
  escalateFault,
);
checklistRouter.patch(
  '/faults/:id/clear-escalation',
  managerOrAdmin,
  validate(checklistFaultIdParamSchema, 'params'),
  validate(clearEscalationSchema),
  clearFaultEscalation,
);

// Phase 5 absence/error paths (T039–T044, FR-042–FR-046/FR-050/FR-052).
// Permission matrix exact (FR-048): emergency MGR only (ADM always 403),
// excuse/un-excuse/void/amendments/overdue-ack MGR+ADM, correction
// request ENG+MGR (own emergency, enforced in service), queue/decide
// MGR+ADM with decider != requester enforced in service.
checklistRouter.post(
  '/submissions/emergency',
  authorizeRoles('MAINTENANCE_MANAGER'),
  validate(createEmergencySubmissionSchema),
  createEmergencySubmission,
);
checklistRouter.post(
  '/slots/excuse',
  managerOrAdmin,
  validate(excuseSlotSchema),
  excuseSlot,
);
checklistRouter.post(
  '/slots/unexcuse',
  managerOrAdmin,
  validate(unexcuseSlotSchema),
  unexcuseSlot,
);
checklistRouter.post(
  '/overdue/acknowledge',
  managerOrAdmin,
  validate(acknowledgeOverdueSchema),
  acknowledgeOverdue,
);
checklistRouter.post(
  '/submissions/:id/corrections',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(checklistSubmissionIdParamSchema, 'params'),
  validate(createCorrectionSchema),
  requestCorrection,
);
checklistRouter.get(
  '/corrections',
  managerOrAdmin,
  validate(listCorrectionsQuerySchema, 'query'),
  listCorrections,
);
checklistRouter.patch(
  '/corrections/:id/approve',
  managerOrAdmin,
  validate(checklistCorrectionIdParamSchema, 'params'),
  approveCorrection,
);
checklistRouter.patch(
  '/corrections/:id/reject',
  managerOrAdmin,
  validate(checklistCorrectionIdParamSchema, 'params'),
  validate(rejectCorrectionSchema),
  rejectCorrection,
);
checklistRouter.post(
  '/submissions/:id/void',
  managerOrAdmin,
  validate(checklistSubmissionIdParamSchema, 'params'),
  validate(voidSubmissionSchema),
  voidSubmission,
);
checklistRouter.post(
  '/submissions/:id/amendments',
  managerOrAdmin,
  validate(checklistSubmissionIdParamSchema, 'params'),
  validate(createAmendmentSchema),
  addAmendment,
);

// Phase 6 handover minutes (T049, FR-048): read ENG/MGR/ADM, create
// ENG/MGR (admin never creates), approve/reject/amend MGR+ADM with
// separation of duties in the service; edit/withdraw/clone creator-only
// and accept receiver-only, also enforced in the service.
checklistRouter.get(
  '/handovers',
  validate(listHandoversQuerySchema, 'query'),
  listHandovers,
);
checklistRouter.post(
  '/handovers',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(createHandoverSchema),
  createHandover,
);
checklistRouter.get(
  '/handovers/:id',
  validate(checklistHandoverIdParamSchema, 'params'),
  getHandover,
);
checklistRouter.patch(
  '/handovers/:id',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(updateHandoverSchema),
  updateHandover,
);
checklistRouter.post(
  '/handovers/:id/withdraw',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(withdrawHandoverSchema),
  withdrawHandover,
);
checklistRouter.post(
  '/handovers/:id/accept',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(emptyHandoverActionSchema),
  acceptHandover,
);
checklistRouter.post(
  '/handovers/:id/clone',
  authorizeRoles('ENGINEER', 'MAINTENANCE_MANAGER'),
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(emptyHandoverActionSchema),
  cloneHandover,
);
checklistRouter.patch(
  '/handovers/:id/approve',
  managerOrAdmin,
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(emptyHandoverActionSchema),
  approveHandover,
);
checklistRouter.patch(
  '/handovers/:id/reject',
  managerOrAdmin,
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(rejectHandoverSchema),
  rejectHandover,
);
checklistRouter.post(
  '/handovers/:id/amendments',
  managerOrAdmin,
  validate(checklistHandoverIdParamSchema, 'params'),
  validate(createHandoverAmendmentSchema),
  addHandoverAmendment,
);

// Phase 7 reports (T054, FR-036/FR-037/FR-048): daily readable by
// ENG/MGR/ADM with no per-engineer section; weekly (incl. per-engineer
// counts) manager/admin only — engineers get 403.
checklistRouter.get(
  '/reports/daily',
  validate(dailyReportQuerySchema, 'query'),
  getDailyReport,
);
checklistRouter.get(
  '/reports/weekly',
  managerOrAdmin,
  validate(weeklyReportQuerySchema, 'query'),
  getWeeklyReport,
);
