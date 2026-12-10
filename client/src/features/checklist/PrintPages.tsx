import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Printer } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ErrorState } from '@/components/shared/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext';
import {
  checklistCheckApi,
  checklistFaultApi,
  checklistHandoverApi,
  checklistReportApi,
} from '@/features/checklist/checklistApi';
import { cairoDateTimeLabel } from '@/features/checklist/checkPresentation';
import { getErrorMessage } from '@/lib/api';
import type {
  ChecklistAreaCode,
  ChecklistFault,
  ChecklistSubmissionDetail,
  DailyReport,
  HandoverDetail,
  ReportSlotSummary,
  WeeklyReport,
} from '@/types/checklist';

/**
 * Official Arabic print routes (spec 003 Phase 7, T055; FR-035/FR-039/
 * FR-048/FR-058/FR-062, SC-008). Print is Arabic RTL A4 regardless of UI
 * language, over the same role-stripped payloads as the screens, so print
 * cannot leak amendments or reporter contact to engineers. Document
 * identity: MNU-DC-F-01 on the fault report only; every other printable
 * carries «نموذج داخلي» + record number + generated-by/at — no invented
 * codes. Western digits, YYYY-MM-DD HH:mm Africa/Cairo stamps.
 */

const AREA_AR: Record<string, string> = {
  DATA_CENTER: 'مركز البيانات',
  CCTV_ROOM: 'غرفة المراقبة بالكاميرات',
};
const TEMPLATE_AR: Record<string, string> = {
  DC_RECEIVING: 'استلام مركز البيانات',
  DC_MAINTENANCE: 'صيانة مركز البيانات اليومية',
  CCTV_RECEIVING: 'استلام غرفة المراقبة',
};
const SHIFT_AR: Record<string, string> = {
  MORNING: 'الوردية الصباحية (08:00–16:00)',
  EVENING: 'الوردية المسائية (16:00–24:00)',
};
const STATE_AR: Record<string, string> = {
  OK: 'يعمل بكفاءة',
  PARTIAL: 'يعمل جزئيًا — يحتاج صيانة',
  DOWN: 'لا يعمل',
  STOPPED: 'متوقف',
};
const EXPECTED_AR: Record<string, string> = {
  DONE: 'تمت',
  PENDING: 'في الانتظار',
  MISSED: 'فاتت',
  EXCUSED: 'معذورة',
  NOT_EXPECTED: 'غير متوقعة',
};
const ROLE_AR: Record<string, string> = {
  SUPER_ADMIN: 'مدير النظام',
  MAINTENANCE_MANAGER: 'مدير الصيانة',
  ENGINEER: 'مهندس',
  TECHNICIAN: 'فني',
  STUDENT_EMPLOYEE: 'طالب/موظف',
};
const IMPACT_AR: Record<string, string> = {
  LOW: 'منخفض',
  MEDIUM: 'متوسط',
  HIGH: 'مرتفع',
  CRITICAL: 'حرج',
};
const FAULT_TYPE_AR: Record<string, string> = {
  SERVER: 'خوادم',
  STORAGE: 'تخزين',
  NETWORK: 'شبكة',
  FIREWALL: 'جدار ناري',
  BACKUP: 'نسخ احتياطي',
  COOLING: 'تبريد',
  UPS: 'طاقة احتياطية',
  OTHER: 'أخرى',
};
const FAULT_STATUS_AR: Record<string, string> = {
  IN_QUEUE: 'في قائمة الانتظار',
  IN_PROGRESS: 'قيد التنفيذ',
  RESOLVED: 'تم الحل — بانتظار التأكيد',
  ESCALATED: 'مصعّد',
  CLOSED: 'مغلق',
  CREATED_IN_ERROR: 'أُنشئ بالخطأ',
  OPEN: 'مفتوح',
};
const FAULT_SOURCE_AR: Record<string, string> = {
  CHECKLIST: 'من قائمة فحص يومية',
  MANUAL: 'بلاغ يدوي',
  AMENDMENT: 'من ملاحظة إدارة',
  CORRECTION: 'من تصحيح معتمد',
};
const ACTION_KIND_AR: Record<string, string> = {
  RESTART: 'إعادة تشغيل',
  SERVICE_CHECK: 'فحص الخدمة',
  LOG_REVIEW: 'مراجعة السجلات',
  WORKAROUND: 'حل مؤقت',
  ESCALATION: 'تصعيد',
  OTHER: 'أخرى',
};
const DOWNTIME_AR: Record<string, string> = {
  LT_1H: 'أقل من ساعة',
  H1_4: 'من ساعة إلى 4 ساعات',
  GT_4H: 'أكثر من 4 ساعات',
};
const WORK_IMPACT_AR: Record<string, string> = {
  NONE: 'لا يوجد',
  MINOR: 'بسيط',
  MEDIUM: 'متوسط',
  MAJOR: 'كبير',
};
const HANDOVER_STATUS_AR: Record<string, string> = {
  PENDING_APPROVAL: 'بانتظار الاعتماد',
  APPROVED: 'معتمد',
  REJECTED: 'مرفوض',
  WITHDRAWN: 'مسحوب',
};
const REQUEST_STATUS_AR: Record<string, string> = {
  SUBMITTED: 'مُرسل',
  UNDER_REVIEW: 'قيد المراجعة',
  APPROVED: 'معتمد',
  REJECTED: 'مرفوض',
  IN_PROGRESS: 'قيد التنفيذ',
  COMPLETED: 'اكتمل — بانتظار التأكيد',
  CLOSED: 'مغلق',
  REOPENED: 'أُعيد فتحه',
};
const CATEGORY_AR: Record<string, string> = {
  Hardware: 'أجهزة',
  Software: 'برمجيات',
  Network: 'شبكة',
  Electrical: 'كهرباء',
  Plumbing: 'سباكة',
  'Air Conditioning': 'تكييف',
  Furniture: 'أثاث',
  'General Maintenance': 'صيانة عامة',
  Other: 'أخرى',
};

const NOT_ASSESSED = 'لم يُقيَّم بعد';
const NOT_RECORDED = 'غير مسجل';

function ar(map: Record<string, string>, key: string | null | undefined): string {
  if (!key) return '—';
  return map[key] ?? `${key} (غير مترجم)`;
}

/** Arabic name with FR-062 fallback flag — never a blank stamp. */
function nameAr(nameArValue: string | null | undefined, name: string): string {
  if (nameArValue && nameArValue.trim() && nameArValue !== name) return nameArValue;
  if (nameArValue && /[\u0600-\u06FF]/.test(nameArValue)) return nameArValue;
  return `${name} (يحتاج استكمال الاسم العربي)`;
}

