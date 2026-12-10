import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import type { TFunction } from 'i18next';
import { FormField } from '@/components/shared/FormField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { checklistApi } from '@/features/checklist/checklistApi';
import { isNotRecorded } from '@/features/checklist/devicePresentation';
import { getErrorMessage } from '@/lib/api';
import {
  CHECKLIST_AREA_CODES,
  CHECKLIST_AREA_LABEL_KEYS,
  CHECKLIST_DEVICE_GRANULARITIES,
  CHECKLIST_GRANULARITY_LABEL_KEYS,
  DEVICE_NOT_RECORDED,
  type ChecklistAreaCode,
  type ChecklistDevice,
  type CreateChecklistDeviceInput,
} from '@/types/checklist';

function requiredText(t: TFunction, labelKey: string, max: number) {
  return z
    .string()
    .trim()
    .min(1, t('validation.fieldRequired', { field: t(labelKey) }))
    .max(max, t('validation.maxChars', { field: t(labelKey), max }));
}

function optionalText(t: TFunction, labelKey: string, max: number) {
  return z
    .string()
    .trim()
    .max(max, t('validation.maxChars', { field: t(labelKey), max }))
    .optional();
}

export function createDeviceSchema(t: TFunction) {
  return z
    .object({
      areaCode: z.enum(CHECKLIST_AREA_CODES),
      name: requiredText(t, 'checklist.deviceNameEn', 160),
      nameAr: requiredText(t, 'checklist.deviceNameAr', 160),
      category: requiredText(t, 'checklist.deviceCategoryEn', 120),
      categoryAr: requiredText(t, 'checklist.deviceCategoryAr', 120),
      granularity: z.enum(CHECKLIST_DEVICE_GRANULARITIES),
      quantity: optionalText(t, 'checklist.deviceQuantity', 10),
      model: optionalText(t, 'checklist.deviceModel', 160),
      serialNumber: optionalText(t, 'checklist.deviceSerial', 160),
      notes: optionalText(t, 'common.notes', 1000),
      sortOrder: optionalText(t, 'checklist.deviceSortOrder', 10),
    })
    .superRefine((values, ctx) => {
      if (values.granularity === 'ROLLUP') {
        const quantity = Number(values.quantity);
        if (!values.quantity?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['quantity'],
            message: t('checklist.deviceQuantityRequired'),
          });
        } else if (!Number.isInteger(quantity) || quantity < 1) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['quantity'],
            message: t('checklist.deviceQuantityInvalid'),
          });
        }
      }
      if (values.sortOrder?.trim() && !Number.isInteger(Number(values.sortOrder))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['sortOrder'],
          message: t('validation.invalidNumber'),
        });
      }
    });
}

export type DeviceSchema = ReturnType<typeof createDeviceSchema>;
export type DeviceValues = z.infer<DeviceSchema>;

function emptyValues(areaCode: ChecklistAreaCode): DeviceValues {
  return {
    areaCode,
    name: '',
    nameAr: '',
    category: '',
    categoryAr: '',
    granularity: 'UNIT',
    quantity: '',
    model: '',
    serialNumber: '',
    notes: '',
    sortOrder: '',
  };
}

const selectClassName =
  'flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

interface DeviceFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  device?: ChecklistDevice | null;
  /** Area preselected when adding from a filtered list. */
  defaultAreaCode?: ChecklistAreaCode;
}

