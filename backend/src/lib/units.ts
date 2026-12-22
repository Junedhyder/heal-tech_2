import { DeviceType, MeasurementType } from '@prisma/client';

export interface MeasurementSpec {
  type: MeasurementType;
  label: string;
  shortLabel: string;
  canonicalUnit: string;
  allowedUnits: string[];
  /** Broad physiological sanity validation bounds to reject impossible inputs. */
  minValid: number;
  maxValid: number;
  expectedFrequencyHours: number;
  deviceType: DeviceType;
  decimals: number;
}

export const MEASUREMENT_SPECS: Record<MeasurementType, MeasurementSpec> = {
  SYSTOLIC_BP: {
    type: 'SYSTOLIC_BP',
    label: 'Systolic Blood Pressure',
    shortLabel: 'Systolic BP',
    canonicalUnit: 'mmHg',
    allowedUnits: ['mmHg'],
    minValid: 50,
    maxValid: 280,
    expectedFrequencyHours: 24,
    deviceType: 'BP_MONITOR',
    decimals: 0,
  },
  DIASTOLIC_BP: {
    type: 'DIASTOLIC_BP',
    label: 'Diastolic Blood Pressure',
    shortLabel: 'Diastolic BP',
    canonicalUnit: 'mmHg',
    allowedUnits: ['mmHg'],
    minValid: 30,
    maxValid: 180,
    expectedFrequencyHours: 24,
    deviceType: 'BP_MONITOR',
    decimals: 0,
  },
  BLOOD_GLUCOSE: {
    type: 'BLOOD_GLUCOSE',
    label: 'Blood Glucose',
    shortLabel: 'Blood Glucose',
    canonicalUnit: 'mg/dL',
    allowedUnits: ['mg/dL', 'mmol/L'],
    minValid: 20,
    maxValid: 700,
    expectedFrequencyHours: 24,
    deviceType: 'GLUCOSE_METER',
    decimals: 1,
  },
  HEART_RATE: {
    type: 'HEART_RATE',
    label: 'Heart Rate',
    shortLabel: 'Heart Rate',
    canonicalUnit: 'bpm',
    allowedUnits: ['bpm'],
    minValid: 25,
    maxValid: 250,
    expectedFrequencyHours: 24,
    deviceType: 'HEART_RATE_MONITOR',
    decimals: 0,
  },
  WEIGHT: {
    type: 'WEIGHT',
    label: 'Weight',
    shortLabel: 'Weight',
    canonicalUnit: 'kg',
    allowedUnits: ['kg', 'lb'],
    minValid: 20,
    maxValid: 350,
    expectedFrequencyHours: 72,
    deviceType: 'SMART_SCALE',
    decimals: 1,
  },
  OXYGEN_SATURATION: {
    type: 'OXYGEN_SATURATION',
    label: 'Oxygen Saturation (SpO2)',
    shortLabel: 'SpO2',
    canonicalUnit: '%',
    allowedUnits: ['%'],
    minValid: 50,
    maxValid: 100,
    expectedFrequencyHours: 48,
    deviceType: 'PULSE_OXIMETER',
    decimals: 0,
  },
};

export const ALL_MEASUREMENT_TYPES = Object.keys(MEASUREMENT_SPECS) as MeasurementType[];

/**
 * Validates measurement value and unit and normalizes convertible units to the canonical unit.
 */
export function validateAndNormalizeMeasurement(
  type: MeasurementType,
  rawValue: number,
  rawUnit: string
): { value: number; unit: string; error?: string } {
  const spec = MEASUREMENT_SPECS[type];
  if (!Number.isFinite(rawValue)) {
    return { value: rawValue, unit: rawUnit, error: 'Measurement value must be a valid finite number.' };
  }

  const normalizedUnit = rawUnit.trim();
  const matchedUnit = spec.allowedUnits.find((u) => u.toLowerCase() === normalizedUnit.toLowerCase());

  if (!matchedUnit) {
    return {
      value: rawValue,
      unit: rawUnit,
      error: `Invalid unit "${rawUnit}" for ${spec.label}. Allowed units: ${spec.allowedUnits.join(', ')}.`,
    };
  }

  let canonicalValue = rawValue;
  if (type === 'BLOOD_GLUCOSE' && matchedUnit === 'mmol/L') {
    canonicalValue = Math.round(rawValue * 18.0182 * 10) / 10;
  } else if (type === 'WEIGHT' && matchedUnit === 'lb') {
    canonicalValue = Math.round(rawValue * 0.45359237 * 10) / 10;
  }

  if (canonicalValue < spec.minValid || canonicalValue > spec.maxValid) {
    return {
      value: canonicalValue,
      unit: spec.canonicalUnit,
      error: `${spec.label} value must be between ${spec.minValid} and ${spec.maxValid} ${spec.canonicalUnit}.`,
    };
  }

  const factor = Math.pow(10, spec.decimals);
  canonicalValue = Math.round(canonicalValue * factor) / factor;

  return { value: canonicalValue, unit: spec.canonicalUnit };
}
