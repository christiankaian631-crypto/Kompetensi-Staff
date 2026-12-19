export type StaffRole =
  | 'Restaurant Manager'
  | 'Restaurant Supervisor'
  | 'Restaurant Captain'
  | 'Cashier'
  | 'Greeter'
  | 'Checker'
  | 'Server';

export type OutletName =
  | 'SH Kemang'
  | 'SH Cipete'
  | 'SH Lebak Bulus'
  | 'SH SMB'
  | 'SH Alsut'
  | 'SH Bintaro'
  | 'SH The Barn'
  | 'SH LB Bulus';

export type SosExamSelection =
  | 'SOS'
  | 'A'
  | 'B'
  | 'C'
  | 'D'
  | 'E'
  | 'F'
  | 'G'
  | 'H'
  | 'I'
  | 'J'
  | 'K'
  | 'L';

export type ExamCategory =
  | 'Full Competency'
  | 'Plat Calibrasi'
  | 'Productions Knowledge'
  | 'Product Knowledge'
  | 'Promotion'
  | 'New Productions Development'
  | 'Enchancment Menu'
  | 'Kategori Khusus'
  | 'SOS General Service'
  | 'SOS - Bab A'
  | 'SOS - Bab B'
  | 'SOS - Bab C'
  | 'SOS - Bab D'
  | 'SOS - Bab E'
  | 'SOS - Bab F'
  | 'SOS - Bab G'
  | 'SOS - Bab H'
  | 'SOS - Bab I'
  | 'SOS - Bab J'
  | 'SOS - Bab K'
  | 'SOS - Bab L';

export type CompetencyStatus = 'Lulus' | 'Perlu Kalibrasi' | 'Tidak Lulus';

export type ReviewStatus = 'Pending Review' | 'Verified' | 'Remedial Required';

export interface StaffProfile {
  uid: string;
  fullName: string;
  email: string;
  staffRole: StaffRole;
  outlet: OutletName;
  employeeCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamAttempt {
  id: string;
  userId: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  examCategory: ExamCategory;
  platCalibrasiScore: number;
  productionsScore: number;
  calibrationSimScore: number;
  totalScore: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  status: CompetencyStatus;
  reviewStatus: ReviewStatus;
  managerNote?: string;
  reviewedBy?: string;
  wrongTopics: string[];
  examDate?: string;
  kategori?: string;
  createdAtMs?: number;
  createdAt?: { toDate: () => Date } | null;
  updatedAt?: { toDate: () => Date } | null;
}

export interface EssayAnalysisResult {
  id: string;
  accuracyScore: number;
  verdict: 'Sangat Tepat' | 'Tepat' | 'Perlu Dilengkapi' | 'Kurang Tepat';
  matchedPoints: string[];
  missingPoints: string[];
  analysis: string;
}

export interface QuestionItem {
  id: string;
  category: 'Plat Calibrasi' | 'Productions Knowledge' | 'SOS General Service';
  kategori?: string;
  type?: 'mc' | 'essay';
  topic: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  referenceText?: string;
  targetRole: 'All' | StaffRole;
  isCustom?: boolean;
  isActive?: boolean;
  createdBy?: string;
}

export interface CalibrationScenario {
  id: string;
  dishName: string;
  cutSpec: string;
  donenessLabel: string;
  instructions: string;
  targetTempC: number;
  tempToleranceC: number;
  targetWeightG: number;
  weightToleranceG: number;
  targetSauceMl: number;
  sauceToleranceMl: number;
  targetRestMin: number;
  restToleranceMin: number;
  expectedProteinZone: '6 o’clock' | '12 o’clock' | '3 o’clock' | '9 o’clock';
  rationale: string;
}

export const OUTLETS: OutletName[] = [
  'SH Kemang',
  'SH Cipete',
  'SH Lebak Bulus',
  'SH SMB',
  'SH Alsut',
  'SH Bintaro',
  'SH The Barn',
  'SH LB Bulus',
];

export const STAFF_ROLES: StaffRole[] = [
  'Restaurant Manager',
  'Restaurant Supervisor',
  'Restaurant Captain',
  'Cashier',
  'Greeter',
  'Checker',
  'Server',
];

export const JABATAN_VALID: readonly StaffRole[] = STAFF_ROLES;

export function isValidJabatan(role: unknown): role is StaffRole {
  return typeof role === 'string' && (STAFF_ROLES as readonly string[]).includes(role);
}

export function normalizeValidRole(role: unknown): StaffRole {
  return isValidJabatan(role) ? role : 'Server';
}

export interface ManPowerRecord {
  id: string;
  fullName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  isActive: boolean;
  createdBy: string;
}

export type SharedExamStatus = 'Aktif' | 'Selesai';

export interface SharedExamLink {
  id: string;
  createdBy: string;
  creatorName: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  examDate: string;
  sosSelection: string;
  kategoriId: string;
  examCategory: ExamCategory;
  questions: QuestionItem[];
  questionCount: number;
  durationMinutes?: number;
  status: SharedExamStatus;
  completedByUid?: string;
  completedScore?: number;
  createdAt?: { toDate: () => Date } | null;
  updatedAt?: { toDate: () => Date } | null;
}
