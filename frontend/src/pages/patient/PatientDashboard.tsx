import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  Droplets,
  HeartPulse,
  Mail,
  MessageSquareText,
  PlusCircle,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { InlineAlert, LoadingState, StatCard, EmptyState } from '../../components/ui/Common';
import {
  AlertStatusBadge,
  AlertTypeBadge,
  Badge,
  MeasurementStatusBadge,
  ReminderStatusBadge,
  SourceBadge,
} from '../../components/ui/Badge';
import { TrendCharts } from '../../components/charts/TrendCharts';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import {
  AlertItem,
  EmailNotificationLogItem,
  InAppNotification,
  Measurement,
  MeasurementConfirmation,
  PatientProfile,
  ReminderItem,
  TrendResponse,
} from '../../types';
import { formatDateTime, formatRelativeTime } from '../../lib/utils';

interface PatientFollowUpNote {
  id: string;
  category: string;
  content: string;
  createdAt: string;
  clinician: {
    specialty?: string;
    user: { fullName: string };
  };
}

interface DashboardData {
  profile: PatientProfile;
  latestOverall: Measurement | null;
  latestByType: Record<string, Measurement>;
  recentMeasurements?: Measurement[];
  pendingConfirmationsCount: number;
  pendingConfirmations: MeasurementConfirmation[];
  missingCount?: number;
  overdueCount?: number;
  pendingDueCount?: number;
  missingOrOverdueCount: number;
  reminders: ReminderItem[];
  recentAlerts: AlertItem[];
  recentFollowUpNotes?: PatientFollowUpNote[];
  recentEmailLogs?: EmailNotificationLogItem[];
  emailMode?: 'smtp' | 'demo';
  notifications?: InAppNotification[];
  unreadNotificationsCount?: number;
  generatedAt?: string;
}

