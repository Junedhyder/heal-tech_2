import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarClock, Clock, Mail, PhoneCall, Play, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { EmptyState, InlineAlert, LoadingState, Modal } from '../../components/ui/Common';
import { Badge, ReminderStatusBadge } from '../../components/ui/Badge';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { CallOutcome, EmailNotificationLogItem, MeasurementType, ReminderItem } from '../../types';
import { formatDateTime, MEASUREMENT_LABELS } from '../../lib/utils';

interface PatientOption {
  id: string;
  fullName: string;
  patientCode: string;
}

export function MissingDataPage() {
  const { t } = useLanguage();
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailNotificationLogItem[]>([]);
  const [emailMode, setEmailMode] = useState<'smtp' | 'demo'>('demo');
  const [filter, setFilter] = useState<'ALL' | 'OVERDUE' | 'NO_MEASUREMENT'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  // Assign new reminder modal
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignPatientId, setAssignPatientId] = useState('');
  const [assignType, setAssignType] = useState<MeasurementType>('SYSTOLIC_BP');
  const [assignFreq, setAssignFreq] = useState(24);
  const [assignTime, setAssignTime] = useState('09:00');
  const [assignFirstDelay, setAssignFirstDelay] = useState(30);
  const [assignSecondDelay, setAssignSecondDelay] = useState(60);
  const [assignEscDelay, setAssignEscDelay] = useState(60);
  const [assignBusy, setAssignBusy] = useState(false);

  // Schedule config modal
  const [scheduleTarget, setScheduleTarget] = useState<ReminderItem | null>(null);
  const [freqHours, setFreqHours] = useState(24);
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [firstDelay, setFirstDelay] = useState(30);
  const [secondDelay, setSecondDelay] = useState(60);
  const [escalationDelay, setEscalationDelay] = useState(60);
  const [isEnabled, setIsEnabled] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Demo follow-up call modal
  const [callTarget, setCallTarget] = useState<ReminderItem | null>(null);
  const [callOutcome, setCallOutcome] = useState<CallOutcome>('ATTEMPTED');
  const [callNote, setCallNote] = useState('');
  const [callBusy, setCallBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [res, emailRes, patRes] = await Promise.all([
        api.get<{ reminders: ReminderItem[] }>('/reminders'),
        api.get<{ emailMode: 'smtp' | 'demo'; emailLogs: EmailNotificationLogItem[] }>(
          '/notifications/emails'
        ),
        api.get<{ patients: PatientOption[] }>('/clinician/patients'),
      ]);
      setReminders(res.reminders);
      setEmailMode(emailRes.emailMode);
      setEmailLogs(emailRes.emailLogs);
      setPatients(patRes.patients);
      if (!assignPatientId && patRes.patients.length > 0) {
        setAssignPatientId(patRes.patients[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load missing measurement reminders.');
    } finally {
      setLoading(false);
    }
  }, [assignPatientId]);

  const handleAssignReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignPatientId) return;
    setAssignBusy(true);
    setError(null);
    try {
      await api.put('/reminders/schedule', {
        patientId: assignPatientId,
        measurementType: assignType,
        expectedFrequencyHours: Number(assignFreq),
        scheduledTime: assignTime || null,
        firstReminderDelayMinutes: Number(assignFirstDelay),
        secondReminderDelayMinutes: Number(assignSecondDelay),
        escalationDelayMinutes: Number(assignEscDelay),
        isScheduleEnabled: true,
      });
      setFeedback(t('missing.assignedMsg'));
      setAssignOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not assign reminder.');
    } finally {
      setAssignBusy(false);
    }
  };

  const handleRemoveReminder = async (id: string) => {
    setError(null);
    try {
      await api.delete(`/reminders/${id}`);
      setFeedback(t('missing.removedMsg'));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove reminder.');
    }
  };

  useEffect(() => {
    load();
  }, [load]);

  const sendReminder = async (id: string) => {
    try {
      await api.patch(`/reminders/${id}`, { sendReminder: true });
      setFeedback('Follow-up reminder marked as sent (non-clinical reminder workflow).');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update reminder.');
    }
  };

  const runEscalationCheck = async () => {
    setChecking(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{
        summary: {
          checked: number;
          firstRemindersSent: number;
          secondRemindersSent: number;
          escalationsCreated: number;
          cancelledOnCheck: number;
        };
      }>('/reminders/run-check', {});
      const s = res.summary;
      setFeedback(
        `Checked ${s.checked} schedules · 1st reminders: ${s.firstRemindersSent}, 2nd reminders: ${s.secondRemindersSent}, escalations created: ${s.escalationsCreated}, cancelled: ${s.cancelledOnCheck}.`
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to run reminder check.');
    } finally {
      setChecking(false);
    }
  };

  const openScheduleModal = (r: ReminderItem) => {
    setScheduleTarget(r);
    setFreqHours(r.expectedFrequencyHours || 24);
    setScheduledTime(r.scheduledTime || '09:00');
    setFirstDelay(r.firstReminderDelayMinutes ?? 30);
    setSecondDelay(r.secondReminderDelayMinutes ?? 60);
    setEscalationDelay(r.escalationDelayMinutes ?? 60);
    setIsEnabled(r.isScheduleEnabled !== false);
  };

  const saveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;
    setSavingSchedule(true);
    setError(null);
    try {
      await api.put('/reminders/schedule', {
        patientId: scheduleTarget.patientId,
        measurementType: scheduleTarget.measurementType,
        expectedFrequencyHours: Number(freqHours),
        scheduledTime: scheduledTime || null,
        firstReminderDelayMinutes: Number(firstDelay),
        secondReminderDelayMinutes: Number(secondDelay),
        escalationDelayMinutes: Number(escalationDelay),
        isScheduleEnabled: isEnabled,
      });
      setFeedback(t('missing.scheduleSaved'));
      setScheduleTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save reading schedule.');
    } finally {
      setSavingSchedule(false);
    }
  };

  const saveDemoCall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!callTarget) return;
    setCallBusy(true);
    setError(null);
    try {
      await api.post(`/clinician/patients/${callTarget.patientId}/follow-up-calls`, {
        outcome: callOutcome,
        note: callNote || `Missed reading outreach for ${callTarget.measurementType}.`,
      });
      setFeedback(t('call.savedMsg'));
      setCallTarget(null);
      setCallNote('');
      setCallOutcome('ATTEMPTED');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not record demo follow-up call.');
    } finally {
      setCallBusy(false);
    }
  };

  const filtered = reminders.filter((r) => {
    if (filter === 'OVERDUE') return r.status === 'OVERDUE' || r.status === 'PENDING';
    if (filter === 'NO_MEASUREMENT') return !r.lastMeasurementAt;
    return true;
  });

  return (
    <DashboardLayout
      title={t('missing.title')}
      subtitle={t('missing.subtitle')}
      actions={
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAssignOpen(true)}
            disabled={patients.length === 0}
            className="btn-teal text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('missing.assignBtn')}
          </button>
          <button
            type="button"
            onClick={runEscalationCheck}
            disabled={checking}
            className="btn-primary text-xs"
          >
            <Play className="h-3.5 w-3.5" />
            {checking ? t('missing.checkingBtn') : t('missing.runCheckBtn')}
          </button>
        </div>
      }
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />}

      <div className="card p-4 flex items-center justify-between flex-wrap gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {[
            { id: 'ALL', label: t('missing.allTracked') },
            { id: 'OVERDUE', label: t('missing.overdueTab') },
            { id: 'NO_MEASUREMENT', label: t('missing.neverSubmitted') },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id as any)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === tab.id ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Badge variant="amber">{t('missing.workflowBadge')}</Badge>
      </div>

      {loading ? (
        <LoadingState label={t('common.loading')} />
      ) : filtered.length === 0 ? (
        <div className="card p-6">
          <EmptyState
            icon={Clock}
            title={t('missing.noneAssignedClinicianTitle')}
            description={t('missing.noneAssignedClinicianDesc')}
            action={
              patients.length > 0 ? (
                <button type="button" onClick={() => setAssignOpen(true)} className="btn-primary text-xs">
                  <Plus className="h-3.5 w-3.5" />
                  {t('missing.assignBtn')}
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('patients.colPatient')}</th>
                  <th className="px-5 py-3">{t('entry.typeLabel')}</th>
                  <th className="px-5 py-3">{t('patients.colLastReading')}</th>
                  <th className="px-5 py-3">{t('common.status')}</th>
                  <th className="px-5 py-3">{t('missing.attempts')}</th>
                  <th className="px-5 py-3 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/clinician/patients/${r.patientId}`}
                        className="font-bold text-navy-800 hover:text-brand-600"
                      >
                        {r.patient?.fullName}
                      </Link>
                      <p className="text-[11px] text-slate-500">{r.patient?.patientCode}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-700">
                        {t(`measurement.${r.measurementType}` as any)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {r.expectedFrequencyHours}h{r.scheduledTime ? ` · ${r.scheduledTime}` : ''} · {t('alerts.dueAt')}: {formatDateTime(r.dueAt)}
                        {r.assignedByClinician ? ` · ${t('missing.assignedBy')}: ${r.assignedByClinician.user.fullName}` : ''}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      {r.lastMeasurementAt ? formatDateTime(r.lastMeasurementAt) : t('status.NO_MEASUREMENT')}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <ReminderStatusBadge status={r.status} hasData={Boolean(r.lastMeasurementAt)} />
                        {r.escalatedAt && <Badge variant="red">{t('missing.escalated')}</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                      <span className="font-semibold">{r.reminderAttempts ?? 0}</span> / 2
                      {r.lastRemindedAt && (
                        <p className="text-[10px] text-slate-400">{formatDateTime(r.lastRemindedAt)}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openScheduleModal(r)}
                          className="btn-secondary text-xs py-1 px-2.5"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          {t('missing.configureSchedule')}
                        </button>
                        {(r.status === 'OVERDUE' || r.status === 'PENDING') && (
                          <>
                            <button
                              onClick={() => sendReminder(r.id)}
                              className="btn-secondary text-xs py-1 px-2.5"
                            >
                              <Bell className="h-3.5 w-3.5" />
                              {t('missing.logReminderSent')}
                            </button>
                            <button
                              onClick={() => {
                                setCallTarget(r);
                                setCallOutcome('ATTEMPTED');
                                setCallNote('');
                              }}
                              className="btn-teal text-xs py-1 px-2.5"
                            >
                              <PhoneCall className="h-3.5 w-3.5" />
                              {t('missing.callPatient')}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveReminder(r.id)}
                          className="btn-secondary text-xs py-1 px-2 text-rose-700 border-rose-200 hover:bg-rose-50"
                          title={t('missing.removeBtn')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Email Delivery Log */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-navy-800 flex items-center gap-2">
            <Mail className="h-4 w-4 text-tealcare-600" />
            {t('email.logTitle')}
          </h2>
          <Badge variant={emailMode === 'smtp' ? 'teal' : 'amber'}>
            {emailMode === 'smtp' ? t('email.smtpModeBadge') : t('email.demoModeBadge')}
          </Badge>
        </div>
        {emailLogs.length === 0 ? (
          <p className="text-xs text-slate-500">{t('email.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2">{t('email.recipient')}</th>
                  <th className="px-4 py-2">{t('email.template')}</th>
                  <th className="px-4 py-2">{t('email.subject')}</th>
                  <th className="px-4 py-2">{t('common.language')}</th>
                  <th className="px-4 py-2">{t('common.status')}</th>
                  <th className="px-4 py-2">{t('email.timestamp')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2 font-medium text-navy-800 whitespace-nowrap">{log.recipientEmail}</td>
                    <td className="px-4 py-2 font-mono text-[10px] text-slate-500 whitespace-nowrap">{log.templateType}</td>
                    <td className="px-4 py-2 text-slate-600 max-w-xs truncate">
                      {log.subject}
                      {log.errorMessage && <span className="block text-rose-600 text-[10px]">{log.errorMessage}</span>}
                    </td>
                    <td className="px-4 py-2 font-mono uppercase text-slate-500">{log.language}</td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <Badge variant={log.status === 'SENT' ? 'teal' : log.status === 'FAILED' ? 'red' : 'amber'}>
                        {t(`email.${log.status}` as any)}
                      </Badge>
                    </td>
                    <td className="px-4 py-2 text-slate-400 whitespace-nowrap">
                      {formatDateTime(log.sentAt || log.failedAt || log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assign New Reminder Modal */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={t('missing.assignModalTitle')}
        description={t('missing.assignModalDesc')}
      >
        <form onSubmit={handleAssignReminder} className="space-y-4">
          <div>
            <label htmlFor="new-rem-pat" className="label-text">{t('missing.selectPatient')}</label>
            <select
              id="new-rem-pat"
              required
              value={assignPatientId}
              onChange={(e) => setAssignPatientId(e.target.value)}
              className="input-field"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.patientCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-rem-type" className="label-text">{t('entry.typeLabel')}</label>
            <select
              id="new-rem-type"
              value={assignType}
              onChange={(e) => setAssignType(e.target.value as MeasurementType)}
              className="input-field"
            >
              {Object.keys(MEASUREMENT_LABELS).map((k) => (
                <option key={k} value={k}>
                  {t(`measurement.${k}` as any)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-rem-freq" className="label-text">{t('missing.frequencyHours')}</label>
              <input
                id="new-rem-freq"
                type="number"
                min={1}
                max={720}
                required
                value={assignFreq}
                onChange={(e) => setAssignFreq(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="new-rem-time" className="label-text">{t('missing.scheduledTime')}</label>
              <input
                id="new-rem-time"
                type="time"
                value={assignTime}
                onChange={(e) => setAssignTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="new-rem-d1" className="label-text">{t('missing.firstDelay')}</label>
              <input
                id="new-rem-d1"
                type="number"
                min={0}
                max={10080}
                required
                value={assignFirstDelay}
                onChange={(e) => setAssignFirstDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="new-rem-d2" className="label-text">{t('missing.secondDelay')}</label>
              <input
                id="new-rem-d2"
                type="number"
                min={0}
                max={10080}
                required
                value={assignSecondDelay}
                onChange={(e) => setAssignSecondDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="new-rem-esc" className="label-text">{t('missing.escalationDelay')}</label>
              <input
                id="new-rem-esc"
                type="number"
                min={0}
                max={10080}
                required
                value={assignEscDelay}
                onChange={(e) => setAssignEscDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignOpen(false)} className="btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={assignBusy} className="btn-primary">
              {assignBusy ? t('common.saving') : t('missing.assignBtn')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Schedule Config Modal */}
      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title={t('missing.scheduleModalTitle')}
        description={
          scheduleTarget
            ? `${scheduleTarget.patient?.fullName} · ${t(`measurement.${scheduleTarget.measurementType}` as any)}`
            : undefined
        }
      >
        <form onSubmit={saveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="sch-freq" className="label-text">{t('missing.frequencyHours')}</label>
              <input
                id="sch-freq"
                type="number"
                min={1}
                max={720}
                required
                value={freqHours}
                onChange={(e) => setFreqHours(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="sch-time" className="label-text">{t('missing.scheduledTime')}</label>
              <input
                id="sch-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="sch-d1" className="label-text">{t('missing.firstDelay')}</label>
              <input
                id="sch-d1"
                type="number"
                min={0}
                max={10080}
                required
                value={firstDelay}
                onChange={(e) => setFirstDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="sch-d2" className="label-text">{t('missing.secondDelay')}</label>
              <input
                id="sch-d2"
                type="number"
                min={0}
                max={10080}
                required
                value={secondDelay}
                onChange={(e) => setSecondDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="sch-esc" className="label-text">{t('missing.escalationDelay')}</label>
              <input
                id="sch-esc"
                type="number"
                min={0}
                max={10080}
                required
                value={escalationDelay}
                onChange={(e) => setEscalationDelay(Number(e.target.value))}
                className="input-field"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-brand-600"
            />
            {t('missing.enableSchedule')}
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setScheduleTarget(null)} className="btn-secondary">
              {t('common.cancel')}
            </button>
            <button type="submit" disabled={savingSchedule} className="btn-primary">
              {savingSchedule ? t('common.saving') : t('missing.saveSchedule')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Demo Follow-up Call Modal */}
      <Modal
        open={Boolean(callTarget)}
        onClose={() => setCallTarget(null)}
        title={t('call.modalTitle')}
        description={
          callTarget
            ? `${callTarget.patient?.fullName} · ${t(`measurement.${callTarget.measurementType}` as any)}`
            : undefined
        }
      >
        <form onSubmit={saveDemoCall} className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {t('call.disclaimer')}
          </div>
          <div>
            <label htmlFor="miss-call-outcome" className="label-text">{t('call.outcomeLabel')}</label>
            <select
              id="miss-call-outcome"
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
            <label htmlFor="miss-call-note" className="label-text">{t('call.noteLabel')}</label>
            <textarea
              id="miss-call-note"
              rows={3}
              value={callNote}
              onChange={(e) => setCallNote(e.target.value)}
              className="input-field resize-none"
              placeholder={t('call.notePlaceholder')}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCallTarget(null)} className="btn-secondary">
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
