import { describe, expect, it } from 'vitest';
import { validateAndNormalizeMeasurement } from '../lib/units.js';

describe('Measurement unit validation and normalization', () => {
  it('accepts valid blood pressure values in mmHg', () => {
    const res = validateAndNormalizeMeasurement('SYSTOLIC_BP', 124, 'mmHg');
    expect(res.error).toBeUndefined();
    expect(res.value).toBe(124);
    expect(res.unit).toBe('mmHg');
  });

  it('rejects incompatible units for a measurement type', () => {
    const res = validateAndNormalizeMeasurement('HEART_RATE', 72, 'mmHg');
    expect(res.error).toMatch(/Invalid unit/i);
  });

  it('rejects out-of-range physiological values', () => {
    const tooHigh = validateAndNormalizeMeasurement('OXYGEN_SATURATION', 140, '%');
    expect(tooHigh.error).toMatch(/between 50 and 100/i);

    const negative = validateAndNormalizeMeasurement('BLOOD_GLUCOSE', -10, 'mg/dL');
    expect(negative.error).toMatch(/between 20 and 700/i);
  });

  it('converts mmol/L blood glucose to canonical mg/dL', () => {
    const res = validateAndNormalizeMeasurement('BLOOD_GLUCOSE', 7.0, 'mmol/L');
    expect(res.error).toBeUndefined();
    expect(res.unit).toBe('mg/dL');
    expect(res.value).toBeCloseTo(126.1, 1);
  });

  it('converts lb weight to canonical kg', () => {
    const res = validateAndNormalizeMeasurement('WEIGHT', 154, 'lb');
    expect(res.error).toBeUndefined();
    expect(res.unit).toBe('kg');
    expect(res.value).toBeCloseTo(69.9, 1);
  });
});
