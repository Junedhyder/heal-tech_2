import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Clock, History, PhoneCall } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { EmptyState, InlineAlert, LoadingState, Modal } from '../../components/ui/Common';
import { AlertStatusBadge, AlertTypeBadge, PriorityBadge, SourceBadge } from '../../components/ui/Badge';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { AlertItem, CallOutcome } from '../../types';
import { formatDateTime } from '../../lib/utils';

interface AuditRow {
  id: string;
  action: string;
  summary: string;
  createdAt: string;
  actor?: { fullName: string; role: string } | null;
}

export function AlertManagementPage() {
  const { t } = useLanguage();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [auditModal, setAuditModal] = useState<{ alert: AlertItem; logs: AuditRow[] } | null>(null);
  const [callModal, setCallModal] = useState<AlertItem | null>(null);
  const [callOutcome, setCallOutcome] = useState<CallOutcome>('ATTEMPTED');
  const [callNote, setCallNote] = useState('');
  const [callBusy, setCallBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (priorityFilter !== 'ALL') params.set('priority', priorityFilter);
      if (typeFilter !== 'ALL') params.set('alertType', typeFilter);
      const res = await api.get<{ alerts: AlertItem[] }>(`/clinician/alerts?${params.toString()}`);
      setAlerts(res.alerts);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, typeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (alertId: string, action: 'acknowledge' | 'review' | 'close') => {
    setBusyId(alertId);
    setError(null);
    setFeedback(null);
    try {
      await api.post(`/clinician/alerts/${alertId}/${action}`, {});
      setFeedback(`Alert status updated to ${action.toUpperCase()} and recorded in audit trail.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const openAudit = async (alert: AlertItem) => {
    try {
      const res = await api.get<{ logs: AuditRow[] }>(`/clinician/alerts/${alert.id}/audit`);
      setAuditModal({ alert, logs: res.logs });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load audit trail.');
    }
  };

  const submitFollowUpCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callModal) return;
    setCallBusy(true);
    setError(null);
    try {
      await api.post(`/clinician/patients/${callModal.patientId}/follow-up-calls`, {
        alertId: callModal.id,
        outcome: callOutcome,
        note: callNote || undefined,
      });
      setFeedback(t('call.savedMsg'));
      setCallModal(null);
      setCallNote('');
      setCallOutcome('ATTEMPTED');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not log demo follow-up call.');
    } finally {
      setCallBusy(false);
    }
  };

  return (
    <DashboardLayout
      title={t('alerts.title')}
      subtitle={t('alerts.subtitle')}
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />}

      <div className="card p-4 flex flex-wrap gap-3">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="input-field w-52 text-xs"
          aria-label={t('alerts.filterAllTypes')}
        >
          <option value="ALL">{t('alerts.filterAllTypes')}</option>
          <option value="THRESHOLD_BREACH">{t('alertType.THRESHOLD_BREACH')}</option>
          <option value="MISSED_READING">{t('alertType.MISSED_READING')}</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field w-52 text-xs"
          aria-label={t('alerts.filterAllStatuses')}
        >
          <option value="ALL">{t('alerts.filterAllStatuses')}</option>
          <option value="NEW">{t('status.NEW')}</option>
          <option value="AWAITING_CONFIRMATION">{t('status.AWAITING_CONFIRMATION')}</option>
          <option value="ACKNOWLEDGED">{t('status.ACKNOWLEDGED')}</option>
          <option value="REVIEWED">{t('status.REVIEWED')}</option>
          <option value="CLOSED">{t('status.CLOSED')}</option>
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="input-field w-48 text-xs"
          aria-label={t('alerts.filterAllPriorities')}
        >
          <option value="ALL">{t('alerts.filterAllPriorities')}</option>
          <option value="URGENT">{t('priority.URGENT')}</option>
          <option value="HIGH">{t('priority.HIGH')}</option>
          <option value="MODERATE">{t('priority.MODERATE')}</option>
          <option value="LOW">{t('priority.LOW')}</option>
        </select>
      </div>

      {loading ? (
        <LoadingState label={t('common.loading')} />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={t('alerts.emptyTitle')}
          description={t('alerts.emptyDesc')}
        />
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => {
            const isMissed = alert.alertType === 'MISSED_READING';
            return (
              <div
                key={alert.id}
                className={`card p-5 space-y-3 ${isMissed ? 'border-l-4 border-l-amber-500' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      to={`/clinician/patients/${alert.patientId}`}
                      className="text-base font-bold text-navy-800 hover:text-brand-600"
                    >
                      {alert.patient?.user.fullName}
                    </Link>
                    <AlertTypeBadge alertType={alert.alertType} />
                    <PriorityBadge priority={alert.priority} />
                    {alert.measurement?.sourceType && (
                      <SourceBadge sourceType={alert.measurement.sourceType} />
                    )}
                  </div>
                  <AlertStatusBadge status={alert.status} />
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-navy-800">
                    {alert.title}
                    {!isMissed && alert.value !== null && (
                      <>
                        : <span className="text-rose-700">{alert.value} {alert.unit}</span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">{alert.message}</p>
                  {isMissed && (
                    <div className="flex flex-wrap gap-3 text-[11px] text-amber-800 pt-1">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Clock className="h-3.5 w-3.5" />
                        {t('alerts.dueAt')}: {formatDateTime(alert.dueAt || alert.reminder?.dueAt)}
                      </span>
                      {alert.reminder && (
                        <span>
                          {t('alerts.remindersSent')}: <strong>{alert.reminder.reminderAttempts}</strong>
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <span className="text-[11px] text-slate-500">
                    {alert.thresholdSummary} · {formatDateTime(alert.createdAt)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => openAudit(alert)}
                      className="btn-secondary text-xs py-1.5 px-3"
                    >
                      <History className="h-3.5 w-3.5" />
                      {t('alerts.auditTrail')}
                    </button>
                    <button
                      onClick={() => {
                        setCallModal(alert);
                        setCallOutcome('ATTEMPTED');
                        setCallNote('');
                      }}
                      className="btn-secondary text-xs py-1.5 px-3 text-navy-800 border-slate-300"
                    >
                      <PhoneCall className="h-3.5 w-3.5 text-tealcare-600" />
                      {t('alerts.callPatient')}
                    </button>
                    {(alert.status === 'NEW' || alert.status === 'AWAITING_CONFIRMATION') && (
                      <button
                        disabled={busyId === alert.id}
                        onClick={() => act(alert.id, 'acknowledge')}
                        className="btn-primary text-xs py-1.5 px-3"
                      >
                        {t('alerts.acknowledge')}
                      </button>
                    )}
                    {(alert.status === 'NEW' || alert.status === 'ACKNOWLEDGED') && (
                      <button
                        disabled={busyId === alert.id}
                        onClick={() => act(alert.id, 'review')}
                        className="btn-teal text-xs py-1.5 px-3"
                      >
                        {t('alerts.markReviewed')}
                      </button>
                    )}
                    {alert.status !== 'CLOSED' && (
                      <button
                        disabled={busyId === alert.id}
                        onClick={() => act(alert.id, 'close')}
                        className="btn-secondary text-xs py-1.5 px-3"
                      >
                        {t('alerts.close')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(auditModal)}
        onClose={() => setAuditModal(null)}
        title={t('alerts.auditTrail')}
        description={auditModal?.alert.title}
        maxWidth="max-w-xl"
      >
        {auditModal && (
          <div className="space-y-3">
            {auditModal.logs.map((log) => (
              <div key={log.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-navy-800">{log.action}</span>
                  <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                </div>
                <p className="text-slate-600">{log.summary}</p>
                <p className="text-[11px] text-slate-400">
                  {log.actor?.fullName || 'System'} ({log.actor?.role || 'ENGINE'})
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(callModal)}
        onClose={() => setCallModal(null)}
        title={t('call.modalTitle')}
        description={callModal ? `${callModal.patient?.user.fullName} · ${callModal.title}` : undefined}
      >
        <form onSubmit={submitFollowUpCall} className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {t('call.disclaimer')}
          </div>
          <div>
            <label htmlFor="call-outcome" className="label-text">{t('call.outcomeLabel')}</label>
            <select
              id="call-outcome"
              value={callOutcome}
              onChange={(e) => setCallOutcome(e.target.value as CallOutcome)}
              className="input-field"
            >
              <option value="ATTEMPTED">{t('call.ATTEMPTED')}</option>
              <option value="COMPLETED">{t('call.COMPLETED')}</option>
              <option value="UNSUCCESSFUL">{t('call.UNSUCCESSFUL')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="call-note" className="label-text">{t('call.noteLabel')}</label>
            <textarea
              id="call-note"
              rows={3}
              value={callNote}
              onChange={(e) => setCallNote(e.target.value)}
              className="input-field resize-none"
              placeholder={t('call.notePlaceholder')}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCallModal(null)} className="btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={callBusy} className="btn-teal">
              <PhoneCall className="h-4 w-4" />
              {callBusy ? t('common.saving') : t('call.saveBtn')}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
