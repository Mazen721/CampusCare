import type { Request, Response } from 'express';
import type { ChecklistAreaCode } from '../../config/constants';
import { ApiError } from '../../shared/utils/ApiError';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import {
  createDevice as createDeviceService,
  getChecklistReference,
  getDeviceHistory as getDeviceHistoryService,
  listAreas as listAreasService,
  listDevices as listDevicesService,
  listEngineers as listEngineersService,
  relinkArea as relinkAreaService,
  updateDevice as updateDeviceService,
  type ChecklistActor,
} from './checklist.service';
import {
  getSubmission as getSubmissionService,
  getTemplate as getTemplateService,
  getTodayBoard as getTodayBoardService,
  listSubmissions as listSubmissionsService,
  submitCheck as submitCheckService,
} from './submission.service';
import type { ChecklistTemplateCode } from '../../config/constants';
import {
  assessFault as assessFaultService,
  clearFaultEscalation as clearFaultEscalationService,
  createManualFault as createManualFaultService,
  escalateFault as escalateFaultService,
  getFault as getFaultService,
  listFaults as listFaultsService,
} from './fault.service';
import {
  getDailyReport as getDailyReportService,
  getWeeklyReport as getWeeklyReportService,
} from './reports.service';
import type {
  AssessFaultInput,
  CreateDeviceInput,
  CreateManualFaultInput,
  ListFaultsQuery,
  CreateSubmissionInput,
  ListSubmissionsQuery,
  TodayBoardQuery,
  DeviceHistoryQuery,
  ListDevicesQuery,
  DailyReportQueryInput,
  WeeklyReportQueryInput,
  RelinkAreaInput,
  UpdateDeviceInput,
} from './checklist.validation';

function requireActor(req: Request): ChecklistActor {
  if (!req.user) {
    throw ApiError.unauthorized();
  }
  return {
    id: req.user._id.toString(),
    name: req.user.name,
    nameAr: req.user.nameAr,
    role: req.user.role,
  };
}

export const getReference = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json(getChecklistReference());
});

export const listAreas = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json(await listAreasService());
});

export const relinkArea = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { code } = req.params as { code: ChecklistAreaCode };
  const { locationId } = req.body as RelinkAreaInput;
  res.status(200).json(await relinkAreaService(actor, code, locationId));
});

export const listDevices = asyncHandler(async (req: Request, res: Response) => {
  const result = await listDevicesService(
    req.query as unknown as ListDevicesQuery,
  );
  res.status(200).json(result);
});

export const createDevice = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const result = await createDeviceService(actor, req.body as CreateDeviceInput);
  res.status(201).json(result);
});

export const updateDevice = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  const result = await updateDeviceService(
    actor,
    id,
    req.body as UpdateDeviceInput,
  );
  res.status(200).json(result);
});

export const getDeviceHistory = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params as { id: string };
    const actor = requireActor(req);
    const result = await getDeviceHistoryService(
      actor,
      id,
      req.query as unknown as DeviceHistoryQuery,
    );
    res.status(200).json(result);
  },
);

export const listEngineers = asyncHandler(async (_req: Request, res: Response) => {
  res.status(200).json(await listEngineersService());
});

export const getTemplate = asyncHandler(async (req: Request, res: Response) => {
  const { code } = req.params as { code: ChecklistTemplateCode };
  res.status(200).json(await getTemplateService(code));
});

export const getTodayBoard = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res.status(200).json(
    await getTodayBoardService(
      req.query as unknown as TodayBoardQuery,
      new Date(),
      actor,
    ),
  );
});

export const createSubmission = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const result = await submitCheckService(actor, req.body as CreateSubmissionInput);
  res.status(result.status).json(result.body);
});

export const listSubmissions = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res.status(200).json(
    await listSubmissionsService(actor, req.query as unknown as ListSubmissionsQuery),
  );
});

export const getSubmission = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(200).json(await getSubmissionService(actor, id));
});

// Phase 4 fault reports (T032/T033). Role gates live in the routes;
// field stripping (reporter contact) lives in the fault serializer.
export const createFault = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const result = await createManualFaultService(
    actor,
    req.body as CreateManualFaultInput,
  );
  res.status(result.status).json(result.body);
});

export const listFaults = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(200)
    .json(await listFaultsService(actor, req.query as unknown as ListFaultsQuery));
});

export const getFault = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(200).json(await getFaultService(actor, id));
});

export const assessFault = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res
    .status(200)
    .json(await assessFaultService(actor, id, req.body as AssessFaultInput));
});

export const escalateFault = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  const { note } = req.body as { note: string };
  res.status(200).json(await escalateFaultService(actor, id, note));
});

export const clearFaultEscalation = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const { note } = req.body as { note?: string };
    res.status(200).json(await clearFaultEscalationService(actor, id, note));
  },
);

