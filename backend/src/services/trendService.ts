import { MeasurementType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

export type Granularity = 'daily' | 'weekly' | 'monthly';

export interface TrendQueryOptions {
  patientId: string;
  granularity: Granularity;
  from?: Date;
  to?: Date;
  type?: MeasurementType;
}

function getBucketKey(date: Date, granularity: Granularity): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');

  if (granularity === 'daily') {
    return `${y}-${m}-${d}`;
  }
  if (granularity === 'monthly') {
    return `${y}-${m}`;
  }
  // ISO week start (Monday)
  const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() - day + 1);
  const wy = copy.getUTCFullYear();
  const wm = String(copy.getUTCMonth() + 1).padStart(2, '0');
  const wd = String(copy.getUTCDate()).padStart(2, '0');
  return `${wy}-${wm}-${wd}`;
}

export async function getPatientTrends(options: TrendQueryOptions) {
  const now = new Date();
  const defaultFrom = new Date(now);
  if (options.granularity === 'daily') defaultFrom.setUTCDate(now.getUTCDate() - 30);
  else if (options.granularity === 'weekly') defaultFrom.setUTCDate(now.getUTCDate() - 90);
  else defaultFrom.setUTCDate(now.getUTCDate() - 180);

  const from = options.from ?? defaultFrom;
  const to = options.to ?? now;

  const measurements = await prisma.measurement.findMany({
    where: {
      patientId: options.patientId,
      measuredAt: { gte: from, lte: to },
      ...(options.type ? { type: options.type } : {}),
    },
    orderBy: { measuredAt: 'asc' },
    select: {
      id: true,
      type: true,
      value: true,
      unit: true,
      measuredAt: true,
      sourceType: true,
      status: true,
      isAbnormal: true,
      isDemoData: true,
      readingGroupId: true,
    },
  });

  const thresholds = await prisma.threshold.findMany({
    where: { patientId: options.patientId, isActive: true },
    select: { measurementType: true, lowerBound: true, upperBound: true, unit: true, isDemoDefault: true },
  });

  // Group into aggregated buckets for weekly/monthly, and keep raw chronological points for daily
  const bpBuckets = new Map<
    string,
    { label: string; sysSum: number; sysCount: number; diaSum: number; diaCount: number; sources: Set<string>; abnormal: boolean; demo: boolean }
  >();
  const glucoseBuckets = new Map<
    string,
    { label: string; sum: number; count: number; sources: Set<string>; abnormal: boolean; demo: boolean }
  >();
  const hrBuckets = new Map<
    string,
    { label: string; sum: number; count: number; sources: Set<string>; abnormal: boolean; demo: boolean }
  >();
  const weightBuckets = new Map<
    string,
    { label: string; sum: number; count: number; sources: Set<string>; abnormal: boolean; demo: boolean }
  >();
  const spo2Buckets = new Map<
    string,
    { label: string; sum: number; count: number; sources: Set<string>; abnormal: boolean; demo: boolean }
  >();

  for (const m of measurements) {
    const key =
      options.granularity === 'daily'
        ? m.measuredAt.toISOString().slice(0, 16)
        : getBucketKey(m.measuredAt, options.granularity);

    const displayLabel =
      options.granularity === 'daily'
        ? m.measuredAt.toISOString().slice(0, 10)
        : key;

    if (m.type === 'SYSTOLIC_BP' || m.type === 'DIASTOLIC_BP') {
      const bpKey = options.granularity === 'daily' ? (m.readingGroupId ?? displayLabel) : key;
      const existing = bpBuckets.get(bpKey) ?? {
        label: displayLabel,
        sysSum: 0,
        sysCount: 0,
        diaSum: 0,
        diaCount: 0,
        sources: new Set<string>(),
        abnormal: false,
        demo: false,
      };
      if (m.type === 'SYSTOLIC_BP') {
        existing.sysSum += m.value;
        existing.sysCount += 1;
      } else {
        existing.diaSum += m.value;
        existing.diaCount += 1;
      }
      existing.sources.add(m.sourceType);
      if (m.isAbnormal) existing.abnormal = true;
      if (m.isDemoData) existing.demo = true;
      bpBuckets.set(bpKey, existing);
      continue;
    }

    const target =
      m.type === 'BLOOD_GLUCOSE'
        ? glucoseBuckets
        : m.type === 'HEART_RATE'
          ? hrBuckets
          : m.type === 'WEIGHT'
            ? weightBuckets
            : spo2Buckets;

    const bucket = target.get(key) ?? {
      label: displayLabel,
      sum: 0,
      count: 0,
      sources: new Set<string>(),
      abnormal: false,
      demo: false,
    };
    bucket.sum += m.value;
    bucket.count += 1;
    bucket.sources.add(m.sourceType);
    if (m.isAbnormal) bucket.abnormal = true;
    if (m.isDemoData) bucket.demo = true;
    target.set(key, bucket);
  }

  const formatSingleSeries = (
    map: Map<
      string,
      { label: string; sum: number; count: number; sources: Set<string>; abnormal: boolean; demo: boolean }
    >
  ) =>
    Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({
        date: v.label,
        value: Math.round((v.sum / v.count) * 10) / 10,
        count: v.count,
        sources: Array.from(v.sources),
        isAbnormal: v.abnormal,
        isDemoData: v.demo,
      }));

  const bloodPressure = Array.from(bpBuckets.entries())
    .sort(([, a], [, b]) => a.label.localeCompare(b.label))
    .map(([, v]) => ({
      date: v.label,
      systolic: v.sysCount > 0 ? Math.round(v.sysSum / v.sysCount) : null,
      diastolic: v.diaCount > 0 ? Math.round(v.diaSum / v.diaCount) : null,
      sources: Array.from(v.sources),
      isAbnormal: v.abnormal,
      isDemoData: v.demo,
    }));

  return {
    granularity: options.granularity,
    range: { from: from.toISOString(), to: to.toISOString() },
    totalReadings: measurements.length,
    thresholds,
    series: {
      bloodPressure,
      bloodGlucose: formatSingleSeries(glucoseBuckets),
      heartRate: formatSingleSeries(hrBuckets),
      weight: formatSingleSeries(weightBuckets),
      oxygenSaturation: formatSingleSeries(spo2Buckets),
    },
  };
}
