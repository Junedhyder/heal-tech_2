import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, PlusCircle } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { InlineAlert, LoadingState, EmptyState, Modal } from '../../components/ui/Common';
import {
  Badge,
  MeasurementStatusBadge,
  SourceBadge,
} from '../../components/ui/Badge';
import { TrendCharts } from '../../components/charts/TrendCharts';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { Measurement, TrendResponse } from '../../types';
import { formatDateTime, MEASUREMENT_LABELS } from '../../lib/utils';

export function HistoryTrendsPage() {
  const { t } = useLanguage();
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [trends, setTrends] = useState<TrendResponse | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [confirmModal, setConfirmModal] = useState<Measurement | null>(null);
  const [confirmNote, setConfirmNote] = useState('');
  const [confirmBusy, setConfirmBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const tParams = new URLSearchParams({ granularity });
      if (fromDate) tParams.set('from', new Date(fromDate).toISOString());
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        tParams.set('to', end.toISOString());
      }

      const mParams = new URLSearchParams();
      if (typeFilter !== 'ALL') mParams.set('type', typeFilter);
      if (sourceFilter !== 'ALL') mParams.set('source', sourceFilter);
      if (fromDate) mParams.set('from', new Date(fromDate).toISOString());
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        mParams.set('to', end.toISOString());
      }

      const [tRes, mRes] = await Promise.all([
        api.get<TrendResponse>(`/patient/trends?${tParams.toString()}`),
        api.get<{ measurements: Measurement[] }>(`/patient/measurements?${mParams.toString()}`),
      ]);
      setTrends(tRes);
      setMeasurements(mRes.measurements);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load history.');
    } finally {
      setLoading(false);
    }
  }, [granularity, typeFilter, sourceFilter, fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load]);

  const submitConfirmation = async (action: 'CONFIRM' | 'REPORT_INCORRECT') => {
    if (!confirmModal) return;
    setConfirmBusy(true);
    try {
      await api.post(`/patient/measurements/${confirmModal.id}/confirm`, {
        action,
        note: confirmNote || undefined,
      });
      setFeedback(
        action === 'CONFIRM'
          ? 'Reading confirmed. Original value preserved.'
          : 'Reading reported as possibly incorrect. Original value preserved for review.'
      );
      setConfirmModal(null);
      setConfirmNote('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Confirmation failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <DashboardLayout
      title={t('history.title')}
      subtitle={t('history.subtitle')}
      actions={
        <Link to="/patient/measurements/new" className="btn-primary text-xs sm:text-sm">
          <PlusCircle className="h-4 w-4" />
          {t('nav.logMeasurement')}
        </Link>
      }
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />}

      {/* Filter Bar */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <span className="label-text">{t('history.granularity')}</span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    granularity === g ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {t(`history.${g}` as any)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="from-date" className="label-text">From</label>
            <input
              id="from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="to-date" className="label-text">To</label>
            <input
              id="to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="filter-type" className="label-text">Type</label>
            <select
              id="filter-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="input-field py-2 text-xs"
            >
              <option value="ALL">All Types</option>
              {Object.entries(MEASUREMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="filter-source" className="label-text">Source</label>
            <select
              id="filter-source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="input-field py-2 text-xs"
            >
              <option value="ALL">All Sources</option>
              <option value="MANUAL">Manual Entry</option>
              <option value="SIMULATED_DEVICE">Simulated Device (DEMO)</option>
            </select>
          </div>
          {(fromDate || toDate || typeFilter !== 'ALL' || sourceFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
                setTypeFilter('ALL');
                setSourceFilter('ALL');
              }}
              className="btn-secondary text-xs py-2"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading trend charts..." />
      ) : (
        <>
          {trends && <TrendCharts trends={trends} />}

          {/* History Table */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-navy-800">Stored Measurement History</h2>
                <p className="text-xs text-slate-500">
                  {measurements.length} reading{measurements.length === 1 ? '' : 's'} shown from PostgreSQL
                </p>
              </div>
              <Badge variant="purple">Original readings never overwritten</Badge>
            </div>

            {measurements.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No measurements match these filters"
                  description="Adjust your date range or submit a new reading to see history here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3">Measurement</th>
                      <th className="px-5 py-3">Value</th>
                      <th className="px-5 py-3">Source</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Notes</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {measurements.map((m) => (
                      <tr key={m.id} className={m.isAbnormal ? 'bg-rose-50/30' : 'hover:bg-slate-50/70'}>
                        <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                          {formatDateTime(m.measuredAt)}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-navy-800 whitespace-nowrap">
                          {MEASUREMENT_LABELS[m.type]?.label || m.type}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span className={`font-bold ${m.isAbnormal ? 'text-rose-700' : 'text-navy-800'}`}>
                            {m.value} {m.unit}
                          </span>
                          {m.isAbnormal && (
                            <span className="ml-2 text-[10px] font-semibold uppercase text-rose-600">
                              Threshold Crossed
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <SourceBadge sourceType={m.sourceType} />
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <MeasurementStatusBadge status={m.status} />
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 max-w-xs truncate">
                          {m.notes || '—'}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {m.status === 'AWAITING_CONFIRMATION' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmModal(m);
                                setConfirmNote('');
                              }}
                              className="btn-teal text-xs py-1 px-2.5"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Verify
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <Modal
        open={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title="Verify Measurement"
        description="Confirm whether this recorded reading is accurate. The original stored value will never be overwritten."
      >
        {confirmModal && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm">
              <p className="font-bold text-navy-800">
                {MEASUREMENT_LABELS[confirmModal.type]?.label}: {confirmModal.value} {confirmModal.unit}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Recorded {formatDateTime(confirmModal.measuredAt)}
              </p>
            </div>
            <div>
              <label htmlFor="confirm-note" className="label-text">Optional Note</label>
              <textarea
                id="confirm-note"
                rows={3}
                value={confirmNote}
                onChange={(e) => setConfirmNote(e.target.value)}
                className="input-field resize-none"
                placeholder="Add context (e.g., retook reading, cuff positioned properly, typo suspected)..."
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => submitConfirmation('REPORT_INCORRECT')}
                className="btn-secondary text-rose-700 border-rose-200 hover:bg-rose-50"
              >
                Report May Be Incorrect
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => submitConfirmation('CONFIRM')}
                className="btn-teal"
              >
                Confirm Reading
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
