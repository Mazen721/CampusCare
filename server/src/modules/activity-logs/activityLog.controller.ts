import type { Request, Response } from 'express';
import { ApiError } from '../../shared/utils/ApiError';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { listActivityLogs as listActivityLogsService } from './activityLog.service';
import type { ListActivityLogsQuery } from './activityLog.validation';

export const listActivityLogs = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw ApiError.unauthorized();
  }
  const result = await listActivityLogsService(
    req.query as unknown as ListActivityLogsQuery,
    req.user.role,
  );
  res.status(200).json(result);
});
