import mongoose from 'mongoose';
import {
  DEMO_ACCOUNTS,
  ROLES,
  type MaintenanceCategory,
  type Role,
  type TechnicianAvailability,
} from '../config/constants';
import { env } from '../config/env';
import { hashPassword } from '../modules/auth/auth.service';
import { User } from '../modules/auth/user.model';
import { Location } from '../modules/locations/location.model';
import { MaintenanceRequest } from '../modules/maintenance/requests/maintenanceRequest.model';
import { WorkOrder } from '../modules/maintenance/work-orders/workOrder.model';
import { PreventivePlan } from '../modules/preventive/preventivePlan.model';
import { ServiceFeedback } from '../modules/maintenance/feedback/serviceFeedback.model';
import { AiInsightCache } from '../modules/ai/aiInsightCache.model';
import { ChecklistArea } from '../modules/checklist/area.model';
import { ChecklistDevice } from '../modules/checklist/device.model';
import { ChecklistExcusedSlot } from '../modules/checklist/excused-slot.model';
import { FaultReport } from '../modules/checklist/fault.model';
import { ChecklistSubmission } from '../modules/checklist/submission.model';
import { ChecklistCorrectionRequest } from '../modules/checklist/correction.model';
import { ChecklistOverdueAcknowledgement } from '../modules/checklist/overdue-ack.model';
import { HandoverRecord } from '../modules/checklist/handover.model';
import { Counter } from '../shared/models/Counter.model';
import { COUNTER_PREFIXES } from '../shared/services/counter.service';
import { Notification } from '../shared/models/Notification.model';
import { ActivityLog } from '../shared/models/ActivityLog.model';
import { seedDemoData, type DemoDataCounts } from './demoData';
import {
  seedChecklistDemoData,
  type ChecklistDemoCounts,
} from './checklistDemoData';

export const SEED_PASSWORD = 'CampusCare#2026';

interface SeedUser {
  name: string;
  nameAr?: string;
  email: string;
  role: Role;
  department: string;
  departmentAr?: string;
  contactPhone?: string;
  specializations?: MaintenanceCategory[];
  skills?: string[];
  skillsAr?: string[];
  availability?: TechnicianAvailability;
}

interface SeedReport {
  accounts: number;
  technicians: number;
  locations: number;
  buildings: number;
  demo?: DemoDataCounts;
  checklist?: ChecklistDemoCounts;
}

interface SeedOptions {
  silent?: boolean;
  /**
   * Adds the full Day 6 demo dataset. Defaults to true outside tests so the
   * earlier phase suites, which assume an otherwise empty workflow, keep a
   * minimal foundation.
   */
  fullDemoData?: boolean;
}

interface IndexableModel {
  createIndexes(): Promise<unknown>;
}

const ALL_MODELS: IndexableModel[] = [
  Counter,
  User,
  Location,
  MaintenanceRequest,
  WorkOrder,
  PreventivePlan,
  ServiceFeedback,
  Notification,
  ActivityLog,
  AiInsightCache,
  // Checklist models landed so far (spec 003): indexes — including the
  // unique duplicate-slot index — recreate after the seed drop.
  ChecklistArea,
  ChecklistDevice,
  ChecklistSubmission,
  ChecklistExcusedSlot,
  FaultReport,
  ChecklistCorrectionRequest,
  ChecklistOverdueAcknowledgement,
  HandoverRecord,
];

// One demo account per role (five since spec 003 added ENGINEER); the
// second demo engineer joins only with the full demo dataset (T060).
const SEEDED_ROLES = ROLES;