function categoryAr(categoryArValue: string | null | undefined, category: string): string {
  if (categoryArValue && categoryArValue.trim()) return categoryArValue;
  return `${category} (غير مترجم)`;
}

function stamp(iso: string | null | undefined): string {
  return iso ? cairoDateTimeLabel(iso) : '—';
}

function PrintShell({
  title,
  recordNumber,
  documentCode,
  generatedByName,
  generatedByRole,
  generatedAtIso,
  backTo,
  children,
}: {
  title: string;
  recordNumber: string;
  documentCode?: string;
  generatedByName: string;
  generatedByRole: string;
  generatedAtIso: string;
  backTo: string;
  children: ReactNode;
}) {
  return (
    <div dir="rtl" lang="ar" className="mx-auto w-full max-w-[210mm]">
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link
          to={backTo}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-black text-foreground transition hover:border-mnu-gold active:scale-[0.98]"
        >
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
          رجوع
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-mnu-navy px-5 text-xs font-black text-white transition hover:bg-mnu-navy-hover active:scale-[0.98]"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          طباعة / حفظ PDF
        </button>
        <span className="text-xs font-bold text-muted-foreground">
          معاينة A4 — الطباعة بالعربية الرسمية بتوقيت القاهرة
        </span>
      </div>

      <article className="print-sheet rounded-2xl border border-border bg-white p-6 text-[#04143b] shadow-card sm:p-10">
        <header className="border-b-4 border-double border-[#04143b] pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-black">جامعة المنصورة الأهلية</p>
              <p className="text-xs font-bold text-slate-600">
                منظومة الصيانة والمتابعة اليومية — CampusCare
              </p>
            </div>
            <div className="text-left text-xs font-bold leading-relaxed">
              {documentCode ? (
                <p>
                  كود المستند: <span dir="ltr" className="font-black">{documentCode}</span>
                </p>
              ) : (
                <p className="font-black">نموذج داخلي</p>
              )}
              <p>
                رقم السجل: <span dir="ltr" className="font-black tabular-nums">{recordNumber}</span>
              </p>
              <p>
                أُنشئ بواسطة: {generatedByName} ({ar(ROLE_AR, generatedByRole)})
              </p>
              <p className="tabular-nums">تاريخ الإنشاء: {stamp(generatedAtIso)}</p>
            </div>
          </div>
          <h1 className="mt-4 text-center text-2xl font-black leading-snug">{title}</h1>
          <div className="mx-auto mt-2 h-1 w-24 rounded-full bg-[#d4af37]" aria-hidden="true" />
        </header>
        <div className="mt-5 space-y-6 text-sm leading-relaxed">{children}</div>
        <footer className="mt-8 border-t border-slate-300 pt-3 text-center text-[11px] font-bold text-slate-500">
          جامعة المنصورة الأهلية — منظومة الصيانة والمتابعة اليومية · الأرقام والتواريخ
          بتوقيت القاهرة (YYYY-MM-DD HH:mm)
        </footer>
      </article>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="print-section-title mb-2 border-r-4 border-[#d4af37] pr-2 text-base font-black">
      {children}
    </h2>
  );
}