export function PatientDashboard() {
  const { t } = useLanguage();
  const [data, setData] = useState<DashboardData | null>(null);
  const [trends, setTrends] = useState<TrendResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const load = useCallback(async (isManualRefresh = false) => {
    try {
      if (isManualRefresh) setRefreshing(true);
      setError(null);
      const [dash, trendData] = await Promise.all([
        api.get<DashboardData>('/patient/dashboard'),
        api.get<TrendResponse>('/patient/trends?granularity=daily'),
      ]);
      setData(dash);
      setTrends(trendData);
      setLastUpdated(dash.generatedAt ? new Date(dash.generatedAt) : new Date());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep updates fresh when the user returns to this tab or window
  useEffect(() => {
    const onFocus = () => {
      void load(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load(false);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [load]);

  const handleConfirm = async (measurementId: string, action: 'CONFIRM' | 'REPORT_INCORRECT') => {
    setActionBusy(measurementId);
    setFeedback(null);
    try {
      await api.post(`/patient/measurements/${measurementId}/confirm`, {
        action,
        note:
          action === 'CONFIRM'
            ? 'Confirmed via patient dashboard.'
            : 'Patient reported this reading may be incorrect via dashboard.',
      });
      setFeedback(
        action === 'CONFIRM' ? t('patientDash.confirmSuccess') : t('patientDash.incorrectSuccess')
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update confirmation.');
    } finally {
      setActionBusy(null);
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`, {});
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark notification as read.');
    }
  };

  const acknowledgeNotification = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/acknowledge`, {});
      setFeedback(t('patientDash.ackSuccess'));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to acknowledge notification.');
    }
  };

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read-all', {});
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark notifications as read.');
    }
  };

  if (loading) {
    return (
      <DashboardLayout title={t('nav.dashboard')}>
        <LoadingState label={t('patientDash.loading')} />
      </DashboardLayout>
    );
  }

  const latestSys = data?.latestByType?.SYSTOLIC_BP;
  const latestDia = data?.latestByType?.DIASTOLIC_BP;
  const latestGlucose = data?.latestByType?.BLOOD_GLUCOSE;
  const latestHr = data?.latestByType?.HEART_RATE;

  const bpDisplay =
    latestSys || latestDia
      ? `${latestSys?.value ?? '—'} / ${latestDia?.value ?? '—'} mmHg`
      : t('common.noReading');
  const bpSub = latestSys
    ? `${formatRelativeTime(latestSys.measuredAt)}`
    : t('patientDash.firstBP');

  const allNotifications = data?.notifications ?? [];
  const unreadNotifications = allNotifications.filter((n) => !n.isRead);
  const assignments = data?.profile.assignments ?? [];
  const hasAssignedClinician = assignments.length > 0;

  const reminders = data?.reminders ?? [];
  const missingCount =
    data?.missingCount ?? reminders.filter((r) => !r.lastMeasurementAt && r.status !== 'DISMISSED').length;
  const overdueCount =
    data?.overdueCount ?? reminders.filter((r) => Boolean(r.lastMeasurementAt) && r.status === 'OVERDUE').length;
  const pendingDueCount =
    data?.pendingDueCount ?? reminders.filter((r) => r.status === 'PENDING').length;
  const missingOrOverdueItems = reminders.filter(
    (r) => r.status !== 'DISMISSED' && (!r.lastMeasurementAt || r.status === 'OVERDUE')
  );
  const totalAttentionCount = missingCount + overdueCount;

  const recentMeasurements = data?.recentMeasurements ?? [];
  const followUpNotes = data?.recentFollowUpNotes ?? [];
  const emailLogs = data?.recentEmailLogs ?? [];

  return (
    <DashboardLayout
      title={`${t('patientDash.welcome')}, ${data?.profile.user?.fullName || ''}`}
      subtitle={`${data?.profile.patientCode} · ${data?.profile.primaryCondition}${
        lastUpdated ? ` · ${t('common.lastUpdated')}: ${formatRelativeTime(lastUpdated)}` : ''
      }`}
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            className="btn-secondary text-xs sm:text-sm"
            aria-label={t('common.refresh')}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">
              {refreshing ? t('common.refreshing') : t('common.refresh')}
            </span>
          </button>
          <Link to="/patient/measurements/new" className="btn-primary text-xs sm:text-sm">
            <PlusCircle className="h-4 w-4" />
            {t('nav.logMeasurement')}
          </Link>
        </div>
      }
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />}

      {/* Unread In-App Reminder Notifications */}
      {data && unreadNotifications.length > 0 && (
        <div className="rounded-2xl border border-brand-200 bg-brand-50/80 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                <Bell className="h-4.5 w-4.5" />
              </div>
              <h2 className="text-sm font-bold text-navy-800">
                {t('patientDash.notificationsTitle')} ({unreadNotifications.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={markAllRead}
              className="btn-secondary text-xs py-1.5 px-3"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {t('common.markAllRead')}
            </button>
          </div>
          <div className="space-y-2">
            {unreadNotifications.map((n) => (
              <div
                key={n.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-white border border-brand-200 px-4 py-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-navy-800">{n.title}</span>
                    <Badge variant={n.type === 'REMINDER_SECOND' ? 'amber' : 'blue'}>
                      {n.type === 'REMINDER_SECOND' ? '2nd Reminder' : 'Reminder'}
                    </Badge>
                    {n.acknowledgedAt && <Badge variant="teal">{t('common.acknowledged')}</Badge>}
                  </div>
                  <p className="text-xs text-slate-600">{n.message}</p>
                  <p className="text-[11px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Link
                    to={
                      n.reminder?.measurementType
                        ? `/patient/measurements/new?type=${n.reminder.measurementType}`
                        : '/patient/measurements/new'
                    }
                    className="btn-primary text-xs py-1.5 px-3"
                  >
                    {t('common.logNow')}
                  </Link>
                  {!n.acknowledgedAt && (
                    <button
                      type="button"
                      onClick={() => acknowledgeNotification(n.id)}
                      className="btn-teal text-xs py-1.5 px-2.5"
                    >
                      {t('common.acknowledge')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="btn-secondary text-xs py-1.5 px-2.5"
                  >
                    {t('common.markRead')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending Confirmation Action Banner */}
      {data && data.pendingConfirmationsCount > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-amber-900">
                {data.pendingConfirmationsCount} {t('patientDash.confirmBannerTitle')}
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                {t('patientDash.confirmBannerDesc')}
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {data.pendingConfirmations.map((c) => {
              const m = c.measurement;
              if (!m) return null;
              return (
                <div
                  key={c.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-white border border-amber-200 px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-navy-800">
                        {t(`measurement.${m.type}` as any)}: {m.value} {m.unit}
                      </span>
                      <SourceBadge sourceType={m.sourceType} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDateTime(m.measuredAt)}
                      {c.reason ? ` · ${c.reason}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      disabled={actionBusy === m.id}
                      onClick={() => handleConfirm(m.id, 'CONFIRM')}
                      className="btn-teal text-xs py-1.5 px-3"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('patientDash.confirmBtn')}
                    </button>
                    <button
                      disabled={actionBusy === m.id}
                      onClick={() => handleConfirm(m.id, 'REPORT_INCORRECT')}
                      className="btn-secondary text-xs py-1.5 px-3 text-rose-700 border-rose-200 hover:bg-rose-50"
                    >
                      {t('patientDash.incorrectBtn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label={t('patientDash.latestBP')}
          value={bpDisplay}
          subtext={bpSub}
          icon={Activity}
          accent="blue"
          badge={latestSys ? <SourceBadge sourceType={latestSys.sourceType} /> : undefined}
        />
        <StatCard
          label={t('patientDash.latestGlucose')}
          value={latestGlucose ? `${latestGlucose.value} ${latestGlucose.unit}` : t('common.noReading')}
          subtext={latestGlucose ? formatRelativeTime(latestGlucose.measuredAt) : t('common.notYetSubmitted')}
          icon={Droplets}
          accent="teal"
          badge={latestGlucose ? <SourceBadge sourceType={latestGlucose.sourceType} /> : undefined}
        />
        <StatCard
          label={t('patientDash.latestHR')}
          value={latestHr ? `${latestHr.value} ${latestHr.unit}` : t('common.noReading')}
          subtext={latestHr ? formatRelativeTime(latestHr.measuredAt) : t('common.notYetSubmitted')}
          icon={HeartPulse}
          accent="red"
          badge={latestHr ? <SourceBadge sourceType={latestHr.sourceType} /> : undefined}
        />
        <StatCard
          label={t('patientDash.lastRecorded')}
          value={data?.latestOverall ? formatRelativeTime(data.latestOverall.measuredAt) : t('common.never')}
          subtext={
            data?.latestOverall
              ? `${t(`measurement.${data.latestOverall.type}.short` as any)} · ${formatDateTime(data.latestOverall.measuredAt)}`
              : t('patientDash.logToBegin')
          }
          icon={Clock}
          accent="navy"
          badge={data?.latestOverall ? <SourceBadge sourceType={data.latestOverall.sourceType} /> : undefined}
        />
      </div>

      {/* Status Overview Row (Pending Confirmations, Missing/Overdue, Assigned Care Team) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Pending Confirmations */}
        <Link
          to="/patient/alerts"
          className="card p-5 flex flex-col justify-between gap-3 hover:shadow-cardHover transition"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('patientDash.pendingConfirmations')}
              </p>
              <p className="text-2xl font-bold text-navy-800 mt-1">
                {data?.pendingConfirmationsCount ?? 0}
              </p>
            </div>
            <Badge variant={(data?.pendingConfirmationsCount ?? 0) > 0 ? 'amber' : 'teal'}>
              {(data?.pendingConfirmationsCount ?? 0) > 0
                ? t('patientDash.actionNeeded')
                : t('patientDash.clear')}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            {t('common.viewAll')} →
          </p>
        </Link>

        {/* Missing / Overdue Breakdown */}
        <div className="card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('patientDash.missingOverdue')}
              </p>
              <p className="text-2xl font-bold text-navy-800 mt-1">{totalAttentionCount}</p>
            </div>
            <Badge variant={totalAttentionCount > 0 ? 'amber' : 'teal'}>
              {totalAttentionCount > 0 ? t('patientDash.reminderActive') : t('patientDash.upToDate')}
            </Badge>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-md bg-rose-50 text-rose-700 px-2 py-0.5 font-semibold">
              {t('patientDash.missingCountLabel')}: {missingCount}
            </span>
            <span className="rounded-md bg-amber-50 text-amber-800 px-2 py-0.5 font-semibold">
              {t('patientDash.overdueCountLabel')}: {overdueCount}
            </span>
            <span className="rounded-md bg-brand-50 text-brand-700 px-2 py-0.5 font-semibold">
              {t('patientDash.dueSoonLabel')}: {pendingDueCount}
            </span>
          </div>

          {missingOrOverdueItems.length > 0 && (
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <p className="text-[11px] text-slate-600 truncate">
                {missingOrOverdueItems
                  .slice(0, 3)
                  .map((r) => t(`measurement.${r.measurementType}.short` as any))
                  .join(', ')}
                {missingOrOverdueItems.length > 3 ? ` +${missingOrOverdueItems.length - 3}` : ''}
              </p>
              <Link
                to={`/patient/measurements/new?type=${missingOrOverdueItems[0].measurementType}`}
                className="text-[11px] font-bold text-brand-600 hover:underline shrink-0"
              >
                {t('common.logNow')} →
              </Link>
            </div>
          )}
        </div>

        {/* Assigned Care Team Card */}
        <div className="card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-brand-600 shrink-0" />
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {t('patientDash.assignedCareTeam')}
              </p>
            </div>
            <Badge variant={hasAssignedClinician ? 'teal' : 'amber'}>
              {hasAssignedClinician ? t('patientDash.connected') : t('common.unassigned')}
            </Badge>
          </div>

          {!hasAssignedClinician ? (
            <div className="space-y-1">
              <p className="text-sm font-bold text-navy-800">{t('patientDash.notYetAssigned')}</p>
              <p className="text-xs text-slate-500">{t('patientDash.noClinicianDesc')}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {assignments.slice(0, 2).map((a) => (
                <div
                  key={a.clinician.id}
                  className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-sm font-bold text-navy-800 truncate">
                      {a.clinician.user.fullName}
                    </p>
                    {a.isPrimary && <Badge variant="blue">{t('common.primary')}</Badge>}
                  </div>
                  <p className="text-[11px] text-slate-600 truncate">
                    {a.clinician.specialty}
                    {a.clinician.department ? ` · ${a.clinician.department}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{a.clinician.user.email}</p>
                </div>
              ))}
              {assignments.length > 2 && (
                <Link
                  to="/patient/profile"
                  className="text-[11px] font-semibold text-brand-600 hover:underline inline-block"
                >
                  +{assignments.length - 2} {t('patientDash.careTeamMembers')}
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Measurement Reminders & Recent Submitted Readings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Measurement Reminders (Full Missing/Overdue Panel) */}
        <div className="xl:col-span-7 card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
                <Clock className="h-4.5 w-4.5 text-amber-600" />
                {t('patientDash.remindersTitle')}
              </h2>
              <Badge variant="blue">{t('missing.doctorAssignedBadge')}</Badge>
            </div>
            <Link to="/patient/devices" className="text-xs font-semibold text-brand-600 hover:underline">
              {t('patientDash.manageDevices')}
            </Link>
          </div>

          {reminders.length === 0 ? (
            <EmptyState
              icon={Clock}
              title={t('missing.noneAssignedPatientTitle')}
              description={t('missing.noneAssignedPatientDesc')}
            />
          ) : (
            <div className="space-y-2.5">
              {reminders.map((r) => {
                const needsAction = !r.lastMeasurementAt || r.status === 'OVERDUE' || r.status === 'PENDING';
                return (
                  <div
                    key={r.id}
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      !r.lastMeasurementAt
                        ? 'border-rose-200 bg-rose-50/40'
                        : r.status === 'OVERDUE'
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-navy-800">
                          {t(`measurement.${r.measurementType}` as any)}
                        </p>
                        <ReminderStatusBadge status={r.status} hasData={Boolean(r.lastMeasurementAt)} />
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{r.message}</p>
                      <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-500">
                        {r.assignedByClinician && (
                          <span className="font-medium text-brand-700">
                            {t('missing.assignedBy')}: {r.assignedByClinician.user.fullName}
                          </span>
                        )}
                        <span>
                          {t('patientDash.everyHours')} {r.expectedFrequencyHours}h
                        </span>
                        <span>
                          {t('patientDash.dueLabel')}: {formatDateTime(r.dueAt)}
                        </span>
                        <span>
                          {t('missing.attempts')}: {r.reminderAttempts ?? 0} / 2
                        </span>
                        <span>
                          {r.lastMeasurementAt
                            ? `${formatRelativeTime(r.lastMeasurementAt)}`
                            : t('common.notYetSubmitted')}
                        </span>
                      </div>
                    </div>
                    {needsAction && (
                      <Link
                        to={`/patient/measurements/new?type=${r.measurementType}`}
                        className="btn-primary text-xs py-1.5 px-3 shrink-0 self-start sm:self-center"
                      >
                        {t('common.logNow')}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <p className="text-[11px] text-slate-500">{t('patientDash.missingNote')}</p>
        </div>

        {/* Recent Submitted Readings (includes Weight, SpO2, etc.) */}
        <div className="xl:col-span-5 card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
              <Activity className="h-4.5 w-4.5 text-tealcare-600" />
              {t('patientDash.recentReadingsTitle')}
            </h2>
            <Link to="/patient/history" className="text-xs font-semibold text-brand-600 hover:underline">
              {t('common.viewAll')}
            </Link>
          </div>

          {recentMeasurements.length === 0 ? (
            <EmptyState
              icon={Activity}
              title={t('patientDash.noRecentReadings')}
              description={t('patientDash.logToBegin')}
            />
          ) : (
            <div className="space-y-2.5">
              {recentMeasurements.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                    m.isAbnormal ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-navy-800 truncate">
                      {t(`measurement.${m.type}.short` as any)}:{' '}
                      <span className={m.isAbnormal ? 'text-rose-700' : 'text-navy-800'}>
                        {m.value} {m.unit}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(m.measuredAt)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <SourceBadge sourceType={m.sourceType} />
                    <MeasurementStatusBadge status={m.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Trend Preview */}
      {trends && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-navy-800">{t('patientDash.recentTrends')}</h2>
            <Link to="/patient/history" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline">
              {t('patientDash.fullHistory')}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <TrendCharts trends={trends} compact />
        </div>
      )}

      {/* Alerts + Recent Updates (Care Team Notes, Notification History, Email Status) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
              <Bell className="h-4.5 w-4.5 text-brand-600" />
              {t('patientDash.recentAlerts')}
            </h2>
            <Link to="/patient/alerts" className="text-xs font-semibold text-brand-600 hover:underline">
              {t('common.viewAll')}
            </Link>
          </div>

          {!data || data.recentAlerts.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title={t('patientDash.noRecentAlerts')}
              description={t('patientDash.noRecentAlertsDesc')}
            />
          ) : (
            <div className="space-y-3">
              {data.recentAlerts.map((alert) => (
                <div key={alert.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-navy-800">{alert.title}</span>
                      <AlertTypeBadge alertType={alert.alertType} />
                    </div>
                    <AlertStatusBadge status={alert.status} />
                  </div>
                  <p className="text-xs text-slate-600">
                    {alert.alertType !== 'MISSED_READING' && alert.value !== null ? (
                      <>
                        <strong>{alert.value} {alert.unit}</strong> · {alert.thresholdSummary}
                      </>
                    ) : (
                      alert.message
                    )}
                  </p>
                  <p className="text-[11px] text-slate-400">{formatDateTime(alert.createdAt)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Updates: Follow-Up Notes + Notification History + Email Logs */}
        <div className="card p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
              <MessageSquareText className="h-4.5 w-4.5 text-brand-600" />
              {t('patientDash.followUpNotesTitle')}
            </h2>
            {followUpNotes.length === 0 ? (
              <p className="text-xs text-slate-500">{t('patientDash.noFollowUpNotes')}</p>
            ) : (
              <div className="space-y-2.5">
                {followUpNotes.map((note) => (
                  <div key={note.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <Badge variant="blue">{note.category.replace(/_/g, ' ')}</Badge>
                      <span className="text-[11px] text-slate-400">{formatDateTime(note.createdAt)}</span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{note.content}</p>
                    <p className="text-[11px] text-slate-500">— {note.clinician.user.fullName}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-sm font-bold text-navy-800 flex items-center gap-2">
              <Bell className="h-4 w-4 text-tealcare-600" />
              {t('patientDash.remindersHistory')} ({allNotifications.length})
            </h3>
            {allNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">{t('patientDash.noNotifications')}</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {allNotifications.map((n) => (
                  <div key={n.id} className="rounded-xl border border-slate-200 px-3 py-2 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-navy-800">{n.title}</span>
                      <div className="flex items-center gap-1">
                        {n.acknowledgedAt ? (
                          <Badge variant="teal">{t('common.acknowledged')}</Badge>
                        ) : (
                          <Badge variant={n.isRead ? 'slate' : 'blue'}>
                            {n.isRead ? t('common.read') : t('common.unread')}
                          </Badge>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-600">{n.message}</p>
                    <p className="text-[10px] text-slate-400">{formatDateTime(n.createdAt)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {emailLogs.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-navy-800 flex items-center gap-2">
                  <Mail className="h-4 w-4 text-amber-600" />
                  {t('email.logTitle')}
                </h3>
                <Badge variant={data?.emailMode === 'smtp' ? 'teal' : 'amber'}>
                  {data?.emailMode === 'smtp' ? t('email.smtpModeBadge') : t('email.demoModeBadge')}
                </Badge>
              </div>
              <div className="space-y-1.5">
                {emailLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[11px]"
                  >
                    <span className="text-slate-700 truncate">{log.subject}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <Badge variant={log.status === 'SENT' ? 'teal' : log.status === 'FAILED' ? 'red' : 'amber'}>
                        {t(`email.${log.status}` as any)}
                      </Badge>
                      <span className="text-slate-400 hidden sm:inline">
                        {formatDateTime(log.sentAt || log.failedAt || log.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
