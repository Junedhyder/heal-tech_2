import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNow } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return 'Not recorded';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return 'Invalid date';
  return format(date, 'MMM d, yyyy · h:mm a');
}

export function formatShortDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return format(date, 'MMM d, yyyy');
}

export function formatRelativeTime(iso: string | Date | null | undefined): string {
  if (!iso) return 'Never';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return formatDistanceToNow(date, { addSuffix: true });
}

export const MEASUREMENT_LABELS: Record<
  string,
  { label: string; short: string; unit: string; allowedUnits: string[]; min: number; max: number }
> = {
  SYSTOLIC_BP: { label: 'Systolic Blood Pressure', short: 'Systolic BP', unit: 'mmHg', allowedUnits: ['mmHg'], min: 50, max: 280 },
  DIASTOLIC_BP: { label: 'Diastolic Blood Pressure', short: 'Diastolic BP', unit: 'mmHg', allowedUnits: ['mmHg'], min: 30, max: 180 },
  BLOOD_GLUCOSE: { label: 'Blood Glucose', short: 'Blood Glucose', unit: 'mg/dL', allowedUnits: ['mg/dL', 'mmol/L'], min: 20, max: 700 },
  HEART_RATE: { label: 'Heart Rate', short: 'Heart Rate', unit: 'bpm', allowedUnits: ['bpm'], min: 25, max: 250 },
  WEIGHT: { label: 'Weight', short: 'Weight', unit: 'kg', allowedUnits: ['kg', 'lb'], min: 20, max: 350 },
  OXYGEN_SATURATION: { label: 'Oxygen Saturation (SpO2)', short: 'SpO2', unit: '%', allowedUnits: ['%'], min: 50, max: 100 },
};

export function getSourceLabel(sourceType: string): { label: string; isDemoDevice: boolean } {
  switch (sourceType) {
    case 'SIMULATED_DEVICE':
      return { label: 'DEMO DEVICE DATA', isDemoDevice: true };
    case 'DEVICE':
      return { label: 'Device Reading', isDemoDevice: false };
    default:
      return { label: 'Manual Entry', isDemoDevice: false };
  }
}

export function getToLocalDatetimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}
