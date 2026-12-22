import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCircle2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { EmptyState, InlineAlert, LoadingState } from '../../components/ui/Common';
import { AlertStatusBadge, AlertTypeBadge, Badge, PriorityBadge, SourceBadge } from '../../components/ui/Badge';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { AlertItem, MeasurementConfirmation } from '../../types';
import { formatDateTime, MEASUREMENT_LABELS } from '../../lib/utils';

export function PatientAlertsPage() {
  const { t } = useLanguage();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [confirmations, setConfirmations] = useState<MeasurementConfirmation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [aRes, cRes] = await Promise.all([
        api.get<{ alerts: AlertItem[] }>('/patient/alerts'),
        api.get<{ confirmations: MeasurementConfirmation[] }>('/patient/confirmations'),
      ]);
      setAlerts(aRes.alerts);
      setConfirmations(cRes.confirmations);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const respond = async (measurementId: string, action: 'CONFIRM' | 'REPORT_INCORRECT') => {
    setBusyId(measurementId);
    setFeedback(null);
    setError(null);
    try {
      await api.post(`/patient/measurements/${measurementId}/confirm`, {
        action,
        note:
          action === 'CONFIRM'
            ? 'Confirmed on Alerts & Confirmations page.'
            : 'Reported possibly incorrect on Alerts & Confirmations page.',
      });
      setFeedback(
        action === 'CONFIRM'
          ? 'Thank you. Your confirmation was logged and your care team has been notified.'
          : 'Reading flagged for review. The original stored value remains intact.'
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title={t('nav.alertsConfirmations')}>
        <LoadingState label={t('common.loading')} />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title={t('nav.alertsConfirmations')}
      subtitle="Review notifications for readings outside configured boundaries and confirm entries when requested."
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />}

      {/* Confirmations */}
      <div className="card p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-navy-800">Reading Verification Requests</h2>
          <p className="text-xs text-slate-500">
            Original measurement values are always preserved alongside your confirmation history.
          </p>
        </div>

        {confirmations.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No verification requests"
            description="When your care team or configured monitoring rule requests verification, it will appear here."
          />
        ) : (
          <div className="space-y-3">
            {confirmations.map((c) => {
              const m = c.measurement;
              if (!m) return null;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-navy-800">
                        {MEASUREMENT_LABELS[m.type]?.label}: {m.value} {m.unit}
                      </span>
                      <SourceBadge sourceType={m.sourceType} />
                      <Badge
                        variant={
                          c.status === 'PENDING'
                            ? 'amber'
                            : c.status === 'CONFIRMED'
                              ? 'teal'
                              : 'red'
                        }
                      >
                        {c.status === 'PENDING'
                          ? 'Awaiting Confirmation'
                          : c.status === 'CONFIRMED'
                            ? 'Confirmed'
                            : 'Reported Incorrect'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600">{c.reason}</p>
                    <p className="text-[11px] text-slate-400">
                      Measured {formatDateTime(m.measuredAt)}
                      {c.respondedAt ? ` · Responded ${formatDateTime(c.respondedAt)}` : ''}
                    </p>
                  </div>

                  {c.status === 'PENDING' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        disabled={busyId === m.id}
                        onClick={() => respond(m.id, 'CONFIRM')}
                        className="btn-teal text-xs py-1.5 px-3"
                      >
                        Confirm
                      </button>
                      <button
                        disabled={busyId === m.id}
                        onClick={() => respond(m.id, 'REPORT_INCORRECT')}
                        className="btn-secondary text-xs py-1.5 px-3 text-rose-700 border-rose-200"
                      >
                        May Be Incorrect
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Threshold Alerts */}
      <div className="card p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-brand-600" />
            Threshold Notification History
          </h2>
          <p className="text-xs text-slate-500">
            Notifications highlight configured boundary crossings for follow-up. They are not medical diagnoses.
          </p>
        </div>

        {alerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No alerts recorded"
            description="Readings crossing clinician-configured boundaries will appear here."
          />
        ) : (
          <div className="space-y-3">
            {alerts.map((alert) => (
              <div key={alert.id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-navy-800">{alert.title}</h3>
                    <AlertTypeBadge alertType={alert.alertType} />
                    <PriorityBadge priority={alert.priority} />
                  </div>
                  <AlertStatusBadge status={alert.status} />
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{alert.message}</p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500">
                  {alert.alertType !== 'MISSED_READING' && alert.value !== null && (
                    <span>Value: <strong>{alert.value} {alert.unit}</strong></span>
                  )}
                  <span>{alert.thresholdSummary}</span>
                  <span>{formatDateTime(alert.createdAt)}</span>
                  {alert.assignedClinician && (
                    <span>Care Team: {alert.assignedClinician.user.fullName}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