const TECHNICIANS: SeedUser[] = [
  {
    name: DEMO_ACCOUNTS.TECHNICIAN.name,
    nameAr: DEMO_ACCOUNTS.TECHNICIAN.nameAr,
    email: DEMO_ACCOUNTS.TECHNICIAN.email,
    role: 'TECHNICIAN',
    department: DEMO_ACCOUNTS.TECHNICIAN.department,
    departmentAr: DEMO_ACCOUNTS.TECHNICIAN.departmentAr,
    contactPhone: '+20 100 555 0142',
    specializations: ['Electrical', 'Air Conditioning'],
    skills: ['Electrical wiring', 'Distribution boards', 'Power diagnostics'],
    skillsAr: ['التمديدات الكهربائية', 'لوحات التوزيع الكهربائية', 'تشخيص أعطال الطاقة'],
    availability: 'AVAILABLE',
  },
  {
    name: 'Mohamed El-Gohary',
    nameAr: 'محمد الجوهري',
    email: 'm.elgohary@mansnu.edu.eg',
    role: 'TECHNICIAN',
    department: 'Engineering Affairs & Maintenance Department',
    departmentAr: 'الإدارة العامة للشئون الهندسية والصيانة',
    contactPhone: '+20 100 555 0188',
    specializations: ['Plumbing', 'General Maintenance'],
    skills: ['Water networks', 'Sanitation maintenance', 'Leak detection'],
    skillsAr: ['شبكات المياه', 'صيانة الصرف الصحي', 'كشف التسريبات'],
    availability: 'AVAILABLE',
  },
  {
    name: 'Karim El-Tantawy',
    nameAr: 'كريم الطنطاوي',
    email: 'k.eltantawy@mansnu.edu.eg',
    role: 'TECHNICIAN',
    department: 'Information Technology & Digital Transformation Unit',
    departmentAr: 'وحدة تكنولوجيا المعلومات والتحول الرقمي',
    contactPhone: '+20 100 555 0164',
    specializations: ['Hardware', 'Network', 'Software'],
    skills: ['Lab PC maintenance', 'Fiber & LAN cabling', 'Access point configuration'],
    skillsAr: ['صيانة حواسيب المعامل', 'كابلات الألياف والشبكات المحلية', 'إعداد نقاط الوصول اللاسلكية'],
    availability: 'BUSY',
  },
  {
    name: 'Ibrahim Abdel-Fattah',
    nameAr: 'إبراهيم عبد الفتاح',
    email: 'i.abdelfattah@mansnu.edu.eg',
    role: 'TECHNICIAN',
    department: 'Engineering Affairs & Maintenance Department',
    departmentAr: 'الإدارة العامة للشئون الهندسية والصيانة',
    contactPhone: '+20 100 555 0127',
    specializations: ['Air Conditioning', 'General Maintenance'],
    skills: ['Central HVAC servicing', 'Chiller maintenance', 'Air handling units'],
    skillsAr: ['صيانة التكييف المركزي', 'صيانة المبردات المركزية (Chillers)', 'وحدات مناولة الهواء'],
    availability: 'AVAILABLE',
  },
  {
    name: 'Sameh Radwan',
    nameAr: 'سامح رضوان',
    email: 's.radwan@mansnu.edu.eg',
    role: 'TECHNICIAN',
    department: 'General Services & Facilities Management',
    departmentAr: 'إدارة الشئون الإدارية والخدمات الداخلية',
    contactPhone: '+20 100 555 0196',
    specializations: ['Furniture', 'General Maintenance'],
    skills: ['Lecture hall seating repair', 'Carpentry', 'Door & lock hardware'],
    skillsAr: ['إصلاح مقاعد المدرجات', 'أعمال النجارة والأثاث', 'صيانة الأبواب والأقفال'],
    availability: 'OFF_DUTY',
  },
];

interface RoomTemplate {
  suffix: string;
  en: (code: string) => string;
  ar: (code: string) => string;
  type: 'ROOM' | 'LAB' | 'OTHER';
}

