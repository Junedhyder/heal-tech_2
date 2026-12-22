import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { InlineAlert } from '../../components/ui/Common';
import { Badge } from '../../components/ui/Badge';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { Device, MeasurementType } from '../../types';
import { getToLocalDatetimeInputValue, MEASUREMENT_LABELS } from '../../lib/utils';

type EntryMode = 'BP_PAIR' | MeasurementType;

const VALID_MODES: EntryMode[] = [
  'BP_PAIR',
  'SYSTOLIC_BP',
  'DIASTOLIC_BP',
  'BLOOD_GLUCOSE',
  'HEART_RATE',
  'WEIGHT',
  'OXYGEN_SATURATION',
];

export function MeasurementEntryPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t } = useLanguage();

  const rawType = searchParams.get('type') as EntryMode | null;
  const initialMode: EntryMode =
    rawType && VALID_MODES.includes(rawType) ? rawType : 'BP_PAIR';

  const [mode, setMode] = useState<EntryMode>(initialMode);
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState(
    initialMode === 'BP_PAIR' ? 'mmHg' : MEASUREMENT_LABELS[initialMode].unit
  );
  const [measuredAt, setMeasuredAt] = useState(getToLocalDatetimeInputValue());
  const [sourceType, setSourceType] = useState<'MANUAL' | 'SIMULATED_DEVICE'>('MANUAL');
  const [deviceId, setDeviceId] = useState('');
  const [notes, setNotes] = useState('');
  const [devices, setDevices] = useState<Device[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    message: string;
    alertsCount: number;
    confirmationRequested: boolean;
  } | null>(null);

  useEffect(() => {
    api
      .get<{ devices: Device[] }>('/devices')
      .then((res) => setDevices(res.devices))
      .catch(() => {});
  }, []);

  const handleModeChange = (next: EntryMode) => {
    setMode(next);
    setError(null);
    setResult(null);
    if (next === 'BP_PAIR') {
      setUnit('mmHg');
    } else {
      setUnit(MEASUREMENT_LABELS[next].unit);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSubmitting(true);

    try {
      const isoDate = new Date(measuredAt).toISOString();
      const payload =
        mode === 'BP_PAIR'
          ? {
              mode: 'BP_PAIR',
              systolic: Number(systolic),
              diastolic: Number(diastolic),
              unit: 'mmHg',
              measuredAt: isoDate,
              sourceType,
              deviceId: sourceType === 'SIMULATED_DEVICE' && deviceId ? deviceId : null,
              notes: notes || null,
            }
          : {
              type: mode,
              value: Number(value),
              unit,
              measuredAt: isoDate,
              sourceType,
              deviceId: sourceType === 'SIMULATED_DEVICE' && deviceId ? deviceId : null,
              notes: notes || null,
            };

      const res = await api.post<{
        measurements: any[];
        alertsCreated: any[];
        confirmationRequested: boolean;
      }>('/patient/measurements', payload);

      const alertsCount = res.alertsCreated?.length ?? 0;
      setResult({
        message:
          alertsCount > 0
            ? `${t('entry.savedWithAlerts')} ${alertsCount}`
            : t('entry.savedOk'),
        alertsCount,
        confirmationRequested: Boolean(res.confirmationRequested),
      });

      setSystolic('');
      setDiastolic('');
      setValue('');
      setNotes('');
      setMeasuredAt(getToLocalDatetimeInputValue());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save measurement.');
    } finally {
      setSubmitting(false);
    }
  };

  const allowedUnits = mode === 'BP_PAIR' ? ['mmHg'] : MEASUREMENT_LABELS[mode].allowedUnits;

  return (
    <DashboardLayout
      title={t('entry.title')}
      subtitle={t('entry.subtitle')}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-8 card p-6 space-y-5">
          {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}

          {result && (
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                result.alertsCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-tealcare-50 border-tealcare-200 text-tealcare-900'
              }`}
              role="status"
            >
              <div className="flex items-start gap-2.5">
                {result.alertsCount > 0 ? (
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-tealcare-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-sm">
                  <p className="font-semibold">{result.message}</p>
                  {result.confirmationRequested && (
                    <p className="text-xs">
                      This reading also requires confirmation. You can verify it from your dashboard or Alerts page.
                    </p>
                  )}
                  <div className="flex gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigate('/patient')}
                      className="text-xs font-bold underline"
                    >
                      View Dashboard
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/patient/history')}
                      className="text-xs font-bold underline"
                    >
                      Open Trend Charts
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="measurement-type" className="label-text">
              {t('entry.typeLabel')}
            </label>
            <select
              id="measurement-type"
              value={mode}
              onChange={(e) => handleModeChange(e.target.value as EntryMode)}
              className="input-field"
            >
              <option value="BP_PAIR">{t('measurement.BP_PAIR')}</option>
              <option value="SYSTOLIC_BP">{t('measurement.SYSTOLIC_BP')}</option>
              <option value="DIASTOLIC_BP">{t('measurement.DIASTOLIC_BP')}</option>
              <option value="BLOOD_GLUCOSE">{t('measurement.BLOOD_GLUCOSE')}</option>
              <option value="HEART_RATE">{t('measurement.HEART_RATE')}</option>
              <option value="WEIGHT">{t('measurement.WEIGHT')}</option>
              <option value="OXYGEN_SATURATION">{t('measurement.OXYGEN_SATURATION')}</option>
            </select>
          </div>

          {mode === 'BP_PAIR' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="bp-systolic" className="label-text">Systolic (mmHg)</label>
                <input
                  id="bp-systolic"
                  type="number"
                  step="any"
                  required
                  value={systolic}
                  onChange={(e) => setSystolic(e.target.value)}
                  className="input-field"
                  placeholder="e.g., 124"
                />
              </div>
              <div>
                <label htmlFor="bp-diastolic" className="label-text">Diastolic (mmHg)</label>
                <input
                  id="bp-diastolic"
                  type="number"
                  step="any"
                  required
                  value={diastolic}
                  onChange={(e) => setDiastolic(e.target.value)}
                  className="input-field"
                  placeholder="e.g., 80"
                />
              </div>
              <div>
                <label htmlFor="bp-unit" className="label-text">Unit</label>
                <input id="bp-unit" value="mmHg" disabled className="input-field" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="measurement-value" className="label-text">
                  Measurement Value
                </label>
                <input
                  id="measurement-value"
                  type="number"
                  step="any"
                  required
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="input-field"
                  placeholder={`Enter ${MEASUREMENT_LABELS[mode].short.toLowerCase()} value`}
                />
              </div>
              <div>
                <label htmlFor="measurement-unit" className="label-text">Unit</label>
                <select
                  id="measurement-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="input-field"
                >
                  {allowedUnits.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="measured-at" className="label-text">Date &amp; Time</label>
              <input
                id="measured-at"
                type="datetime-local"
                required
                value={measuredAt}
                onChange={(e) => setMeasuredAt(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="source-type" className="label-text">Measurement Source</label>
              <select
                id="source-type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as 'MANUAL' | 'SIMULATED_DEVICE')}
                className="input-field"
              >
                <option value="MANUAL">Manual Entry</option>
                <option value="SIMULATED_DEVICE">Simulated Device (DEMO DEVICE DATA)</option>
              </select>
            </div>
          </div>

          {sourceType === 'SIMULATED_DEVICE' && (
            <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Badge variant="purple">DEMO DEVICE DATA</Badge>
                <span className="text-xs font-medium text-indigo-900">
                  No real medical hardware is connected.
                </span>
              </div>
              {devices.length > 0 && (
                <div>
                  <label htmlFor="device-select" className="label-text mt-2">
                    Select Registered Simulated Device
                  </label>
                  <select
                    id="device-select"
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    className="input-field"
                  >
                    <option value="">None / Unspecified simulated device</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.deviceCode})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="measurement-notes" className="label-text">Notes (Optional)</label>
            <textarea
              id="measurement-notes"
              rows={3}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input-field resize-none"
              placeholder="e.g., Taken before breakfast while seated comfortably."
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={() => navigate('/patient')} className="btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={submitting} className="btn-primary px-6">
              {submitting ? t('entry.savingBtn') : t('entry.saveBtn')}
            </button>
          </div>
        </form>

        {/* Reference / Demo Tip Panel */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-brand-600" />
              <h3 className="text-sm font-bold text-navy-800">Backend Validation Active</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every submission is validated on the Express backend for correct unit compatibility, finite numeric value, physiological sanity range, and non-future timestamp before saving to PostgreSQL.
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Convertible units (such as <code className="bg-slate-100 px-1 rounded">mmol/L</code> for glucose or <code className="bg-slate-100 px-1 rounded">lb</code> for weight) are normalised automatically to canonical units.
            </p>
          </div>

          <div className="card p-5 bg-navy-800 text-white space-y-3">
            <div className="flex items-center gap-2">
              <Info className="h-4.5 w-4.5 text-tealcare-300" />
              <h3 className="text-sm font-bold text-white">Try Triggering a Demo Alert</h3>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              To demonstrate the real alert engine for exhibition judges using the Demo Patient account, try submitting a systolic BP above <strong>138 mmHg</strong> (e.g., <code className="bg-white/10 px-1 rounded">148 / 92</code>) or blood glucose above <strong>165 mg/dL</strong>.
            </p>
            <p className="text-[11px] text-tealcare-200">
              Demo boundaries are clinician-configured placeholders only and do not represent medical advice.
            </p>
          </div>
        </aside>
      </div>
    </DashboardLayout>
  );
}