function FieldGrid({ fields }: { fields: Array<[string, ReactNode]> }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
      {fields.map(([label, value]) => (
        <div key={label} className="flex gap-2 border-b border-dotted border-slate-300 pb-1">
          <dt className="shrink-0 font-black">{label}:</dt>
          <dd className="min-w-0 font-bold">{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function PrintTable({
  head,
  rows,
}: {
  head: string[];
  rows: Array<Array<ReactNode>>;
}) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead>
        <tr>
          {head.map((cell) => (
            <th
              key={cell}
              className="border border-slate-400 bg-[#04143b] px-2 py-1.5 text-right font-black text-white"
            >
              {cell}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex} className={rowIndex % 2 ? 'bg-slate-50' : undefined}>
            {row.map((cell, cellIndex) => (
              <td key={cellIndex} className="border border-slate-300 px-2 py-1.5 align-top font-bold">
                {cell ?? '—'}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StampBlock({
  stamps,
  note,
}: {
  stamps: Array<{ label: string; name: string; detail?: string }>;
  note?: string;
}) {
  return (
    <section className="print-stamp-block rounded-xl border-2 border-[#04143b] p-4">
      <SectionTitle>الأختام الرقمية</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-2">
        {stamps.map((entry) => (
          <div key={entry.label} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-black text-slate-500">{entry.label}</p>
            <p className="mt-1 text-base font-black">{entry.name}</p>
            {entry.detail ? (
              <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-600">{entry.detail}</p>
            ) : null}
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs font-black text-[#04143b]">
        {note ?? 'الختم الرقمي يغني عن الاعتماد الورقي.'}
      </p>
    </section>
  );
}

function usePrintActor() {
  const { user } = useAuth();
  const generatedAtIso = useMemo(() => new Date().toISOString(), []);
  return {
    user,
    generatedAtIso,
    generatedByName: user ? nameAr(user.nameAr, user.name) : '—',
    generatedByRole: user?.role ?? '',
    isManagerOrAdmin:
      user?.role === 'MAINTENANCE_MANAGER' || user?.role === 'SUPER_ADMIN',
  };
}

function PrintLoading() {
  return (
    <div className="mx-auto w-full max-w-[210mm] space-y-4" aria-busy="true">
      <Skeleton className="h-24 rounded-3xl" />
      <Skeleton className="h-96 rounded-3xl" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Single check print
// ---------------------------------------------------------------------------

function CheckPrintBody({ submission }: { submission: ChecklistSubmissionDetail }) {
  const { isManagerOrAdmin } = usePrintActor();
  return (
    <>
      <section>
        <SectionTitle>بيانات القائمة</SectionTitle>
        <FieldGrid
          fields={[
            ['المنطقة', ar(AREA_AR, submission.areaCode)],
            ['نوع القائمة', submission.templateLabelAr || ar(TEMPLATE_AR, submission.templateCode)],
            ['تاريخ الخدمة', <span className="tabular-nums">{submission.serviceDate}</span>],
            ['الوردية', ar(SHIFT_AR, submission.shift)],
            ['الحالة العامة', ar(STATE_AR, submission.overallState)],
            ['النتائج الحرجة', <span className="tabular-nums">{submission.criticalCount}</span>],
            [
              'المنفذ',
              `${nameAr(submission.performerNameAr, submission.performerName)} (${ar(ROLE_AR, submission.performerRole)})`,
            ],
            ['وقت الفحص', <span className="tabular-nums">{stamp(submission.inspectedAt)}</span>],
            ['وقت الإرسال', <span className="tabular-nums">{stamp(submission.submittedAt)}</span>],
            [
              'علامات التأخير',
              [
                submission.late ? 'متأخرة عن نافذة الاستلام' : null,
                submission.submittedLate ? 'أُرسلت بعد نهاية الوردية' : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'في الموعد',
            ],
            ...(submission.emergency
              ? [
                  [
                    'تنفيذ طارئ من المدير',
                    submission.emergencyReason ?? 'نعم',
                  ] as [string, ReactNode],
                ]
              : []),
            ...(submission.seeded
              ? [['بيانات تجريبية', 'قائمة تجريبية مُعلَّمة (seeded)'] as [string, ReactNode]]
              : []),
            ...(submission.voidReplacement
              ? [['استبدال بعد إلغاء', 'نعم'] as [string, ReactNode]]
              : []),
            ...(submission.voided
              ? [
                  [
                    'ملغاة',
                    `${submission.voided.reason} — ${submission.voided.byName} · ${stamp(submission.voided.at)}`,
                  ] as [string, ReactNode],
                ]
              : []),
            ['ملاحظة عامة', submission.overallNote ?? '—'],
            ['الملاحظات والإجراءات المتخذة', submission.notesActions ?? '—'],
          ]}
        />
      </section>

      <section>
        <SectionTitle>بنود الفحص</SectionTitle>
        <PrintTable
          head={['البند', 'الحالة', 'المتوقف/الكمية', 'حرجة', 'درجة التأثير', 'ملاحظة']}
          rows={submission.itemResults.map((item) => [
            item.labelAr || `${item.label} (غير مترجم)`,
            ar(STATE_AR, item.state),
            item.quantity !== null
              ? `${item.downCount ?? 0}/${item.quantity}`
              : '—',
            item.isCriticalFinding ? 'نعم' : 'لا',
            item.impactDegree ? ar(IMPACT_AR, item.impactDegree) : '—',
            item.note ?? '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle>القراءات</SectionTitle>
        <PrintTable
          head={['القراءة', 'القيمة', 'المدى المسموح', 'داخل المدى', 'حرجة', 'ملاحظة']}
          rows={submission.readings.map((reading) => [
            reading.labelAr || `${reading.label} (غير مترجم)`,
            <span className="tabular-nums">
              {reading.value} {reading.unit}
            </span>,
            reading.allowedMin !== null && reading.allowedMax !== null
              ? `${reading.allowedMin} – ${reading.allowedMax} ${reading.unit}`
              : '—',
            reading.inRange ? 'نعم' : 'لا — خارج المدى',
            reading.isCriticalFinding ? 'نعم' : 'لا',
            reading.note ?? '—',
          ])}
        />
      </section>

      {submission.linkedFaults && submission.linkedFaults.length > 0 ? (
        <section>
          <SectionTitle>بلاغات الأعطال المرتبطة</SectionTitle>
          <PrintTable
            head={['رقم البلاغ', 'الموضوع', 'الحالة']}
            rows={submission.linkedFaults.map((fault) => [
              <span dir="ltr" className="tabular-nums">{fault.number}</span>,
              fault.subjectLabelAr,
              ar(FAULT_STATUS_AR, fault.derivedStatus),
            ])}
          />
        </section>
      ) : null}

      {submission.corrections.length > 0 ? (
        <section>
          <SectionTitle>التصحيحات المعتمدة</SectionTitle>
          {isManagerOrAdmin ? (
            <PrintTable
              head={['الحقل', 'القيمة الأصلية', 'القيمة المصححة', 'تاريخ الاعتماد']}
              rows={submission.corrections.map((correction) => [
                <span dir="ltr">{correction.fieldPath}</span>,
                String(correction.originalValue ?? '—'),
                String(correction.correctedValue ?? '—'),
                <span className="tabular-nums">{stamp(correction.at)}</span>,
              ])}
            />
          ) : (
            <p className="font-bold">تم تطبيق تصحيح معتمد على هذه القائمة.</p>
          )}
        </section>
      ) : null}

      {submission.amendments && submission.amendments.length > 0 ? (
        <section>
          <SectionTitle>ملاحظات الإدارة</SectionTitle>
          <ul className="space-y-2">
            {submission.amendments.map((amendment, index) => (
              <li key={index} className="rounded-lg bg-slate-50 p-3 font-bold">
                {amendment.text}
                <span className="block text-xs text-slate-600">
                  {nameAr(amendment.authorNameAr, amendment.authorName)} (
                  {ar(ROLE_AR, amendment.authorRole)}) ·{' '}
                  <span className="tabular-nums">{stamp(amendment.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <StampBlock
        stamps={[
          {
            label: submission.emergency ? 'ختم المنفذ (تنفيذ طارئ من المدير)' : 'ختم المنفذ',
            name: nameAr(submission.performerNameAr, submission.performerName),
            detail: `${ar(ROLE_AR, submission.performerRole)} · الفحص ${stamp(submission.inspectedAt)} · الإرسال ${stamp(submission.submittedAt)}`,
          },
        ]}
        note="الختم الرقمي للمنفذ يغني عن الاعتماد الورقي."
      />
    </>
  );
}

export function ChecklistPrintCheckPage() {
  const { id } = useParams();
  const actor = usePrintActor();
  const query = useQuery({
    queryKey: ['checklist', 'submission', id],
    queryFn: () => checklistCheckApi.getSubmission(id ?? ''),
    enabled: Boolean(id),
  });
  if (query.isLoading) return <PrintLoading />;
  if (query.error || !query.data) {
    return (
      <ErrorState
        title="تعذر تحميل القائمة للطباعة"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const submission = query.data.submission;
  return (
    <PrintShell
      title={`قائمة فحص يومية — ${submission.templateLabelAr}`}
      recordNumber={submission.number}
      generatedByName={actor.generatedByName}
      generatedByRole={actor.generatedByRole}
      generatedAtIso={actor.generatedAtIso}
      backTo={`/checklist/history/${submission.id}`}
    >
      <CheckPrintBody submission={submission} />
    </PrintShell>
  );
}

// ---------------------------------------------------------------------------
// Fault report print (MNU-DC-F-01 — the only real document code)
// ---------------------------------------------------------------------------

function FaultPrintBody({ fault }: { fault: ChecklistFault }) {
  const reporter = fault.reporter;
  return (
    <>
      <section>
        <SectionTitle>بيانات البلاغ</SectionTitle>
        <FieldGrid
          fields={[
            ['المنطقة', fault.areaLabelAr ?? (fault.areaCode ? ar(AREA_AR, fault.areaCode) : '—')],
            ['موضوع العطل', fault.subjectLabelAr],
            ['مصدر البلاغ', ar(FAULT_SOURCE_AR, fault.source)],
            ['نوع العطل', fault.faultTypeLabelAr || ar(FAULT_TYPE_AR, fault.faultType)],
            ['درجة التأثير', ar(IMPACT_AR, fault.impactDegree)],
            ['الحالة الحالية', ar(FAULT_STATUS_AR, fault.derivedStatus)],
            ['وقت حدوث العطل', <span className="tabular-nums">{stamp(fault.occurredAt)}</span>],
            ['وقت الإبلاغ', <span className="tabular-nums">{stamp(fault.reportedAt)}</span>],
            ['الخدمات المتأثرة', fault.affectedServices ?? NOT_ASSESSED],
            ['وصف العطل', fault.description],
            ...(fault.seeded
              ? [['بيانات تجريبية', 'بلاغ تجريبي مُعلَّم (seeded)'] as [string, ReactNode]]
              : []),
            ...(fault.createdInError
              ? [
                  [
                    'أُنشئ بالخطأ',
                    <span className="tabular-nums">{stamp(fault.createdInError.at)}</span>,
                  ] as [string, ReactNode],
                ]
              : []),
          ]}
        />
      </section>

      <section>
        <SectionTitle>بيانات المُبلِّغ</SectionTitle>
        <FieldGrid
          fields={[
            ['الاسم', nameAr(reporter.nameAr, reporter.name)],
            ['الدور', ar(ROLE_AR, reporter.role)],
            ['القسم/الإدارة', reporter.departmentAr ?? reporter.department ?? '—'],
            ...(reporter.internalPhone !== undefined
              ? [['رقم الهاتف الداخلي', reporter.internalPhone ?? '—'] as [string, ReactNode]]
              : []),
            ...(reporter.email !== undefined
              ? [
                  [
                    'البريد الإلكتروني',
                    reporter.email ? <span dir="ltr">{reporter.email}</span> : '—',
                  ] as [string, ReactNode],
                ]
              : []),
          ]}
        />
      </section>

      <section>
        <SectionTitle>تقييم الأثر</SectionTitle>
        <FieldGrid
          fields={[
            [
              'عدد المستخدمين المتأثرين',
              fault.impact.affectedUsers === null ? NOT_ASSESSED : fault.impact.affectedUsers,
            ],
            [
              'زمن التوقف المتوقع',
              fault.impact.expectedDowntime
                ? ar(DOWNTIME_AR, fault.impact.expectedDowntime)
                : NOT_ASSESSED,
            ],
            [
              'أثر العطل على العمل',
              fault.impact.workImpact ? ar(WORK_IMPACT_AR, fault.impact.workImpact) : NOT_ASSESSED,
            ],
            [
              'قيّمه',
              fault.impact.assessedByName
                ? `${fault.impact.assessedByName} · ${stamp(fault.impact.assessedAt)}`
                : NOT_ASSESSED,
            ],
          ]}
        />
      </section>

      {fault.actionsTaken.length > 0 ? (
        <section>
          <SectionTitle>الإجراءات المتخذة</SectionTitle>
          <PrintTable
            head={['الإجراء', 'ملاحظة']}
            rows={fault.actionsTaken.map((action) => [
              ar(ACTION_KIND_AR, action.kind),
              action.note ?? '—',
            ])}
          />
        </section>
      ) : null}

      {fault.request ? (
        <section>
          <SectionTitle>طلب الصيانة المرتبط</SectionTitle>
          <FieldGrid
            fields={[
              ['رقم الطلب', <span dir="ltr" className="tabular-nums">{fault.request.requestNumber}</span>],
              ['حالة الطلب', ar(REQUEST_STATUS_AR, fault.request.status)],
              ['الأولوية', ar(IMPACT_AR, fault.request.priority)],
              ['الفئة', CATEGORY_AR[fault.request.category] ?? `${fault.request.category} (غير مترجم)`],
              [
                'أمر العمل',
                fault.workOrder ? (
                  <span dir="ltr" className="tabular-nums">{fault.workOrder.workOrderNumber}</span>
                ) : (
                  '—'
                ),
              ],
            ]}
          />
        </section>
      ) : null}

      {fault.occurrences.length > 0 ? (
        <section>
          <SectionTitle>سجل التكرار ({fault.occurrences.length})</SectionTitle>
          <PrintTable
            head={['التوقيت', 'المُبلِّغ', 'ملاحظة', 'الحالة/القراءة']}
            rows={fault.occurrences.map((occurrence) => [
              <span className="tabular-nums">{stamp(occurrence.at)}</span>,
              nameAr(occurrence.reportedByNameAr, occurrence.reportedByName),
              occurrence.note,
              occurrence.stateSnapshot ?? occurrence.readingSnapshot ?? '—',
            ])}
          />
        </section>
      ) : null}

      {fault.escalations.length > 0 ? (
        <section>
          <SectionTitle>سجل التصعيد</SectionTitle>
          <PrintTable
            head={['الإجراء', 'بواسطة', 'التوقيت', 'ملاحظة']}
            rows={fault.escalations.map((event) => [
              event.action === 'ESCALATED' ? 'تصعيد' : 'إلغاء التصعيد',
              `${nameAr(event.byNameAr, event.byName)} (${ar(ROLE_AR, event.byRole)})`,
              <span className="tabular-nums">{stamp(event.at)}</span>,
              event.note ?? '—',
            ])}
          />
        </section>
      ) : null}

      <StampBlock
        stamps={[
          {
            label: 'ختم المُبلِّغ',
            name: nameAr(reporter.nameAr, reporter.name),
            detail: `${ar(ROLE_AR, reporter.role)} · الإبلاغ ${stamp(fault.reportedAt)}`,
          },
          ...(fault.impact.assessedByName
            ? [
                {
                  label: 'ختم تقييم الأثر',
                  name: fault.impact.assessedByName,
                  detail: stamp(fault.impact.assessedAt),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

export function ChecklistPrintFaultPage() {
  const { id } = useParams();
  const actor = usePrintActor();
  const query = useQuery({
    queryKey: ['checklist', 'fault', id],
    queryFn: () => checklistFaultApi.getFault(id ?? ''),
    enabled: Boolean(id),
  });
  if (query.isLoading) return <PrintLoading />;
  if (query.error || !query.data) {
    return (
      <ErrorState
        title="تعذر تحميل بلاغ العطل للطباعة"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const fault = query.data.fault;
  return (
    <PrintShell
      title="بلاغ عطل — مركز البيانات وغرفة المراقبة"
      recordNumber={fault.number}
      documentCode={fault.documentCode}
      generatedByName={actor.generatedByName}
      generatedByRole={actor.generatedByRole}
      generatedAtIso={actor.generatedAtIso}
      backTo={`/checklist/faults/${fault.id}`}
    >
      <FaultPrintBody fault={fault} />
    </PrintShell>
  );
}

// ---------------------------------------------------------------------------
// Handover minutes print
// ---------------------------------------------------------------------------

function HandoverPrintBody({ handover }: { handover: HandoverDetail }) {
  const acceptance = handover.receiving.acceptance;
  const location = handover.location
    ? [handover.location.buildingNameAr, handover.location.floorAr, handover.location.roomAr]
        .filter(Boolean)
        .join(' · ') || '—'
    : '—';
  return (
    <>
      <section>
        <SectionTitle>بيانات المحضر</SectionTitle>
        <FieldGrid
          fields={[
            ['المنطقة', handover.areaLabelAr || ar(AREA_AR, handover.areaCode)],
            ['حالة المحضر', handover.statusLabelAr || ar(HANDOVER_STATUS_AR, handover.status)],
            ['تاريخ الإصدار', <span className="tabular-nums">{handover.issueDate}</span>],
            ['جهة الإصدار', handover.issuingParty],
            ['مرجع التكليف', handover.assignmentReference ?? '—'],
            ['تاريخ التسلم', <span className="tabular-nums">{handover.handoverDate}</span>],
            ['تاريخ الاستلام', <span className="tabular-nums">{handover.receivingDate}</span>],
            ['الإدارة/القسم', handover.department],
            ['الموقع', location],
            ['نوع المحضر', handover.recordType],
            ['الغرض', handover.purpose],
            ['حالة المنطقة', handover.areaStateLabelAr || ar(STATE_AR, handover.areaState)],
            ['ملاحظات عامة', handover.generalNotes ?? '—'],
            ['التعهدات', handover.undertakings ?? '—'],
            ['ملاحظات وتوصيات', handover.notesRecommendations ?? '—'],
            ...(handover.seeded
              ? [['بيانات تجريبية', 'محضر تجريبي مُعلَّم (seeded)'] as [string, ReactNode]]
              : []),
          ]}
        />
      </section>

      <section>
        <SectionTitle>طرفا المحضر</SectionTitle>
        <FieldGrid
          fields={[
            [
              'الطرف المسلِّم',
              `${nameAr(handover.handingOver.nameAr, handover.handingOver.name)}${
                handover.handingOver.role
                  ? ` (${ar(ROLE_AR, handover.handingOver.role)})`
                  : ''
              }`,
            ],
            [
              'الطرف المستلم',
              `${nameAr(handover.receiving.nameAr, handover.receiving.name)}${
                handover.receiving.role ? ` (${ar(ROLE_AR, handover.receiving.role)})` : ''
              }`,
            ],
            [
              'قبول الاستلام',
              acceptance.mode === 'EXTERNAL_PAPER'
                ? (acceptance.externalPaperMarker ?? 'توقيع ورقي — طرف خارجي')
                : acceptance.acceptedAt
                  ? `قبول بالحساب — ${nameAr(acceptance.acceptedByNameAr, acceptance.acceptedByName ?? '')} · ${stamp(acceptance.acceptedAt)}`
                  : 'لم يقبل بعد',
            ],
            [
              'منشئ المحضر',
              `${nameAr(handover.createdByNameAr, handover.createdByName)} (${ar(ROLE_AR, handover.createdByRole)})`,
            ],
          ]}
        />
      </section>

      <section>
        <SectionTitle>حالة الأجهزة والأنظمة ({handover.deviceConditions.length})</SectionTitle>
        <PrintTable
          head={['الجهاز/النظام', 'الفئة', 'الموديل', 'الرقم التسلسلي', 'الكمية', 'الحالة', 'ملاحظات']}
          rows={handover.deviceConditions.map((device) => [
            <>
              {device.nameAr || `${device.name} (غير مترجم)`}
              {device.deactivated ? ' (معطّل)' : ''}
            </>,
            categoryAr(device.categoryAr, device.category),
            device.model || NOT_RECORDED,
            <span dir="ltr">{device.serialNumber || NOT_RECORDED}</span>,
            device.quantity ?? '—',
            device.condition ? ar(STATE_AR, device.condition) : 'لم تُحدد بعد',
            device.notes ?? '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle>مهام الصيانة</SectionTitle>
        <PrintTable
          head={['المهمة', 'تمت', 'ملاحظات']}
          rows={handover.maintenanceTasks.map((task) => [
            task.labelAr || `${task.label} (غير مترجم)`,
            task.done ? 'نعم' : 'لا',
            task.notes ?? '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle>فحوصات الأداء التشغيلي</SectionTitle>
        <PrintTable
          head={['الفحص', 'الحالة', 'ملاحظات']}
          rows={handover.operationalChecks.map((check) => [
            check.labelAr || `${check.label} (غير مترجم)`,
            ar(STATE_AR, check.state),
            check.notes ?? '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle>مؤشرات الأداء (مُبلَّغة ذاتيًا)</SectionTitle>
        <PrintTable
          head={['المؤشر', 'القيمة', 'الهدف', 'تحقق']}
          rows={handover.kpis.map((kpi) => [
            kpi.labelAr || `${kpi.label} (غير مترجم)`,
            <span className="tabular-nums">
              {kpi.value} {kpi.unit}
            </span>,
            kpi.targetAr || kpi.target,
            kpi.attained ? 'نعم' : 'لا',
          ])}
        />
        <p className="mt-2 text-xs font-bold text-slate-600">
          مصدر القياس: {handover.kpiSourceNote} · فترة القياس:{' '}
          <span className="tabular-nums">
            {handover.kpiPeriodStart} إلى {handover.kpiPeriodEnd}
          </span>{' '}
          · قيم مُبلَّغة ذاتيًا من الطرف المسلِّم.
        </p>
      </section>

      {handover.amendments && handover.amendments.length > 0 ? (
        <section>
          <SectionTitle>ملاحظات الإدارة</SectionTitle>
          <ul className="space-y-2">
            {handover.amendments.map((amendment, index) => (
              <li key={index} className="rounded-lg bg-slate-50 p-3 font-bold">
                {amendment.text}
                <span className="block text-xs text-slate-600">
                  {nameAr(amendment.authorNameAr, amendment.authorName)} (
                  {ar(ROLE_AR, amendment.authorRole)}) ·{' '}
                  <span className="tabular-nums">{stamp(amendment.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <StampBlock
        stamps={[
          {
            label: 'ختم الطرف المسلِّم',
            name: nameAr(handover.handingOver.nameAr, handover.handingOver.name),
            detail: handover.handingOver.role
              ? ar(ROLE_AR, handover.handingOver.role)
              : undefined,
          },
          {
            label: 'ختم الطرف المستلم',
            name:
              acceptance.mode === 'EXTERNAL_PAPER'
                ? `${nameAr(handover.receiving.nameAr, handover.receiving.name)} — توقيع ورقي — طرف خارجي`
                : nameAr(handover.receiving.nameAr, handover.receiving.name),
            detail: acceptance.acceptedAt
              ? `قبول بالحساب · ${stamp(acceptance.acceptedAt)}`
              : acceptance.mode === 'EXTERNAL_PAPER'
                ? 'التوقيع الورقي محفوظ خارج النظام'
                : 'لم يقبل بعد',
          },
          ...(handover.approval?.decision
            ? [
                {
                  label:
                    handover.approval.decision === 'APPROVED'
                      ? 'ختم الاعتماد'
                      : 'ختم الرفض',
                  name: nameAr(
                    handover.approval.approverNameAr,
                    handover.approval.approverName ?? '',
                  ),
                  detail: `${ar(ROLE_AR, handover.approval.approverRole)} · ${stamp(handover.approval.at)}${
                    handover.approval.rejectionReason
                      ? ` · سبب الرفض: ${handover.approval.rejectionReason}`
                      : ''
                  }`,
                },
              ]
            : [
                {
                  label: 'ختم الاعتماد',
                  name: 'بانتظار الاعتماد',
                  detail: 'المحضر غير معتمد بعد',
                },
              ]),
          ...(handover.withdrawn
            ? [
                {
                  label: 'سحب المحضر',
                  name: nameAr(handover.withdrawn.byNameAr, handover.withdrawn.byName),
                  detail: `${stamp(handover.withdrawn.at)}${
                    handover.withdrawn.reason ? ` · ${handover.withdrawn.reason}` : ''
                  }`,
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

export function ChecklistPrintHandoverPage() {
  const { id } = useParams();
  const actor = usePrintActor();
  const query = useQuery({
    queryKey: ['checklist', 'handover', id],
    queryFn: () => checklistHandoverApi.getHandover(id ?? ''),
    enabled: Boolean(id),
  });
  if (query.isLoading) return <PrintLoading />;
  if (query.error || !query.data) {
    return (
      <ErrorState
        title="تعذر تحميل المحضر للطباعة"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const handover = query.data.handover;
  return (
    <PrintShell
      title="محضر استلام وتسلم"
      recordNumber={handover.number}
      generatedByName={actor.generatedByName}
      generatedByRole={actor.generatedByRole}
      generatedAtIso={actor.generatedAtIso}
      backTo={`/checklist/handovers/${handover.id}`}
    >
      <HandoverPrintBody handover={handover} />
    </PrintShell>
  );
}

// ---------------------------------------------------------------------------
// Daily / weekly report print
// ---------------------------------------------------------------------------

function summaryRows(summary: ReportSlotSummary): Array<Array<ReactNode>> {
  return [
    [
      summary.expected,
      summary.done,
      summary.missed,
      summary.excused,
      summary.pending,
      summary.emergency,
      summary.late,
      summary.criticalFindings,
      `${summary.doneInDenominator}/${summary.denominator}`,
      summary.complianceLabel,
    ],
  ];
}

const SUMMARY_HEAD = [
  'المتوقع',
  'تمت',
  'فاتت',
  'معذورة',
  'في الانتظار',
  'تنفيذ طارئ',
  'متأخرة',
  'نتائج حرجة',
  'المنفذ/المقام',
  'الالتزام',
];

function FaultStatsPrint({
  faults,
}: {
  faults: DailyReport['faults'];
}) {
  return (
    <PrintTable
      head={['جديدة', 'أُغلقت فعليًا', 'مرفوضة', 'أُنشئت بالخطأ', 'تكرارات', 'لسه مفتوحة', 'متوسط الإغلاق (ساعة)']}
      rows={[
        [
          faults.raised,
          faults.closed,
          faults.rejected,
          faults.createdInError,
          faults.occurrencesAppended,
          faults.stillOpen,
          faults.averageClosureHours ?? '—',
        ],
      ]}
    />
  );
}

function AnnotationsPrint({
  annotations,
}: {
  annotations: NonNullable<DailyReport['annotations']>;
}) {
  if (annotations.length === 0) return null;
  return (
    <section>
      <SectionTitle>تعليقات الإدارة على الأرقام</SectionTitle>
      <ul className="space-y-2">
        {annotations.map((annotation, index) => (
          <li key={index} className="rounded-lg bg-slate-50 p-3 font-bold">
            {annotation.text}
            <span className="block text-xs text-slate-600">
              {nameAr(annotation.authorNameAr, annotation.authorName)} ·{' '}
              {annotation.submissionNumber} ·{' '}
              <span className="tabular-nums">{stamp(annotation.at)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DailyPrintBody({ report }: { report: DailyReport }) {
  return (
    <>
      <section>
        <FieldGrid
          fields={[
            ['تاريخ التقرير', <span className="tabular-nums">{report.date}</span>],
            [
              'المنطقة',
              report.areaCode ? ar(AREA_AR, report.areaCode) : 'المنطقتان',
            ],
            ['أُنشئ في', <span className="tabular-nums">{stamp(report.generatedAt)}</span>],
            [
              'حتى نهاية وردية',
              report.asOf ? <span className="tabular-nums">{stamp(report.asOf)}</span> : '—',
            ],
            [
              'قوائم تجريبية مستبعدة',
              <span className="tabular-nums">{report.seededSubmissions}</span>,
            ],
            [
              'تصحيحات معتمدة مطبقة',
              <span className="tabular-nums">{report.correctionsApplied}</span>,
            ],
          ]}
        />
        <p className="mt-2 text-xs font-bold text-slate-600">
          الالتزام = المنفذ ÷ الورديات المنتهية، من غير المعذورة والتجريبية وغير
          المتوقعة. المقام صفر يظهر «—».
        </p>
      </section>

      <section>
        <SectionTitle>الملخص العام</SectionTitle>
        <PrintTable head={SUMMARY_HEAD} rows={summaryRows(report.summary)} />
      </section>

      {report.areas.map((area) => (
        <section key={area.areaCode}>
          <SectionTitle>{area.areaLabelAr}</SectionTitle>
          <PrintTable head={SUMMARY_HEAD} rows={summaryRows(area.summary)} />
          <h3 className="print-section-title mb-1 mt-4 font-black">حالة القوائم بالوردية</h3>
          <PrintTable
            head={['القائمة', 'الوردية', 'الحالة', 'المنفذ', 'الفحص', 'الإرسال', 'علامات']}
            rows={area.slots.map((slot) => [
              slot.templateLabelAr,
              slot.shiftLabelAr,
              ar(EXPECTED_AR, slot.state),
              slot.submission
                ? nameAr(slot.submission.performerNameAr, slot.submission.performerName)
                : slot.excusedReason
                  ? `سبب الإعفاء: ${slot.excusedReason}`
                  : '—',
              slot.submission ? (
                <span className="tabular-nums">{stamp(slot.submission.inspectedAt)}</span>
              ) : (
                '—'
              ),
              slot.submission ? (
                <span className="tabular-nums">{stamp(slot.submission.submittedAt)}</span>
              ) : (
                '—'
              ),
              [
                slot.submission?.emergency ? 'تنفيذ طارئ من المدير' : null,
                slot.submission?.late ? 'متأخرة' : null,
                slot.submission?.submittedLate ? 'أُرسلت بعد الوردية' : null,
                slot.submission?.seeded ? 'بيانات تجريبية' : null,
                slot.submission?.voidReplacement ? 'استبدال بعد إلغاء' : null,
                slot.submission?.hasCorrections ? 'تم تطبيق تصحيح' : null,
                slot.submission && slot.submission.criticalCount > 0
                  ? `حرجة: ${slot.submission.criticalCount}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ') || '—',
            ])}
          />
          <h3 className="print-section-title mb-1 mt-4 font-black">
            حالة البنود: يعمل بكفاءة {area.itemStateSummary.OK} · يعمل جزئيًا{' '}
            {area.itemStateSummary.PARTIAL} · لا يعمل {area.itemStateSummary.DOWN}
          </h3>
          {area.readings.length > 0 ? (
            <PrintTable
              head={['القراءة', 'القائمة', 'القيمة', 'المدى المسموح', 'داخل المدى']}
              rows={area.readings.map((reading) => [
                reading.labelAr,
                reading.submissionNumber,
                <span className="tabular-nums">
                  {reading.value} {reading.unit}
                </span>,
                reading.allowedMin !== null && reading.allowedMax !== null
                  ? `${reading.allowedMin} – ${reading.allowedMax} ${reading.unit}`
                  : '—',
                reading.inRange ? 'نعم' : 'لا — خارج المدى',
              ])}
            />
          ) : null}
          {area.criticalFindings.length > 0 ? (
            <>
              <h3 className="print-section-title mb-1 mt-4 font-black">النتائج الحرجة</h3>
              <PrintTable
                head={['البند/القراءة', 'القائمة', 'الحالة/القيمة', 'ملاحظة']}
                rows={area.criticalFindings.map((finding) => [
                  finding.labelAr,
                  finding.submissionNumber,
                  finding.state
                    ? ar(STATE_AR, finding.state)
                    : `${finding.value ?? '—'} ${finding.unit ?? ''}`,
                  finding.note ?? '—',
                ])}
              />
            </>
          ) : null}
          <h3 className="print-section-title mb-1 mt-4 font-black">بلاغات الأعطال</h3>
          <FaultStatsPrint faults={area.faults} />
        </section>
      ))}

      {report.annotations ? <AnnotationsPrint annotations={report.annotations} /> : null}
      {report.corrections && report.corrections.length > 0 ? (
        <section>
          <SectionTitle>التصحيحات المعتمدة المطبقة</SectionTitle>
          <PrintTable
            head={['القائمة', 'الحقل', 'القيمة الأصلية', 'القيمة المصححة', 'تاريخ الاعتماد']}
            rows={report.corrections.map((correction) => [
              correction.submissionNumber,
              <span dir="ltr">{correction.fieldPath}</span>,
              String(correction.originalValue ?? '—'),
              String(correction.correctedValue ?? '—'),
              <span className="tabular-nums">{stamp(correction.at)}</span>,
            ])}
          />
        </section>
      ) : null}

      <StampBlock
        stamps={[
          {
            label: 'ختم منشئ التقرير',
            name: nameAr(report.generatedBy.nameAr, report.generatedBy.name),
            detail: `${ar(ROLE_AR, report.generatedBy.role)} · ${stamp(report.generatedAt)}`,
          },
        ]}
      />
    </>
  );
}

export function ChecklistPrintDailyPage() {
  const [params] = useSearchParams();
  const date = params.get('date') ?? undefined;
  const areaParam = params.get('areaCode');
  const areaCode =
    areaParam === 'DATA_CENTER' || areaParam === 'CCTV_ROOM'
      ? (areaParam as ChecklistAreaCode)
      : undefined;
  const query = useQuery({
    queryKey: ['checklist', 'report', 'daily', date, areaCode],
    queryFn: () => checklistReportApi.dailyReport({ date, areaCode }),
  });
  if (query.isLoading) return <PrintLoading />;
  if (query.error || !query.data) {
    return (
      <ErrorState
        title="تعذر تحميل التقرير اليومي للطباعة"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const report = query.data;
  return (
    <PrintShell
      title={`التقرير اليومي للقوائم — ${report.date}`}
      recordNumber={`DAILY-${report.date}${report.areaCode ? `-${report.areaCode}` : ''}`}
      generatedByName={nameAr(report.generatedBy.nameAr, report.generatedBy.name)}
      generatedByRole={report.generatedBy.role}
      generatedAtIso={report.generatedAt}
      backTo="/checklist/reports"
    >
      <DailyPrintBody report={report} />
    </PrintShell>
  );
}

function WeeklyPrintBody({ report }: { report: WeeklyReport }) {
  return (
    <>
      <section>
        <FieldGrid
          fields={[
            [
              'الأسبوع (السبت إلى الجمعة)',
              <span className="tabular-nums">
                {report.weekStart} إلى {report.weekEnd}
              </span>,
            ],
            ['أُنشئ في', <span className="tabular-nums">{stamp(report.generatedAt)}</span>],
            [
              'حتى نهاية وردية',
              report.asOf ? <span className="tabular-nums">{stamp(report.asOf)}</span> : '—',
            ],
            [
              'مستبعد تجريبي',
              `قوائم ${report.seededExcluded.submissions} · محاضر معتمدة ${report.seededExcluded.approvedHandovers}`,
            ],
            [
              'تصحيحات معتمدة مطبقة',
              <span className="tabular-nums">{report.correctionsApplied}</span>,
            ],
          ]}
        />
        <p className="mt-2 text-xs font-bold text-slate-600">
          الالتزام = المنفذ ÷ الورديات المنتهية، من غير المعذورة والتجريبية وغير
          المتوقعة. المقام صفر يظهر «—». الإغلاق الفعلي فقط يُحسب في متوسط زمن
          الإغلاق؛ الرفض و«أُنشئ بالخطأ» منفصلان.
        </p>
      </section>

      <section>
        <SectionTitle>الملخص العام</SectionTitle>
        <PrintTable head={SUMMARY_HEAD} rows={summaryRows(report.summary)} />
        <h3 className="print-section-title mb-1 mt-4 font-black">حسب المنطقة</h3>
        <PrintTable
          head={['المنطقة', ...SUMMARY_HEAD]}
          rows={report.areas.map((area) => [
            area.areaLabelAr,
            ...summaryRows(area.summary)[0]!,
          ])}
        />
      </section>

      <section>
        <SectionTitle>الالتزام يوم بيوم</SectionTitle>
        <PrintTable
          head={['التاريخ', ...SUMMARY_HEAD]}
          rows={report.byDay.map((day) => [
            <span className="tabular-nums">{day.serviceDate}</span>,
            ...summaryRows(day.summary)[0]!,
          ])}
        />
      </section>

      <section>
        <SectionTitle>أداء المهندسين (أعداد فقط)</SectionTitle>
        <PrintTable
          head={['المهندس', 'نفّذ', 'متأخرة', 'أُرسلت بعد الوردية', 'نتائج حرجة']}
          rows={report.perEngineer.map((engineer) => [
            nameAr(engineer.nameAr, engineer.name),
            engineer.performed,
            engineer.late,
            engineer.submittedLate,
            engineer.criticalFindings,
          ])}
        />
      </section>

      {report.recurring.length > 0 ? (
        <section>
          <SectionTitle>بنود متكررة جزئية/متوقفة (مدمجة لكل جهاز/يوم)</SectionTitle>
          <PrintTable
            head={['البند', 'المنطقة', 'أيام', 'مرات', 'أسوأ حالة', 'آخر ظهور']}
            rows={report.recurring.map((item) => [
              item.labelAr,
              ar(AREA_AR, item.areaCode),
              item.days,
              item.occurrences,
              ar(STATE_AR, item.worstState),
              <span className="tabular-nums">{item.lastSeenDate}</span>,
            ])}
          />
        </section>
      ) : null}

      {report.trends.length > 0 ? (
        <section>
          <SectionTitle>اتجاه الحرارة والرطوبة (قراءات الاستلام فقط)</SectionTitle>
          <PrintTable
            head={['القراءة', 'المنطقة', 'عدد', 'الأدنى', 'المتوسط', 'الأعلى', 'خارج المدى']}
            rows={report.trends.map((trend) => [
              trend.labelAr,
              ar(AREA_AR, trend.areaCode),
              trend.count,
              trend.min ?? '—',
              trend.average ?? '—',
              trend.max ?? '—',
              trend.outOfRange,
            ])}
          />
        </section>
      ) : null}
      {report.maintenanceTrends.length > 0 ? (
        <section>
          <SectionTitle>قراءات الصيانة اليومية (منفصلة، لا تُحسب مرتين)</SectionTitle>
          <PrintTable
            head={['القراءة', 'المنطقة', 'عدد', 'الأدنى', 'المتوسط', 'الأعلى', 'خارج المدى']}
            rows={report.maintenanceTrends.map((trend) => [
              trend.labelAr,
              ar(AREA_AR, trend.areaCode),
              trend.count,
              trend.min ?? '—',
              trend.average ?? '—',
              trend.max ?? '—',
              trend.outOfRange,
            ])}
          />
        </section>
      ) : null}

      <section>
        <SectionTitle>بلاغات الأعطال</SectionTitle>
        <FaultStatsPrint faults={report.faults} />
      </section>

      <section>
        <SectionTitle>مؤشرات المحاضر المعتمدة (مُبلَّغة ذاتيًا)</SectionTitle>
        {report.kpis.map((areaKpi) => (
          <div key={areaKpi.areaCode} className="mb-4">
            <h3 className="print-section-title mb-1 font-black">
              {ar(AREA_AR, areaKpi.areaCode)}
            </h3>
            {!areaKpi.handover ? (
              <p className="font-bold">مفيش محضر معتمد بيغطي الأسبوع ده للمنطقة دي.</p>
            ) : (
              <>
                <PrintTable
                  head={['المؤشر', 'القيمة', 'الهدف', 'تحقق']}
                  rows={areaKpi.values.map((kpi) => [
                    kpi.labelAr,
                    <span className="tabular-nums">
                      {kpi.value} {kpi.unit}
                    </span>,
                    kpi.targetAr || kpi.target,
                    kpi.attained ? 'نعم' : 'لا',
                  ])}
                />
                <p className="mt-1 text-xs font-bold text-slate-600">
                  المصدر: {areaKpi.handover.kpiSourceNote} · الفترة{' '}
                  <span className="tabular-nums">
                    {areaKpi.handover.kpiPeriodStart} إلى {areaKpi.handover.kpiPeriodEnd}
                  </span>{' '}
                  · محضر {areaKpi.handover.number} · قيم مُبلَّغة ذاتيًا.
                </p>
              </>
            )}
          </div>
        ))}
      </section>

      <AnnotationsPrint annotations={report.annotations} />
      {report.corrections.length > 0 ? (
        <section>
          <SectionTitle>التصحيحات المعتمدة المطبقة</SectionTitle>
          <PrintTable
            head={['القائمة', 'الحقل', 'القيمة الأصلية', 'القيمة المصححة', 'تاريخ الاعتماد']}
            rows={report.corrections.map((correction) => [
              correction.submissionNumber,
              <span dir="ltr">{correction.fieldPath}</span>,
              String(correction.originalValue ?? '—'),
              String(correction.correctedValue ?? '—'),
              <span className="tabular-nums">{stamp(correction.at)}</span>,
            ])}
          />
        </section>
      ) : null}

      <StampBlock
        stamps={[
          {
            label: 'ختم منشئ التقرير',
            name: nameAr(report.generatedBy.nameAr, report.generatedBy.name),
            detail: `${ar(ROLE_AR, report.generatedBy.role)} · ${stamp(report.generatedAt)}`,
          },
        ]}
      />
    </>
  );
}

export function ChecklistPrintWeeklyPage() {
  const [params] = useSearchParams();
  const weekStart = params.get('weekStart') ?? undefined;
  const query = useQuery({
    queryKey: ['checklist', 'report', 'weekly', weekStart],
    queryFn: () => checklistReportApi.weeklyReport({ weekStart }),
  });
  if (query.isLoading) return <PrintLoading />;
  if (query.error || !query.data) {
    return (
      <ErrorState
        title="تعذر تحميل التقرير الأسبوعي للطباعة"
        message={getErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const report = query.data;
  return (
    <PrintShell
      title={`التقرير الأسبوعي للقوائم — ${report.weekStart} إلى ${report.weekEnd}`}
      recordNumber={`WEEKLY-${report.weekStart}`}
      generatedByName={nameAr(report.generatedBy.nameAr, report.generatedBy.name)}
      generatedByRole={report.generatedBy.role}
      generatedAtIso={report.generatedAt}
      backTo="/checklist/reports"
    >
      <WeeklyPrintBody report={report} />
    </PrintShell>
  );
}
