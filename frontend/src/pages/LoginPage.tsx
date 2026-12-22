import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Stethoscope, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { BrandLogo, DisclaimerBanner, InlineAlert } from '../components/ui/Common';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { ApiError } from '../lib/api';

const DEMO_PATIENT_EMAIL = 'patient.demo@caretrack.local';
const DEMO_CLINICIAN_EMAIL = 'clinician.demo@caretrack.local';

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(email, password);
      navigate(user.role === 'CLINICIAN' ? '/clinician' : '/patient');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('login.errorFallback'));
    } finally {
      setSubmitting(false);
    }
  };

  const prefillDemo = (role: 'PATIENT' | 'CLINICIAN') => {
    setError(null);
    setEmail(role === 'PATIENT' ? DEMO_PATIENT_EMAIL : DEMO_CLINICIAN_EMAIL);
    setPassword(['CareTrack', 'Demo', '2026!'].join(''));
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-[#f4f7fa]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-navy-800 p-12 text-white relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 15% 20%, #1d63dc 0%, transparent 45%), radial-gradient(circle at 85% 80%, #0d9488 0%, transparent 40%)',
          }}
        />
        <div className="relative flex items-center justify-between">
          <Link to="/">
            <BrandLogo dark size="lg" />
          </Link>
          <LanguageSwitcher dark />
        </div>

        <div className="relative space-y-6 max-w-md">
          <h1 className="text-3xl font-extrabold text-white leading-tight">
            {t('login.brandHeading')}
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {t('login.brandDesc')}
          </p>
          <div className="rounded-2xl bg-white/10 border border-white/15 p-4 text-xs text-slate-200 space-y-1.5">
            <p className="font-semibold text-tealcare-200 uppercase tracking-wider">{t('login.demoModeTitle')}</p>
            <p>{t('login.demoModeDesc')}</p>
          </div>
        </div>

        <p className="relative text-xs text-slate-400">
          {t('login.footerNote')}
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <Link to="/">
              <BrandLogo size="md" />
            </Link>
            <LanguageSwitcher />
          </div>

          <div>
            <h2 className="text-2xl font-extrabold text-navy-800">{t('login.title')}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {t('login.subtitle')}
            </p>
          </div>

          {/* Quick Demo Buttons for Judges */}
          <div className="card p-4 bg-slate-50/70 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {t('login.quickFill')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => prefillDemo('PATIENT')}
                className="btn-secondary justify-start text-xs py-2"
              >
                <User className="h-4 w-4 text-tealcare-600" />
                {t('login.demoPatient')}
              </button>
              <button
                type="button"
                onClick={() => prefillDemo('CLINICIAN')}
                className="btn-secondary justify-start text-xs py-2"
              >
                <Stethoscope className="h-4 w-4 text-brand-600" />
                {t('login.demoClinician')}
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="card p-6 space-y-4">
            {error && <InlineAlert type="error" message={error} />}

            <div>
              <label htmlFor="login-email" className="label-text">
                {t('login.emailLabel')}
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field pl-10"
                  placeholder={t('login.emailPlaceholder')}
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="label-text">
                {t('login.passwordLabel')}
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-10"
                  placeholder={t('login.passwordPlaceholder')}
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              {submitting ? t('login.submitting') : t('common.signIn')}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>

            <p className="text-center text-xs text-slate-500 pt-1">
              {t('login.newToCareTrack')}{' '}
              <Link to="/register" className="font-semibold text-brand-600 hover:underline">
                {t('common.createAccount')}
              </Link>
            </p>
          </form>

          <DisclaimerBanner compact />
        </div>
      </div>
    </div>
  );
}
