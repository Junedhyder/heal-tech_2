export type UserRole = 'PATIENT' | 'CLINICIAN';
export type MeasurementType =
  | 'SYSTOLIC_BP'
  | 'DIASTOLIC_BP'
  | 'BLOOD_GLUCOSE'
  | 'HEART_RATE'
  | 'WEIGHT'
  | 'OXYGEN_SATURATION';
export type MeasurementSource = 'MANUAL' | 'DEVICE' | 'SIMULATED_DEVICE';
export type MeasurementStatus = 'SUBMITTED' | 'AWAITING_CONFIRMATION' | 'CONFIRMED' | 'DISPUTED';
export type AlertType = 'THRESHOLD_BREACH' | 'MISSED_READING';
export type AlertPriority = 'LOW' | 'MODERATE' | 'HIGH' | 'URGENT';
export type AlertStatus = 'NEW' | 'AWAITING_CONFIRMATION' | 'ACKNOWLEDGED' | 'REVIEWED' | 'CLOSED';
export type ReminderStatus = 'PENDING' | 'OVERDUE' | 'SUBMITTED' | 'AWAITING_CONFIRMATION' | 'DISMISSED';
export type CallOutcome = 'ATTEMPTED' | 'COMPLETED' | 'UNSUCCESSFUL';

export interface PatientProfile {
  id: string;
  userId: string;
  patientCode: string;
  dateOfBirth: string | null;
  sex: string | null;
  primaryCondition: string;
  conditions: string[];
  address: string | null;
  emergencyContact: string | null;
  monitoringPlanNotes: string | null;
  user?: {
    id: string;
    email: string;
    fullName: string;
    phone: string | null;
    isDemo?: boolean;
  };
  assignments?: Array<{
    isPrimary?: boolean;
    assignedAt?: string;
    clinician: {
      id: string;
      clinicianCode?: string;
      specialty: string;
      department: string;
      title?: string;
      user: { fullName: string; email: string; phone?: string | null };
    };
  }>;
}

export interface ClinicianProfile {
  id: string;
  userId: string;
  clinicianCode: string;
  specialty: string;
  department: string;
  title: string;
  licenseNumber: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  phone: string | null;
  preferredLanguage?: 'en' | 'te';
  isDemo: boolean;
  createdAt: string;
  patientProfile: PatientProfile | null;
  clinicianProfile: ClinicianProfile | null;
}

export interface Device {
  id: string;
  deviceCode: string;
  patientId: string;
  name: string;
  manufacturer: string;
  model: string;
  deviceType: string;
  status: string;
  isSimulated: boolean;
  lastSyncAt: string | null;
  _count?: { measurements: number };
  patient?: { id: string; patientCode: string; user: { fullName: string } };
}

export interface MeasurementConfirmation {
  id: string;
  measurementId: string;
  status: 'PENDING' | 'CONFIRMED' | 'REPORTED_INCORRECT';
  reason: string | null;
  patientResponseNote: string | null;
  requestedAt: string;
  respondedAt: string | null;
  measurement?: Measurement;
  requestedBy?: { fullName: string; role: string } | null;
}

export interface Measurement {
  id: string;
  patientId: string;
  deviceId: string | null;
  type: MeasurementType;
  value: number;
  unit: string;
  measuredAt: string;
  sourceType: MeasurementSource;
  externalReadingId: string | null;
  notes: string | null;
  status: MeasurementStatus;
  isAbnormal: boolean;
  isDemoData: boolean;
  readingGroupId: string | null;
  device?: { id?: string; name: string; deviceCode: string; isSimulated: boolean } | null;
  alerts?: Array<{ id: string; status: AlertStatus; priority: AlertPriority; thresholdSummary?: string }>;
  confirmations?: MeasurementConfirmation[];
  patient?: { user: { fullName: string }; patientCode?: string };
}

export interface Threshold {
  id: string;
  patientId: string;
  measurementType: MeasurementType;
  lowerBound: number | null;
  upperBound: number | null;
  unit: string;
  priority: AlertPriority;
  label: string | null;
  requiresConfirmation: boolean;
  isActive: boolean;
  isDemoDefault: boolean;
  configuredById: string;
  updatedAt: string;
  configuredBy?: { user: { fullName: string } };
}

export type EmailDeliveryStatus = 'DEMO_MODE' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface EmailNotificationLogItem {
  id: string;
  recipientEmail: string;
  recipientRole: UserRole;
  patientId: string | null;
  reminderId: string | null;
  alertId: string | null;
  templateType: string;
  language: string;
  subject: string;
  bodyPreview: string;
  status: EmailDeliveryStatus;
  providerName: string;
  providerMsgId: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  failedAt: string | null;
  createdAt: string;
  patient?: { id: string; patientCode: string; user: { fullName: string } } | null;
}