const CORE_BUILDINGS: ReadonlyArray<{
  name: string;
  nameAr: string;
  floors: number;
  description: string;
  descriptionAr: string;
  rooms: readonly [RoomTemplate, RoomTemplate, RoomTemplate];
}> = [
  {
    name: 'Administration & Central Library Building',
    nameAr: 'مبنى إدارة الجامعة والمكتبة المركزية',
    floors: 4,
    description: 'Executive offices, main auditorium, student affairs, and the Central Library',
    descriptionAr: 'المكاتب التنفيذية، القاعة الكبرى، شئون الطلاب، والمكتبة المركزية',
    rooms: [
      {
        suffix: '01',
        en: (code) => (code === 'G01' ? `Student Affairs Hall ${code}` : `Central Library Hall ${code}`),
        ar: (code) => (code === 'G01' ? `قاعة شئون الطلاب ${code}` : `قاعة المكتبة المركزية ${code}`),
        type: 'ROOM',
      },
      {
        suffix: '02',
        en: (code) => (code === 'G02' ? `Main Auditorium ${code}` : `Reading & Research Room ${code}`),
        ar: (code) => (code === 'G02' ? `القاعة الكبرى ${code}` : `قاعة المطالعة والبحث ${code}`),
        type: 'ROOM',
      },
      {
        suffix: '05',
        en: (code) => `Administrative Office ${code}`,
        ar: (code) => `مكتب إداري ${code}`,
        type: 'ROOM',
      },
    ],
  },
  {
    name: 'Engineering & Technological Complex A & B',
    nameAr: 'مجمع الكليات الهندسية والتكنولوجية',
    floors: 5,
    description: 'Engineering, Mechatronics, Computer Engineering, and Artificial Intelligence labs',
    descriptionAr: 'معامل ومدرجات كلية الهندسة والميكاترونكس وهندسة الحاسبات والذكاء الاصطناعي',
    rooms: [
      {
        suffix: '01',
        en: (code) => `Lecture Hall ${code}`,
        ar: (code) => `مدرج ${code}`,
        type: 'ROOM',
      },
      {
        suffix: '04',
        en: (code) => `Mechatronics & AI Lab ${code}`,
        ar: (code) => `معمل ميكاترونكس وذكاء اصطناعي ${code}`,
        type: 'LAB',
      },
      {
        suffix: '05',
        en: (code) => `Drawing Studio ${code}`,
        ar: (code) => `صالة رسم ${code}`,
        type: 'ROOM',
      },
    ],
  },
  {
    name: 'Medical Sector Complex A & B',
    nameAr: 'مجمع الكليات الطبية',
    floors: 4,
    description: 'Faculties of Medicine, Dentistry (including dental clinics), Pharmacy, and Nursing',
    descriptionAr: 'كليات الطب والجراحة، طب الفم والأسنان (بما يشمل العيادات)، الصيدلة، والتمريض',
    rooms: [
      {
        suffix: '01',
        en: (code) => `Medical Lecture Hall ${code}`,
        ar: (code) => `مدرج طبي ${code}`,
        type: 'ROOM',
      },
      {
        suffix: '02',
        en: (code) => `Dental Clinic ${code}`,
        ar: (code) => `عيادة أسنان ${code}`,
        type: 'LAB',
      },
      {
        suffix: '04',
        en: (code) => `Clinical Skills Lab ${code}`,
        ar: (code) => `معمل المهارات الإكلينيكية ${code}`,
        type: 'LAB',
      },
    ],
  },
  {
    name: 'Humanities & Business Building',
    nameAr: 'مبنى العلوم الإنسانية والاقتصاد وإدارة الأعمال',
    floors: 4,
    description: 'Lecture halls and seminar rooms for business, economics, and administrative sciences',
    descriptionAr: 'مدرجات وقاعات سيمينار لكلية الاقتصاد وإدارة الأعمال والعلوم الإنسانية',
    rooms: [
      {
        suffix: '01',
        en: (code) => `Lecture Hall ${code}`,
        ar: (code) => `مدرج ${code}`,
        type: 'ROOM',
      },
      {
        suffix: '03',
        en: (code) => `Seminar Room ${code}`,
        ar: (code) => `قاعة سيمينار ${code}`,
        type: 'ROOM',
      },
      {
        suffix: '06',
        en: (code) => `Business Simulation Lab ${code}`,
        ar: (code) => `معمل محاكاة الأعمال ${code}`,
        type: 'LAB',
      },
    ],
  },
];

const FLOOR_LABELS_AR = [
  'الطابق الأرضي',
  'الطابق الأول',
  'الطابق الثاني',
  'الطابق الثالث',
  'الطابق الرابع',
] as const;

function buildSeedUsers(): SeedUser[] {
  const demoUsers: SeedUser[] = SEEDED_ROLES.map((role) => {
    const account = DEMO_ACCOUNTS[role];
    return {
      name: account.name,
      nameAr: account.nameAr,
      email: account.email,
      role,
      department: account.department,
      departmentAr: account.departmentAr,
      contactPhone: '+20 100 555 0100',
    };
  }).filter((user) => user.role !== 'TECHNICIAN');

  return [...demoUsers, ...TECHNICIANS];
}

function buildLocations(): Array<{
  buildingName: string;
  buildingNameAr: string;
  floor: string;
  floorAr: string;
  room: string;
  roomAr: string;
  locationType: 'ROOM' | 'LAB' | 'OTHER';
  description: string;
  descriptionAr: string;
  isActive: boolean;
}> {
  return CORE_BUILDINGS.flatMap((building) =>
    Array.from({ length: building.floors }, (_, floorIndex) => {
      const floorLabel = floorIndex === 0 ? 'Ground Floor' : `Floor ${floorIndex}`;
      const floorLabelAr = FLOOR_LABELS_AR[floorIndex] ?? `الطابق ${floorIndex}`;
      const prefix = floorIndex === 0 ? 'G' : `${floorIndex}`;
      return building.rooms.map((roomSpec) => {
        const roomCode = `${prefix}${roomSpec.suffix}`;
        const roomEn = roomSpec.en(roomCode);
        const roomAr = roomSpec.ar(roomCode);
        return {
          buildingName: building.name,
          buildingNameAr: building.nameAr,
          floor: floorLabel,
          floorAr: floorLabelAr,
          room: roomEn,
          roomAr,
          locationType: roomSpec.type,
          description: `${building.description} — ${floorLabel}, ${roomEn}`,
          descriptionAr: `${building.descriptionAr} — ${floorLabelAr}، ${roomAr}`,
          isActive: true,
        };
      });
    }).flat(),
  );
}

