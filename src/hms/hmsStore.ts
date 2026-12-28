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
  const branches = config.organization?.branches ?? [];
  const mainBranchId = branches[0]?.id ?? 'main';
  const depts = config.organization?.departments ?? [];
  const firstDept = depts[0]?.name ?? 'General Medicine';
  const secondDept = depts[1]?.name ?? firstDept;
  const labSections = config.services?.details?.laboratory?.sections ?? ['Haematology', 'Chemistry'];
  const modalities = config.services?.details?.imaging?.modalities ?? ['X-ray', 'Ultrasound'];
  const pharmLocations = config.services?.details?.pharmacy?.locations ?? ['Main Pharmacy'];
  const wards = config.services?.details?.inpatient?.wards ?? [];
  const wardOccupancy: Record<string, number> = {};
  wards.forEach((w, idx) => {
    const beds = Number(w.beds) || 0;
    wardOccupancy[w.id] = beds > 0 ? Math.min(beds, Math.max(1, Math.round(beds * (0.45 + (idx % 3) * 0.15)))) : 0;
  });

  const adminName = config.workforce?.initialAdmin?.name || 'Hospital Administrator';
  const adminEmail = config.workforce?.initialAdmin?.email || 'admin@hospital.et';
  const taxRate = config.finance?.taxEnabled ? Number(config.finance.taxRate) || 0 : 0;
  const pm = config.finance?.paymentMethods?.[0] ?? 'cash';

  const mkInvoice = (id: string, patientName: string, mrn: string, description: string, subtotal: number, status: InvoiceRecord['status']): InvoiceRecord => {
    const tax = Math.round((subtotal * taxRate) / 100);
    return {
      id,
      patientName,
      mrn,
      description,
      subtotal,
      tax,
      discount: 0,
      total: subtotal + tax,
      method: pm,
      status,
      createdAt: new Date().toISOString(),
    };
  };

  return {
    patients: [
      { id: 'pt-1', mrn: 'MRN-10021', fullName: 'Abebe Bekele', sex: 'Male', age: 42, phone: '+251 911 234 567', department: firstDept, branchId: mainBranchId, status: 'Active', registeredAt: '2026-12-28T07:30:00Z' },
      { id: 'pt-2', mrn: 'MRN-10022', fullName: 'Meron Tadesse', sex: 'Female', age: 29, phone: '+251 912 345 678', department: secondDept, branchId: mainBranchId, status: 'Admitted', registeredAt: '2026-12-28T08:15:00Z' },
      { id: 'pt-3', mrn: 'MRN-10023', fullName: 'Dawit Girma', sex: 'Male', age: 54, phone: '+251 913 456 789', department: firstDept, branchId: mainBranchId, status: 'Active', registeredAt: '2026-12-28T09:00:00Z' },
      { id: 'pt-4', mrn: 'MRN-10024', fullName: 'Hanna Alemu', sex: 'Female', age: 35, phone: '+251 914 567 890', department: secondDept, branchId: mainBranchId, status: 'Discharged', registeredAt: '2026-12-27T14:20:00Z' },
    ],
    appointments: [
      { id: 'apt-1', patientName: 'Abebe Bekele', mrn: 'MRN-10021', department: firstDept, provider: 'On-duty Physician', time: '09:30 AM', branchId: mainBranchId, queueStatus: 'In Care' },
      { id: 'apt-2', patientName: 'Dawit Girma', mrn: 'MRN-10023', department: firstDept, provider: 'On-duty Physician', time: '10:00 AM', branchId: mainBranchId, queueStatus: 'Waiting' },
      { id: 'apt-3', patientName: 'Meron Tadesse', mrn: 'MRN-10022', department: secondDept, provider: 'Duty Nurse', time: '10:15 AM', branchId: mainBranchId, queueStatus: 'Triage' },
    ],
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
    invoices: [
      mkInvoice('INV-801', 'Abebe Bekele', 'MRN-10021', 'Outpatient consultation & CBC', 1200, 'Pending'),
      mkInvoice('INV-802', 'Hanna Alemu', 'MRN-10024', 'Follow-up consultation', 650, 'Paid'),
    ],
    staff: [
      { id: 'stf-1', fullName: adminName, email: adminEmail, roleId: 'hospital_admin', department: 'Administration', branchId: mainBranchId, status: 'Active' },
    ],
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
      return { ...seeded, ...parsed };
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
