import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ChevronRight, RefreshCw, Search, UserPlus, Users } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { EmptyState, InlineAlert, LoadingState, Modal } from '../../components/ui/Common';
import { Badge, SourceBadge } from '../../components/ui/Badge';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { formatRelativeTime } from '../../lib/utils';

interface PatientListItem {
  id: string;
  patientCode: string;
  fullName: string;
  email: string;
  isDemo: boolean;
  primaryCondition: string;
  lastReadingAt: string | null;
  lastReadingSummary: string | null;
  lastReadingSource: string | null;
  pendingAlertCount: number;
  overdueCount: number;
  latestStatus: 'PENDING_ALERT' | 'AWAITING_CONFIRMATION' | 'MISSING_DATA' | 'NO_DATA' | 'WITHIN_RANGE';
}

interface SearchPatientResult {
  id: string;
  patientCode: string;
  fullName: string;
  email: string;
  phone: string | null;
  isDemo: boolean;
  primaryCondition?: string;
  isAssigned: boolean;
  hasInactiveAssignment?: boolean;
}

export function PatientManagementPage() {
  const { t } = useLanguage();
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [search, setSearch] = useState('');
  const [condition, setCondition] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Patient assignment search modal state
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [assignQuery, setAssignQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchPatientResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (condition !== 'ALL') params.set('condition', condition);
      if (status !== 'ALL') params.set('status', status);

      const res = await api.get<{ patients: PatientListItem[] }>(
        `/clinician/patients?${params.toString()}`
      );
      setPatients(res.patients);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to fetch patients.');
    } finally {
      setLoading(false);
    }
  }, [search, condition, status]);

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [load]);

  const handleDirectorySearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = assignQuery.trim();
    if (!q) return;
    setSearching(true);
    setAssignError(null);
    setSearchedOnce(true);
    try {
      const res = await api.get<{ patients: SearchPatientResult[] }>(
        `/clinician/patients/search?search=${encodeURIComponent(q)}`
      );
      setSearchResults(res.patients);
    } catch (err) {
      setAssignError(err instanceof ApiError ? err.message : 'Search failed.');
    } finally {
      setSearching(false);
    }
  };

  const handleAssignPatient = async (patient: SearchPatientResult) => {
    setAssignBusyId(patient.id);
    setAssignError(null);
    setFeedback(null);
    try {
      const res = await api.post<{ reactivated: boolean }>('/clinician/patients/assign', {
        patientId: patient.id,
        isPrimary: true,
      });
      setSearchResults((prev) =>
        prev.map((p) =>
          p.id === patient.id ? { ...p, isAssigned: true, hasInactiveAssignment: false } : p
        )
      );
      setFeedback(
        res.reactivated
          ? `${patient.fullName} (${patient.patientCode}) — ${t('patients.reactivateSuccess')}`
          : `${patient.fullName} (${patient.patientCode}) — ${t('patients.assignSuccess')}`
      );
      await load();
    } catch (err) {
      setAssignError(err instanceof ApiError ? err.message : 'Could not assign patient.');
    } finally {
      setAssignBusyId(null);
    }
  };

  const renderStatusBadge = (s: PatientListItem['latestStatus']) => {
    switch (s) {
      case 'AWAITING_CONFIRMATION':
        return <Badge variant="amber">{t('status.AWAITING_CONFIRMATION')}</Badge>;
      case 'PENDING_ALERT':
        return <Badge variant="red">{t('patients.pendingAlert')}</Badge>;
      case 'MISSING_DATA':
        return <Badge variant="blue">{t('patients.overdueReading')}</Badge>;
      case 'NO_DATA':
        return <Badge variant="slate">{t('patients.noMeasurements')}</Badge>;
      default:
        return <Badge variant="teal">{t('patients.withinRange')}</Badge>;
    }
  };

  return (
    <DashboardLayout
      title={t('patients.title')}
      subtitle={t('patients.subtitle')}
      actions={
        <button
          type="button"
          onClick={() => {
            setAssignModalOpen(true);
            setAssignError(null);
          }}
          className="btn-primary text-xs sm:text-sm"
        >
          <UserPlus className="h-4 w-4" />
          {t('patients.findAssignBtn')}
        </button>
      }
    >
      {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
      {feedback && (
        <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />
      )}

      <div className="card p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('patients.searchPlaceholder')}
            className="input-field pl-10"
          />
        </div>
        <select
          value={condition}
          onChange={(e) => setCondition(e.target.value)}
          className="input-field md:w-52"
          aria-label={t('patients.allConditions')}
        >
          <option value="ALL">{t('patients.allConditions')}</option>
          <option value="Hypertension">Hypertension</option>
          <option value="Diabetes">Diabetes</option>
          <option value="Heart Failure">Heart Failure</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="input-field md:w-52"
          aria-label={t('patients.allStatuses')}
        >
          <option value="ALL">{t('patients.allStatuses')}</option>
          <option value="ALERTS">{t('patients.filterAlerts')}</option>
          <option value="CONFIRMATION">{t('patients.filterConfirmation')}</option>
          <option value="MISSING">{t('patients.filterMissing')}</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <LoadingState label={t('common.loading')} />
        ) : patients.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Users}
              title={t('patients.emptyTitle')}
              description={t('patients.emptyDesc')}
              action={
                <button
                  type="button"
                  onClick={() => setAssignModalOpen(true)}
                  className="btn-primary text-xs"
                >
                  <UserPlus className="h-4 w-4" />
                  {t('patients.findAssignBtn')}
                </button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">{t('patients.colPatient')}</th>
                  <th className="px-5 py-3">{t('patients.colId')}</th>
                  <th className="px-5 py-3">{t('patients.colCondition')}</th>
                  <th className="px-5 py-3">{t('patients.colLastReading')}</th>
                  <th className="px-5 py-3">{t('patients.colStatus')}</th>
                  <th className="px-5 py-3 text-center">{t('patients.colAlerts')}</th>
                  <th className="px-5 py-3 text-right">{t('patients.colDetails')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-5 py-4">
                      <p className="font-bold text-navy-800">{p.fullName}</p>
                      <p className="text-xs text-slate-500">{p.email}</p>
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">{p.patientCode}</td>
                    <td className="px-5 py-4 text-xs text-slate-700 font-medium">{p.primaryCondition}</td>
                    <td className="px-5 py-4">
                      {p.lastReadingAt ? (
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-navy-800">{p.lastReadingSummary}</p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] text-slate-500">
                              {formatRelativeTime(p.lastReadingAt)}
                            </span>
                            {p.lastReadingSource && <SourceBadge sourceType={p.lastReadingSource} />}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">{t('patients.noMeasurementsYet')}</span>
                      )}
                    </td>
                    <td className="px-5 py-4">{renderStatusBadge(p.latestStatus)}</td>
                    <td className="px-5 py-4 text-center">
                      <span
                        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ${
                          p.pendingAlertCount > 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {p.pendingAlertCount}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      <Link
                        to={`/clinician/patients/${p.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50 transition"
                      >
                        {t('common.openProfile')}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Patient Search & Assign Modal */}
      <Modal
        open={assignModalOpen}
        onClose={() => setAssignModalOpen(false)}
        title={t('patients.assignPanelTitle')}
        description={t('patients.assignPanelDesc')}
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          {assignError && (
            <InlineAlert type="error" message={assignError} onDismiss={() => setAssignError(null)} />
          )}
          {feedback && (
            <InlineAlert type="success" message={feedback} onDismiss={() => setFeedback(null)} />
          )}

          <form onSubmit={handleDirectorySearch} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="search"
                value={assignQuery}
                onChange={(e) => setAssignQuery(e.target.value)}
                placeholder={t('patients.assignSearchPlaceholder')}
                className="input-field pl-10"
                autoFocus
              />
            </div>
            <button type="submit" disabled={searching || !assignQuery.trim()} className="btn-primary shrink-0">
              {searching ? t('common.searching') : t('patients.searchBtn')}
            </button>
          </form>

          {searchedOnce && !searching && searchResults.length === 0 ? (
            <EmptyState
              icon={Search}
              title={t('patients.noSearchMatches')}
              description={t('patients.assignPanelDesc')}
            />
          ) : (
            <div className="space-y-2.5 max-h-[50vh] overflow-y-auto">
              {searchResults.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-navy-800 text-sm">{p.fullName}</p>
                      <span className="font-mono text-[11px] text-slate-600 bg-white border border-slate-200 rounded px-1.5 py-0.5">
                        {p.patientCode}
                      </span>
                      {p.isDemo && <Badge variant="teal">{t('common.syntheticDemo')}</Badge>}
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {p.email}
                      {p.primaryCondition ? ` · ${p.primaryCondition}` : ''}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {p.isAssigned ? (
                      <Badge variant="teal" className="py-1.5 px-3 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t('patients.alreadyAssigned')}
                      </Badge>
                    ) : (
                      <button
                        type="button"
                        disabled={assignBusyId === p.id}
                        onClick={() => handleAssignPatient(p)}
                        className="btn-primary text-xs py-2 px-3"
                      >
                        {p.hasInactiveAssignment ? (
                          <RefreshCw className="h-3.5 w-3.5" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" />
                        )}
                        {assignBusyId === p.id
                          ? t('patients.assigningBtn')
                          : p.hasInactiveAssignment
                            ? t('patients.reactivateBtn')
                            : t('patients.assignBtn')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </DashboardLayout>
  );
}