export interface InAppNotification {
  id: string;
  userId: string;
  patientId: string | null;
  reminderId: string | null;
  alertId: string | null;
  type: 'REMINDER_FIRST' | 'REMINDER_SECOND' | 'ESCALATION_MISSED_READING' | 'CALL_FOLLOW_UP';
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  acknowledgedAt?: string | null;
  createdAt: string;
  metadata?: Record<string, any> | null;
  patient?: { id: string; patientCode: string; user: { fullName: string } } | null;
  reminder?: {
    id: string;
    measurementType: MeasurementType;
    status: ReminderStatus;
    dueAt: string;
    reminderAttempts: number;
    acknowledgedAt?: string | null;
  } | null;
  alert?: { id: string; alertType: AlertType; status: AlertStatus; title: string } | null;
}

export interface AlertItem {
  id: string;
  alertType?: AlertType;
  patientId: string;
  measurementId: string | null;
  thresholdId: string | null;
  reminderId?: string | null;
  dueAt?: string | null;
  title: string;
  message: string;
  measurementType: MeasurementType;
  value: number | null;
  unit: string | null;
  thresholdSummary: string;
  breachDirection: 'ABOVE_UPPER' | 'BELOW_LOWER' | null;
  priority: AlertPriority;
  status: AlertStatus;
  acknowledgedAt: string | null;
  reviewedAt: string | null;
  closedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  patient?: { id?: string; patientCode?: string; user: { fullName: string; email?: string; phone?: string | null } };
  measurement?: Measurement | null;
  reminder?: {
    id: string;
    measurementType: MeasurementType;
    dueAt: string;
    reminderAttempts: number;
    firstRemindedAt: string | null;
    secondRemindedAt: string | null;
    escalatedAt: string | null;
    scheduledTime: string | null;
    status: ReminderStatus;
  } | null;
  assignedClinician?: { user: { fullName: string } } | null;
  acknowledgedBy?: { user: { fullName: string } } | null;
  reviewedBy?: { user: { fullName: string } } | null;
  closedBy?: { user: { fullName: string } } | null;
}

export interface ReminderItem {
  id: string;
  patientId: string;
  assignedByClinicianId?: string | null;
  assignedByClinician?: {
    id: string;
    specialty?: string;
    user: { fullName: string };
  } | null;
  measurementType: MeasurementType;
  expectedFrequencyHours: number;
  scheduledTime?: string | null;
  firstReminderDelayMinutes?: number;
  secondReminderDelayMinutes?: number;
  escalationDelayMinutes?: number;
  isScheduleEnabled?: boolean;
  reminderAttempts?: number;
  dueAt: string;
  status: ReminderStatus;
  lastMeasurementAt: string | null;
  lastRemindedAt: string | null;
  firstRemindedAt?: string | null;
  secondRemindedAt?: string | null;
  acknowledgedAt?: string | null;
  escalatedAt?: string | null;
  cancelledAt?: string | null;
  message: string;
  dataState: {
    code: 'NO_MEASUREMENT' | 'PENDING' | 'SUBMITTED' | 'AWAITING_CONFIRMATION' | 'OVERDUE' | 'DISMISSED';
    label: string;
  };
  patient?: {
    id: string;
    patientCode: string;
    primaryCondition: string;
    fullName: string;
    email: string;
  };
}

export interface FollowUpNote {
  id: string;
  patientId: string;
  alertId: string | null;
  category: 'FOLLOW_UP' | 'THRESHOLD_REVIEW' | 'MISSING_DATA_OUTREACH' | 'CALL_FOLLOW_UP' | 'GENERAL';
  content: string;
  callOutcome?: CallOutcome | null;
  callAttemptedAt?: string | null;
  isDemoCall?: boolean;
  createdAt: string;
  clinician: { user: { fullName: string } };
  alert?: { id: string; title: string; status: AlertStatus; alertType?: AlertType } | null;
}

export interface TrendResponse {
  granularity: 'daily' | 'weekly' | 'monthly';
  range: { from: string; to: string };
  totalReadings: number;
  thresholds: Array<{
    measurementType: MeasurementType;
    lowerBound: number | null;
    upperBound: number | null;
    unit: string;
    isDemoDefault: boolean;
  }>;
  series: {
    bloodPressure: Array<{
      date: string;
      systolic: number | null;
      diastolic: number | null;
      sources: string[];
      isAbnormal: boolean;
      isDemoData: boolean;
    }>;
    bloodGlucose: Array<{
      date: string;
      value: number;
      count: number;
      sources: string[];
      isAbnormal: boolean;
      isDemoData: boolean;
    }>;
    heartRate: Array<{
      date: string;
      value: number;
      count: number;
      sources: string[];
      isAbnormal: boolean;
      isDemoData: boolean;
    }>;
    weight: Array<{
      date: string;
      value: number;
      count: number;
      sources: string[];
      isAbnormal: boolean;
      isDemoData: boolean;
    }>;
    oxygenSaturation: Array<{
      date: string;
      value: number;
      count: number;
      sources: string[];
      isAbnormal: boolean;
      isDemoData: boolean;
    }>;
  };
}