// Phase 5 absence/error paths (T039–T044). Role gates live in routes.
import {
  acknowledgeOverdue as acknowledgeOverdueService,
  addAmendment as addAmendmentService,
  decideCorrection as decideCorrectionService,
  excuseSlot as excuseSlotService,
  listCorrections as listCorrectionsService,
  requestCorrection as requestCorrectionService,
  unexcuseSlot as unexcuseSlotService,
  voidSubmission as voidSubmissionService,
} from './exceptions.service';
import type {
  AcknowledgeOverdueInput,
  CreateAmendmentInput,
  CreateCorrectionInput,
  CreateEmergencySubmissionInput,
  ExcuseSlotInput,
  ListCorrectionsQuery,
  UnexcuseSlotInput,
} from './checklist.validation';

export const createEmergencySubmission = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { emergencyReason, ...input } =
      req.body as CreateEmergencySubmissionInput;
    const result = await submitCheckService(
      actor,
      input as CreateSubmissionInput,
      new Date(),
      { emergencyReason },
    );
    res.status(result.status).json(result.body);
  },
);

export const excuseSlot = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(201)
    .json(await excuseSlotService(actor, req.body as ExcuseSlotInput));
});

export const unexcuseSlot = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(200)
    .json(await unexcuseSlotService(actor, req.body as UnexcuseSlotInput));
});

export const requestCorrection = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    res
      .status(201)
      .json(
        await requestCorrectionService(
          actor,
          id,
          req.body as CreateCorrectionInput,
        ),
      );
  },
);

export const listCorrections = asyncHandler(
  async (req: Request, res: Response) => {
    res
      .status(200)
      .json(
        await listCorrectionsService(
          req.query as unknown as ListCorrectionsQuery,
        ),
      );
  },
);

export const approveCorrection = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    res
      .status(200)
      .json(await decideCorrectionService(actor, id, 'APPROVED', undefined));
  },
);

export const rejectCorrection = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const { reason } = req.body as { reason: string };
    res
      .status(200)
      .json(await decideCorrectionService(actor, id, 'REJECTED', reason));
  },
);

export const voidSubmission = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    const { reason } = req.body as { reason: string };
    res.status(200).json(await voidSubmissionService(actor, id, reason));
  },
);

export const addAmendment = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res
    .status(201)
    .json(
      await addAmendmentService(actor, id, req.body as CreateAmendmentInput),
    );
});

export const acknowledgeOverdue = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    res
      .status(200)
      .json(
        await acknowledgeOverdueService(
          actor,
          req.body as AcknowledgeOverdueInput,
        ),
      );
  },
);

// Phase 6 handover minutes (T049, FR-027–FR-030/FR-053). Role gates live
// in routes; creator/receiver/separation rules live in the service.
import {
  acceptHandover as acceptHandoverService,
  addHandoverAmendment as addHandoverAmendmentService,
  approveHandover as approveHandoverService,
  cloneHandover as cloneHandoverService,
  createHandover as createHandoverService,
  getHandover as getHandoverService,
  listHandovers as listHandoversService,
  rejectHandover as rejectHandoverService,
  updateHandover as updateHandoverService,
  withdrawHandover as withdrawHandoverService,
} from './handovers.service';
import type {
  CreateHandoverAmendmentInput,
  CreateHandoverInput,
  ListHandoversQuery,
  RejectHandoverInput,
  UpdateHandoverInput,
  WithdrawHandoverInput,
} from './checklist.validation';

export const listHandovers = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(200)
    .json(
      await listHandoversService(actor, req.query as unknown as ListHandoversQuery),
    );
});

export const getHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(200).json(await getHandoverService(actor, id));
});

export const createHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(201)
    .json(await createHandoverService(actor, req.body as CreateHandoverInput));
});

export const updateHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res
    .status(200)
    .json(
      await updateHandoverService(actor, id, req.body as UpdateHandoverInput),
    );
});

export const withdrawHandover = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    res
      .status(200)
      .json(
        await withdrawHandoverService(actor, id, req.body as WithdrawHandoverInput),
      );
  },
);

export const acceptHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(200).json(await acceptHandoverService(actor, id));
});

export const cloneHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(201).json(await cloneHandoverService(actor, id));
});

export const approveHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res.status(200).json(await approveHandoverService(actor, id));
});

export const rejectHandover = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  const { id } = req.params as { id: string };
  res
    .status(200)
    .json(await rejectHandoverService(actor, id, req.body as RejectHandoverInput));
});

export const addHandoverAmendment = asyncHandler(
  async (req: Request, res: Response) => {
    const actor = requireActor(req);
    const { id } = req.params as { id: string };
    res
      .status(201)
      .json(
        await addHandoverAmendmentService(
          actor,
          id,
          req.body as CreateHandoverAmendmentInput,
        ),
      );
  },
);

// Phase 7 reports (T054): daily for ENG/MGR/ADM (no per-engineer section
// for any role; annotations/correction originals manager/admin only,
// stripped in the service), weekly manager/admin only (route gate).
export const getDailyReport = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(200)
    .json(
      await getDailyReportService(actor, req.query as unknown as DailyReportQueryInput),
    );
});

export const getWeeklyReport = asyncHandler(async (req: Request, res: Response) => {
  const actor = requireActor(req);
  res
    .status(200)
    .json(
      await getWeeklyReportService(actor, req.query as unknown as WeeklyReportQueryInput),
    );
});
