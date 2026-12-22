import React, { useEffect, useState } from 'react';
import { Save, Stethoscope } from 'lucide-react';
import { DashboardLayout } from '../../components/layout/DashboardLayout';
import { InlineAlert, LoadingState } from '../../components/ui/Common';
import { Badge } from '../../components/ui/Badge';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { api, ApiError } from '../../lib/api';
import { PatientProfile } from '../../types';

export function PatientProfilePage() {
  const { refreshUser } = useAuth();
  const { t } = useLanguage();
  const [profile, setProfile] = useState<PatientProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [sex, setSex] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ profile: PatientProfile }>('/patient/profile')
      .then((res) => {
        const p = res.profile;
        setProfile(p);
        setFullName(p.user?.fullName || '');
        setPhone(p.user?.phone || '');
        setAddress(p.address || '');
        setEmergencyContact(p.emergencyContact || '');
        setSex(p.sex || '');
        setDateOfBirth(p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : '');
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load profile.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.patch('/patient/profile', {
        fullName,
        phone: phone || null,
        address: address || null,
        emergencyContact: emergencyContact || null,
        sex: sex || null,
        dateOfBirth: dateOfBirth || null,
      });
      await refreshUser();
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Profile Settings">
        <LoadingState label="Loading profile..." />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Profile Settings"
      subtitle="Update your basic contact and emergency information."
    >
      <div className="max-w-2xl space-y-5">
        {error && <InlineAlert type="error" message={error} onDismiss={() => setError(null)} />}
        {success && <InlineAlert type="success" message={success} onDismiss={() => setSuccess(null)} />}

        <form onSubmit={handleSave} className="card p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="label-text">Patient ID</span>
              <input value={profile?.patientCode || ''} disabled className="input-field font-mono" />
            </div>
            <div>
              <span className="label-text">Primary Condition Focus</span>
              <input value={profile?.primaryCondition || ''} disabled className="input-field" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="label-text">Full Name</label>
              <input
                id="prof-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="label-text">Phone Number</label>
              <input
                id="prof-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-dob" className="label-text">Date of Birth</label>
              <input
                id="prof-dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="prof-sex" className="label-text">Sex</label>
              <input
                id="prof-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="input-field"
                placeholder="Optional"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-address" className="label-text">Address</label>
            <input
              id="prof-address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="prof-emg" className="label-text">Emergency Contact</label>
            <input
              id="prof-emg"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              className="input-field"
              placeholder="Name & phone number"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>

        {/* Assigned Care Team */}
        <div className="card p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-bold text-navy-800 flex items-center gap-2">
              <Stethoscope className="h-4.5 w-4.5 text-brand-600" />
              {t('patientDash.assignedCareTeam')}
            </h2>
            <Badge variant={(profile?.assignments?.length ?? 0) > 0 ? 'teal' : 'amber'}>
              {(profile?.assignments?.length ?? 0) > 0
                ? t('patientDash.connected')
                : t('common.unassigned')}
            </Badge>
          </div>
          {!profile?.assignments || profile.assignments.length === 0 ? (
            <p className="text-sm text-slate-500">{t('patientDash.noClinicianDesc')}</p>
          ) : (
            <div className="space-y-2.5">
              {profile.assignments.map((a) => (
                <div
                  key={a.clinician.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 flex items-center justify-between gap-3 flex-wrap"
                >
                  <div>
                    <p className="text-sm font-bold text-navy-800">{a.clinician.user.fullName}</p>
                    <p className="text-xs text-slate-600">
                      {a.clinician.specialty}
                      {a.clinician.department ? ` · ${a.clinician.department}` : ''}
                    </p>
                    <p className="text-xs text-slate-400">{a.clinician.user.email}</p>
                  </div>
                  {a.isPrimary && <Badge variant="blue">{t('common.primary')}</Badge>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