/**
 * Wipes the configured database and recreates the demo foundation: one account
 * per maintenance role, five technicians, four buildings with rooms, and
 * (unless running under NODE_ENV=test without an explicit override) the full
 * Day 6 workflow, preventive, notification, log and insight dataset.
 */
export async function seedDatabase(options: SeedOptions = {}): Promise<SeedReport> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The seed script refuses to run when NODE_ENV=production');
  }

  const ownsConnection = mongoose.connection.readyState === 0;
  if (ownsConnection) {
    await mongoose.connect(env.MONGODB_URI);
  }

  try {
    await mongoose.connection.dropDatabase();

    // Recreate every collection and index explicitly after the drop.
    for (const model of ALL_MODELS) {
      await model.createIndexes();
    }

    // Counter has no secondary indexes, so initialise it explicitly to keep all
    // 10 collections present immediately after seeding.
    await Counter.insertMany(COUNTER_PREFIXES.map((_id) => ({ _id, seq: 0 })));

    const passwordHash = await hashPassword(SEED_PASSWORD);
    const seedUsers = buildSeedUsers();

    await User.insertMany(
      seedUsers.map((user) => ({
        ...user,
        passwordHash,
        isActive: true,
        specializations: user.specializations ?? [],
        skills: user.skills ?? [],
        skillsAr: user.skillsAr ?? [],
      })),
    );

    const locations = buildLocations();
    await Location.insertMany(locations);

    const includeDemoData = options.fullDemoData ?? process.env.NODE_ENV !== 'test';
    const demo = includeDemoData ? await seedDemoData(passwordHash) : undefined;
    // Spec 003 T060: checklist demo data rides the same full-demo flag so
    // the minimal test foundation (one demo engineer, no areas/devices or
    // sample checks) is unchanged for suites that assume it.
    const checklist = includeDemoData
      ? await seedChecklistDemoData(passwordHash)
      : undefined;
    const accountCount = await User.countDocuments({});
    const technicianCount = await User.countDocuments({ role: 'TECHNICIAN' });
    const locationCount = await Location.countDocuments({});
    const buildingNames = await Location.distinct('buildingName');

    const report: SeedReport = {
      accounts: accountCount,
      technicians: technicianCount,
      locations: locationCount,
      buildings: buildingNames.length,
      demo,
      checklist,
    };

    if (!options.silent) {
      console.log('\nCampusCare seed complete');
      console.log('------------------------');
      console.log(`Accounts:    ${report.accounts}`);
      console.log(`Technicians: ${report.technicians}`);
      console.log(`Buildings:   ${report.buildings}`);
      console.log(`Locations:   ${report.locations}`);
      if (report.demo) {
        console.log(`Requests:    ${report.demo.requests}`);
        console.log(`Work orders: ${report.demo.workOrders}`);
        console.log(`Plans:       ${report.demo.preventivePlans}`);
        console.log(`Logs:        ${report.demo.activityLogs}`);
      }
      if (report.checklist) {
        console.log(
          `Checklist:   ${report.checklist.submissions} seeded checks ` +
            `(${report.checklist.todaySubmissions} today), ` +
            `${report.checklist.faults} faults (${report.checklist.openFaults} open), ` +
            `${report.checklist.handovers} handovers ` +
            `(${report.checklist.pendingHandovers} pending), ` +
            `${report.checklist.engineers} demo engineers, ` +
            `module start ${report.checklist.moduleStartDate}`,
        );
      }
      console.log(`\nDemo password: ${SEED_PASSWORD}\n`);
      console.log('Demo accounts:');
      for (const role of SEEDED_ROLES) {
        const account = DEMO_ACCOUNTS[role];
        console.log(`  ${role.padEnd(20)} ${account.email.padEnd(28)} ${account.name} (${account.nameAr})`);
      }
      console.log('');
    }

    return report;
  } finally {
    if (ownsConnection) {
      await mongoose.disconnect();
    }
  }
}

if (require.main === module) {
  void seedDatabase()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      console.error('[campuscare] seed failed', error);
      process.exit(1);
    });
}