export function DeviceFormDialog({
  open,
  onOpenChange,
  device,
  defaultAreaCode = 'DATA_CENTER',
}: DeviceFormDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEditing = Boolean(device);

  const schema = useMemo(() => createDeviceSchema(t), [t]);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<DeviceValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyValues(defaultAreaCode),
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    reset(
      device
        ? {
            areaCode: device.areaCode,
            name: device.name,
            nameAr: device.nameAr,
            category: device.category,
            categoryAr: device.categoryAr,
            granularity: device.granularity,
            quantity: device.granularity === 'ROLLUP' ? String(device.quantity) : '',
            // The not-recorded sentinel shows as an empty field to fill in.
            model: isNotRecorded(device.model) ? '' : device.model,
            serialNumber: isNotRecorded(device.serialNumber) ? '' : device.serialNumber,
            notes: device.notes ?? '',
            sortOrder: String(device.sortOrder),
          }
        : emptyValues(defaultAreaCode),
    );
  }, [open, device, defaultAreaCode, reset]);

  const saveDevice = useMutation({
    mutationFn: (values: DeviceValues) => {
      const payload: CreateChecklistDeviceInput = {
        areaCode: values.areaCode,
        name: values.name.trim(),
        nameAr: values.nameAr.trim(),
        category: values.category.trim(),
        categoryAr: values.categoryAr.trim(),
        granularity: values.granularity,
        quantity: values.granularity === 'ROLLUP' ? Number(values.quantity) : 1,
        // On edit an emptied field goes back to the sentinel so a wrong
        // value can be cleared; on create the server applies its default.
        model: values.model?.trim() || (device ? DEVICE_NOT_RECORDED : undefined),
        serialNumber:
          values.serialNumber?.trim() || (device ? DEVICE_NOT_RECORDED : undefined),
        notes: values.notes?.trim() || undefined,
        sortOrder: values.sortOrder?.trim() ? Number(values.sortOrder) : undefined,
      };
      return device
        ? checklistApi.updateDevice(device.id, payload)
        : checklistApi.createDevice(payload);
    },
  });

  const onSubmit = async (values: DeviceValues) => {
    setServerError(null);
    try {
      await saveDevice.mutateAsync(values);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['checklist-devices'] }),
        queryClient.invalidateQueries({ queryKey: ['checklist-areas'] }),
        queryClient.invalidateQueries({ queryKey: ['checklist-device'] }),
      ]);
      toast.success(t('checklist.devicesSavedSuccess'));
      onOpenChange(false);
    } catch (error) {
      setServerError(getErrorMessage(error));
    }
  };

  const granularity = watch('granularity');

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !isSubmitting && onOpenChange(nextOpen)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? t('checklist.devicesEditTitle') : t('checklist.devicesAddTitle')}
          </DialogTitle>
          <DialogDescription>{t('checklist.devicesFormSubtitle')}</DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          {serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="device-area"
              label={t('checklist.deviceArea')}
              error={errors.areaCode?.message}
              required
            >
              <select
                id="device-area"
                className={selectClassName}
                aria-invalid={Boolean(errors.areaCode)}
                {...register('areaCode')}
              >
                {CHECKLIST_AREA_CODES.map((code) => (
                  <option key={code} value={code}>
                    {t(CHECKLIST_AREA_LABEL_KEYS[code])}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              id="device-granularity"
              label={t('checklist.deviceGranularity')}
              error={errors.granularity?.message}
              hint={
                granularity === 'ROLLUP'
                  ? t('checklist.granularityRollupHint')
                  : t('checklist.granularityUnitHint')
              }
              required
            >
              <select
                id="device-granularity"
                className={selectClassName}
                aria-invalid={Boolean(errors.granularity)}
                {...register('granularity')}
              >
                {CHECKLIST_DEVICE_GRANULARITIES.map((value) => (
                  <option key={value} value={value}>
                    {t(CHECKLIST_GRANULARITY_LABEL_KEYS[value])}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              id="device-name-ar"
              label={t('checklist.deviceNameAr')}
              error={errors.nameAr?.message}
              required
            >
              <Input
                id="device-name-ar"
                dir="rtl"
                className="h-11"
                placeholder={t('checklist.deviceNameArPlaceholder')}
                aria-invalid={Boolean(errors.nameAr)}
                {...register('nameAr')}
              />
            </FormField>

            <FormField
              id="device-name-en"
              label={t('checklist.deviceNameEn')}
              error={errors.name?.message}
              required
            >
              <Input
                id="device-name-en"
                dir="ltr"
                className="h-11"
                placeholder={t('checklist.deviceNameEnPlaceholder')}
                aria-invalid={Boolean(errors.name)}
                {...register('name')}
              />
            </FormField>

            <FormField
              id="device-category-ar"
              label={t('checklist.deviceCategoryAr')}
              error={errors.categoryAr?.message}
              required
            >
              <Input
                id="device-category-ar"
                dir="rtl"
                className="h-11"
                placeholder={t('checklist.deviceCategoryArPlaceholder')}
                aria-invalid={Boolean(errors.categoryAr)}
                {...register('categoryAr')}
              />
            </FormField>

            <FormField
              id="device-category-en"
              label={t('checklist.deviceCategoryEn')}
              error={errors.category?.message}
              required
            >
              <Input
                id="device-category-en"
                dir="ltr"
                className="h-11"
                placeholder={t('checklist.deviceCategoryEnPlaceholder')}
                aria-invalid={Boolean(errors.category)}
                {...register('category')}
              />
            </FormField>

            {granularity === 'ROLLUP' ? (
              <FormField
                id="device-quantity"
                label={t('checklist.deviceQuantity')}
                error={errors.quantity?.message}
                required
              >
                <Input
                  id="device-quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  dir="ltr"
                  className="h-11"
                  placeholder={t('checklist.deviceQuantityPlaceholder')}
                  aria-invalid={Boolean(errors.quantity)}
                  {...register('quantity')}
                />
              </FormField>
            ) : null}

            <FormField
              id="device-model"
              label={t('checklist.deviceModel')}
              error={errors.model?.message}
              hint={t('checklist.deviceCustodyHint')}
            >
              <Input
                id="device-model"
                dir="ltr"
                className="h-11"
                placeholder={t('checklist.deviceModelPlaceholder')}
                aria-invalid={Boolean(errors.model)}
                {...register('model')}
              />
            </FormField>

            <FormField
              id="device-serial"
              label={t('checklist.deviceSerial')}
              error={errors.serialNumber?.message}
              hint={t('checklist.deviceCustodyHint')}
            >
              <Input
                id="device-serial"
                dir="ltr"
                className="h-11"
                placeholder={t('checklist.deviceSerialPlaceholder')}
                aria-invalid={Boolean(errors.serialNumber)}
                {...register('serialNumber')}
              />
            </FormField>

            <FormField
              id="device-sort-order"
              label={t('checklist.deviceSortOrder')}
              error={errors.sortOrder?.message}
              hint={t('checklist.deviceSortOrderHint')}
            >
              <Input
                id="device-sort-order"
                type="number"
                inputMode="numeric"
                step={1}
                dir="ltr"
                className="h-11"
                aria-invalid={Boolean(errors.sortOrder)}
                {...register('sortOrder')}
              />
            </FormField>
          </div>

          <FormField id="device-notes" label={t('common.notes')} error={errors.notes?.message}>
            <Textarea
              id="device-notes"
              placeholder={t('checklist.deviceNotesPlaceholder')}
              maxLength={1000}
              aria-invalid={Boolean(errors.notes)}
              {...register('notes')}
            />
          </FormField>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {t('common.cancel')}
            </Button>
            <Button type="submit" className="min-h-11" disabled={isSubmitting}>
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
