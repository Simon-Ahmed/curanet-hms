import type { OnboardingConfiguration } from '../lib/onboarding/types';

export interface PatientRecord {
  id: string;
  mrn: string;
  fullName: string;
  sex: 'Female' | 'Male';
  age: number;
  phone: string;
  department: string;
  branchId: string;
  status: 'Active' | 'Admitted' | 'Discharged';
  registeredAt: string;
}

export interface AppointmentRecord {
  id: string;
  patientName: string;
  mrn: string;
  department: string;
  provider: string;
  time: string;
  branchId: string;
  queueStatus: 'Waiting' | 'Triage' | 'In Care' | 'Completed';
}

export interface LabOrder {
  id: string;
  patientName: string;
  mrn: string;
  section: string;
  test: string;
  priority: 'Routine' | 'Urgent' | 'STAT';
  status: 'Ordered' | 'Processing' | 'Released';
  result?: string;
}

export interface ImagingOrder {
  id: string;
  patientName: string;
  mrn: string;
  modality: string;
  study: string;
  status: 'Scheduled' | 'In Progress' | 'Reported';
  report?: string;
}

export interface PrescriptionRecord {
  id: string;
  patientName: string;
  mrn: string;
  medication: string;
  dosage: string;
  location: string;
  controlled: boolean;
  status: 'Pending' | 'Dispensed';
}

export interface StockItem {
  id: string;
  name: string;
  category: string;
  batch: string;
  expiry: string;
  qty: number;
  reorderLevel: number;
  unit: string;
}

export interface InvoiceRecord {
  id: string;
  patientName: string;
  mrn: string;
  description: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  method: string;
  status: 'Pending' | 'Paid' | 'Discount Pending';
  createdAt: string;
}

export interface StaffMember {
  id: string;
  fullName: string;
  email: string;
  roleId: string;
  department: string;
  branchId: string;
  status: 'Active' | 'Invited';
}

export interface ApprovalRequest {
  id: string;
  workflowId: string;
  title: string;
  amount: number;
  note: string;
  requestedByRoleId: string;
  stage: 'pending_review' | 'pending_approval' | 'approved' | 'rejected';
  createdAt: string;
  history: string[];
}

export interface WardBedNote {
  wardId: string;
  occupied: number;
  notes: string;
}

export interface HmsStoreData {
  patients: PatientRecord[];
  appointments: AppointmentRecord[];
  labOrders: LabOrder[];
  imagingOrders: ImagingOrder[];
  prescriptions: PrescriptionRecord[];
  stock: StockItem[];
  invoices: InvoiceRecord[];
  staff: StaffMember[];
  approvals: ApprovalRequest[];
  wardOccupancy: Record<string, number>;
}

function keyFor(hospitalId: string) {
  return `curanet:hms:data:v1:${hospitalId}`;
}

function seedData(config: OnboardingConfiguration): HmsStoreData {
  const labSections = config.services?.details?.laboratory?.sections ?? ['Haematology', 'Chemistry'];
  const modalities = config.services?.details?.imaging?.modalities ?? ['X-ray', 'Ultrasound'];
  const pharmLocations = config.services?.details?.pharmacy?.locations ?? ['Main Pharmacy'];
  const wards = config.services?.details?.inpatient?.wards ?? [];
  const wardOccupancy: Record<string, number> = {};
  wards.forEach((w, idx) => {
    const beds = Number(w.beds) || 0;
    wardOccupancy[w.id] = beds > 0 ? Math.min(beds, Math.max(1, Math.round(beds * (0.45 + (idx % 3) * 0.15)))) : 0;
  });

  return {
    patients: [],
    appointments: [],
    labOrders: [
      { id: 'LAB-401', patientName: 'Abebe Bekele', mrn: 'MRN-10021', section: labSections[0] ?? 'Haematology', test: 'Complete Blood Count (CBC)', priority: 'Routine', status: 'Processing' },
      { id: 'LAB-402', patientName: 'Meron Tadesse', mrn: 'MRN-10022', section: labSections[1] ?? labSections[0] ?? 'Chemistry', test: 'Blood Glucose (FBS)', priority: 'Urgent', status: 'Ordered' },
    ],
    imagingOrders: [
      { id: 'IMG-201', patientName: 'Dawit Girma', mrn: 'MRN-10023', modality: modalities[0] ?? 'X-ray', study: 'Chest X-Ray (PA)', status: 'Scheduled' },
      { id: 'IMG-202', patientName: 'Meron Tadesse', mrn: 'MRN-10022', modality: modalities[1] ?? modalities[0] ?? 'Ultrasound', study: 'Abdominal Ultrasound', status: 'In Progress' },
    ],
    prescriptions: [
      { id: 'RX-301', patientName: 'Abebe Bekele', mrn: 'MRN-10021', medication: 'Amoxicillin 500mg', dosage: '1 cap TID × 7 days', location: pharmLocations[0] ?? 'Main Pharmacy', controlled: false, status: 'Pending' },
      { id: 'RX-302', patientName: 'Meron Tadesse', mrn: 'MRN-10022', medication: 'Morphine 10mg IV', dosage: 'As directed (PRN)', location: pharmLocations[0] ?? 'Main Pharmacy', controlled: true, status: 'Pending' },
    ],
    stock: [
      { id: 'STK-1', name: 'Amoxicillin 500mg Capsules', category: 'Antibiotic', batch: 'B26-041', expiry: '2027-08', qty: 420, reorderLevel: 150, unit: 'caps' },
      { id: 'STK-2', name: 'Normal Saline 0.9% (1L)', category: 'IV Fluids', batch: 'B26-019', expiry: '2027-03', qty: 65, reorderLevel: 80, unit: 'bags' },
      { id: 'STK-3', name: 'Surgical Gloves (Medium)', category: 'Consumables', batch: 'B26-112', expiry: '2028-01', qty: 300, reorderLevel: 100, unit: 'pairs' },
    ],
    invoices: [],
    staff: [],
    approvals: [],
    wardOccupancy,
  };
}

export function loadHmsStore(hospitalId: string, config: OnboardingConfiguration): HmsStoreData {
  try {
    const raw = window.localStorage.getItem(keyFor(hospitalId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<HmsStoreData>;
      const seeded = seedData(config);
      // Clear legacy local patients/appointments/invoices/approvals — now live in Supabase!
      return {
        ...seeded,
        ...parsed,
        patients: [],
        appointments: [],
        invoices: [],
        approvals: [],
      };
    }
  } catch {
    // fall through to seed
  }
  const initial = seedData(config);
  saveHmsStore(hospitalId, initial);
  return initial;
}

export function saveHmsStore(hospitalId: string, data: HmsStoreData): void {
  try {
    window.localStorage.setItem(keyFor(hospitalId), JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}
