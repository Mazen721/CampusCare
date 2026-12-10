import {
  IMAGE_MAX_BYTES,
  IMAGE_MAX_COUNT,
  IMAGE_MIME_TYPES,
  LOCATION_TYPES,
  MAINTENANCE_CATEGORIES,
  PRIORITIES,
  RECURRENCE_TYPES,
  REQUEST_STATUSES,
  ROLES,
  SOURCE_TYPES,
  TECHNICIAN_AVAILABILITIES,
  WORK_ORDER_STATUSES,
} from '../../config/constants';

/**
 * Reference data shared by every signed-in user. There is intentionally no
 * settings UI; configuration lives on the server.
 */
export function getMeta() {
  return {
    roles: ROLES,
    priorities: PRIORITIES,
    maintenanceCategories: MAINTENANCE_CATEGORIES,
    requestStatuses: REQUEST_STATUSES,
    workOrderStatuses: WORK_ORDER_STATUSES,
    sourceTypes: SOURCE_TYPES,
    recurrenceTypes: RECURRENCE_TYPES,
    technicianAvailabilities: TECHNICIAN_AVAILABILITIES,
    locationTypes: LOCATION_TYPES,
    uploads: {
      maxImages: IMAGE_MAX_COUNT,
      maxBytes: IMAGE_MAX_BYTES,
      mimeTypes: IMAGE_MIME_TYPES,
    },
  };
}
