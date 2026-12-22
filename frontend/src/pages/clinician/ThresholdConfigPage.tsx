import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, SlidersHorizontal } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { InlineAlert, LoadingState } from '../../components/ui/Common';
import { Badge } from '../../components/ui/Badge';
import { api, ApiError } from '../../lib/api';
import { AlertPriority, MeasurementType, Threshold } from '../../types';
import { formatDateTime, MEASUREMENT_LABELS } from '../../lib/utils';

interface PatientOption {
  id: string;
  fullName: string;
  patientCode: string;
  primaryCondition: string;
}

export function ThresholdConfigPage() {
  const [searchParams] = useSearchParams();
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState(searchParams.get('patientId') || '');
  const [thresholds, setThresholds] = useState<Threshold[]>([]);

  const [measurementType, setMeasurementType] = useState<MeasurementType>('SYSTOLIC_BP');
  const [lowerBound, setLowerBound] = useState('');
  const [upperBound, setUpperBound] = useState('');
  const [priority, setPriority] = useState<AlertPriority>('MODERATE');
  const [requiresConfirmation, setRequiresConfirmation] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [label, setLabel] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ patients: PatientOption[] }>('/clinician/patients')
      .then((res) => {
        setPatients(res.patients);
        if (!selectedPatientId && res.patients.length > 0) {
          setSelectedPatientId(res.patients[0].id);
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load patients.'))
      .finally(() => setLoading(false));
  }, [selectedPatientId]);

  const loadThresholds = useCallback(async (pid: string) => {
    if (!pid) return;
    try {
      const res = await api.get<{ thresholds: Threshold[] }>(`/clinician/patients/${pid}/thresholds`);
      setThresholds(res.thresholds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load thresholds.');
    }
  }, []);

  useEffect(() => {
    if (selectedPatientId) {
      loadThresholds(selectedPatientId);
    }
  }, [selectedPatientId, loadThresholds]);

  const editExisting = (t: Threshold) => {
    setMeasurementType(t.measurementType);
    setLowerBound(t.lowerBound !== null ? String(t.lowerBound) : '');
    setUpperBound(t.upperBound !== null ? String(t.upperBound) : '');
    setPriority(t.priority);
    setRequiresConfirmation(t.requiresConfirmation);
    setIsActive(t.isActive);
    setLabel(t.label || '');
    setSuccess(null);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.put(`/clinician/patients/${selectedPatientId}/thresholds`, {
        measurementType,
        lowerBound: lowerBound !== '' ? Number(lowerBound) : null,
        upperBound: upperBound !== '' ? Number(upperBound) : null,
        unit: MEASUREMENT_LABELS[measurementType].unit,
        priority,
        label: label || null,
        requiresConfirmation,
        isActive,
      });
      setSuccess(`Saved patient-specific ${MEASUREMENT_LABELS[measurementType].short} threshold.`);
      await loadThresholds(selectedPatientId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save threshold.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Threshold Configuration">
        <LoadingState label="Loading thresholds..." />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Threshold Configuration"
      subtitle="Configure patient-specific monitoring boundaries. Demonstration defaults are never universal clinical rules."
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <InlineAlert type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <div className="card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <label htmlFor="th-patient" className="text-xs font-bold uppercase text-slate-600 shrink-0">
            Select Patient
          </label>
          <select
            id="th-patient"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            className="input-field max-w-md"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fullName} ({p.patientCode}) — {p.primaryCondition}
              </option>
            ))}
          </select>
        </div>
        <Badge variant="amber">Per-Patient Demo Rules</Badge>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Existing Thresholds */}
        <div className="xl:col-span-7 card overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
              <SlidersHorizontal className="h-4.5 w-4.5 text-brand-600" />
              Configured Rules
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {thresholds.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                No thresholds configured yet for this patient. Use the form to add one.
              </p>
            ) : (
              thresholds.map((t) => (
                <div key={t.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-navy-800">
                        {MEASUREMENT_LABELS[t.measurementType]?.label}
                      </span>
                      <Badge variant={t.isActive ? 'teal' : 'slate'}>
                        {t.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                      {t.isDemoDefault && <Badge variant="amber">Demo Default</Badge>}
                    </div>
                    <p className="text-xs text-slate-700">
                      Lower: <strong>{t.lowerBound ?? '—'}</strong> · Upper: <strong>{t.upperBound ?? '—'}</strong> {t.unit} · Priority: <strong>{t.priority}</strong>
                      {t.requiresConfirmation ? ' · Requests patient confirmation' : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Configured by {t.configuredBy?.user.fullName || 'Clinician'} · Updated {formatDateTime(t.updatedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => editExisting(t)}
                    className="btn-secondary text-xs py-1.5 px-3 shrink-0"
                  >
                    Edit Rule
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSave} className="xl:col-span-5 card p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-800">Add / Update Threshold</h2>

          <div>
            <label htmlFor="th-type" className="label-text">Measurement Type</label>
            <select
              id="th-type"
              value={measurementType}
              onChange={(e) => setMeasurementType(e.target.value as MeasurementType)}
              className="input-field"
            >
              {Object.entries(MEASUREMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label} ({v.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="th-lower" className="label-text">Lower Bound</label>
              <input
                id="th-lower"
                type="number"
                step="any"
                value={lowerBound}
                onChange={(e) => setLowerBound(e.target.value)}
                className="input-field"
                placeholder="Optional"
              />
            </div>
            <div>
              <label htmlFor="th-upper" className="label-text">Upper Bound</label>
              <input
                id="th-upper"
                type="number"
                step="any"
                value={upperBound}
                onChange={(e) => setUpperBound(e.target.value)}
                className="input-field"
                placeholder="Optional"
              />
            </div>
          </div>

          <div>
            <label htmlFor="th-priority" className="label-text">Alert Priority</label>
            <select
              id="th-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as AlertPriority)}
              className="input-field"
            >
              <option value="LOW">Low</option>
              <option value="MODERATE">Moderate</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent Review</option>
            </select>
          </div>

          <div>
            <label htmlFor="th-label" className="label-text">Label (Optional)</label>
            <input
              id="th-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="input-field"
              placeholder="e.g., Individual monitoring target"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresConfirmation}
              onChange={(e) => setRequiresConfirmation(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Request patient confirmation when crossed
          </label>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            Rule is Active
          </label>

          <button type="submit" disabled={saving} className="btn-primary w-full">
            <Save className="h-4 w-4" />
            {saving ? 'Saving Rule...' : 'Save Threshold Rule'}
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}
