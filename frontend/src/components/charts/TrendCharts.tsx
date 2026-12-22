import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Droplets, HeartPulse } from 'lucide-react';
import { TrendResponse } from '../../types';
import { EmptyState } from '../ui/Common';
import { Badge } from '../ui/Badge';

function formatSourceSummary(sources?: string[]) {
  if (!sources || sources.length === 0) return 'Unknown';
  return sources
    .map((s) =>
      s === 'SIMULATED_DEVICE' ? 'DEMO DEVICE DATA' : s === 'DEVICE' ? 'Device' : 'Manual'
    )
    .join(', ');
}

function CustomTooltip({ active, payload, label, unit }: any) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg text-xs">
      <p className="font-bold text-navy-800 mb-1.5">{label}</p>
      {payload.map((entry: any) => (
        <div key={entry.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color }} />
            {entry.name}
          </span>
          <span className="font-semibold text-navy-800">
            {entry.value ?? '—'} {unit}
          </span>
        </div>
      ))}
      {row?.sources && (
        <p className="mt-1.5 pt-1.5 border-t border-slate-100 text-[11px] text-slate-500">
          Source: <span className="font-medium text-slate-700">{formatSourceSummary(row.sources)}</span>
        </p>
      )}
      {row?.isAbnormal && (
        <p className="mt-1 text-[11px] font-semibold text-rose-600">
          Outside configured demo boundary
        </p>
      )}
      {row?.isDemoData && (
        <p className="mt-0.5 text-[10px] font-medium text-indigo-600 uppercase">Synthetic Data</p>
      )}
    </div>
  );
}

export function TrendCharts({
  trends,
  compact = false,
}: {
  trends: TrendResponse;
  compact?: boolean;
}) {
  const height = compact ? 220 : 280;
  const findThreshold = (type: string) =>
    trends.thresholds.find((t) => t.measurementType === type);

  const sysTh = findThreshold('SYSTOLIC_BP');
  const gluTh = findThreshold('BLOOD_GLUCOSE');
  const hrTh = findThreshold('HEART_RATE');

  return (
    <div className={compact ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'space-y-6'}>
      {/* Blood Pressure Chart */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Activity className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-navy-800">Blood Pressure Trend</h3>
              <p className="text-xs text-slate-500">
                Systolic &amp; Diastolic (mmHg) · {trends.granularity} view
              </p>
            </div>
          </div>
          <Badge variant="purple">Synthetic Data</Badge>
        </div>

        {trends.series.bloodPressure.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="No blood pressure readings"
            description="No stored blood pressure measurements were found for this date range."
          />
        ) : (
          <ResponsiveContainer width="100%" height={height}>
            <LineChart data={trends.series.bloodPressure} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={['auto', 'auto']} />
              <Tooltip content={<CustomTooltip unit="mmHg" />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {sysTh?.upperBound != null && (
                <ReferenceLine
                  y={sysTh.upperBound}
                  stroke="#e11d48"
                  strokeDasharray="4 4"
                  label={{ value: `Sys Max ${sysTh.upperBound}`, fontSize: 10, fill: '#e11d48', position: 'insideTopRight' }}
                />
              )}
              <Line
                type="monotone"
                dataKey="systolic"
                name="Systolic BP"
                stroke="#1d63dc"
                strokeWidth={2.5}
                dot={{ r: 3.5 }}
                activeDot={{ r: 5.5 }}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="diastolic"
                name="Diastolic BP"
                stroke="#0d9488"
                strokeWidth={2.2}
                dot={{ r: 3 }}
                activeDot={{ r: 5 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Blood Glucose Chart */}
      <div className="card p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-tealcare-50 text-tealcare-600">
              <Droplets className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-navy-800">Blood Glucose Trend</h3>
              <p className="text-xs text-slate-500">
                Glucose (mg/dL) · {trends.granularity} view
              </p>
            </div>
          </div>
          <Badge variant="purple">Synthetic Data</Badge>
        </div>

        {trends.series.bloodGlucose.length === 0 ? (
          <EmptyState
            icon={Droplets}
            title="No blood glucose readings"
            description="No stored blood glucose measurements were found for this date range."
          />
        ) : (
          <ResponsiveContainer width="100%" height={height}>
            <LineChart data={trends.series.bloodGlucose} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={['auto', 'auto']} />
              <Tooltip content={<CustomTooltip unit="mg/dL" />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {gluTh?.upperBound != null && (
                <ReferenceLine
                  y={gluTh.upperBound}
                  stroke="#d97706"
                  strokeDasharray="4 4"
                  label={{ value: `Max ${gluTh.upperBound}`, fontSize: 10, fill: '#d97706', position: 'insideTopRight' }}
                />
              )}
              {gluTh?.lowerBound != null && (
                <ReferenceLine
                  y={gluTh.lowerBound}
                  stroke="#0284c7"
                  strokeDasharray="4 4"
                  label={{ value: `Min ${gluTh.lowerBound}`, fontSize: 10, fill: '#0284c7', position: 'insideBottomRight' }}
                />
              )}
              <Line
                type="monotone"
                dataKey="value"
                name="Blood Glucose"
                stroke="#0d9488"
                strokeWidth={2.5}
                dot={{ r: 3.5 }}
                activeDot={{ r: 5.5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Heart Rate Chart */}
      {!compact && (
        <div className="card p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                <HeartPulse className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-navy-800">Heart Rate Trend</h3>
                <p className="text-xs text-slate-500">
                  Pulse (bpm) · {trends.granularity} view
                </p>
              </div>
            </div>
            <Badge variant="purple">Synthetic Data</Badge>
          </div>

          {trends.series.heartRate.length === 0 ? (
            <EmptyState
              icon={HeartPulse}
              title="No heart rate readings"
              description="No stored heart rate measurements were found for this date range."
            />
          ) : (
            <ResponsiveContainer width="100%" height={height}>
              <LineChart data={trends.series.heartRate} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} domain={['auto', 'auto']} />
                <Tooltip content={<CustomTooltip unit="bpm" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hrTh?.upperBound != null && (
                  <ReferenceLine
                    y={hrTh.upperBound}
                    stroke="#e11d48"
                    strokeDasharray="4 4"
                    label={{ value: `Max ${hrTh.upperBound}`, fontSize: 10, fill: '#e11d48', position: 'insideTopRight' }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey="value"
                  name="Heart Rate"
                  stroke="#0b1f3a"
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                  activeDot={{ r: 5.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
}
