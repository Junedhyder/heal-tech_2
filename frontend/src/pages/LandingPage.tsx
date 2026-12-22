import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  Cpu,
  LineChart,
  Lock,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { BrandLogo } from '../components/ui/Common';
import { Badge } from '../components/ui/Badge';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher';
import { useLanguage } from '../context/LanguageContext';

const FEATURES = [
  {
    icon: Activity,
    title: 'Structured Health Logging',
    description:
      'Record blood pressure, blood glucose, heart rate, weight, and SpO2 with strict backend unit and value validation.',
  },
  {
    icon: Cpu,
    title: 'Device Ingestion Ready',
    description:
      'Accept readings through a REST ingestion API with duplicate-ID protection and clear DEMO DEVICE DATA labelling.',
  },
  {
    icon: BellRing,
    title: 'Threshold-Based Alerts',
    description:
      'Evaluate incoming readings against patient-specific clinician-configured boundaries with full audit logging.',
  },
  {
    icon: CheckCircle2,
    title: 'Reading Confirmation Flow',
    description:
      'Request patient verification for unusual entries without ever overwriting the original stored reading.',
  },
  {
    icon: Clock,
    title: 'Missing Data Tracking',
    description:
      'Separate reminder workflows surface overdue or missing readings without treating them as zero or normal.',
  },
  {
    icon: LineChart,
    title: 'Longitudinal Trend Views',
    description:
      'Explore daily, weekly, and monthly Recharts visualisations annotated with data sources and threshold lines.',
  },
];

export function LandingPage() {
  const { t } = useLanguage();
  return (
    <div className="min-h-screen bg-[#f4f7fa] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 py-4">
          <BrandLogo size="md" />
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-brand-600 transition">{t('landing.featuresNav')}</a>
            <a href="#workflow" className="hover:text-brand-600 transition">{t('landing.workflowNav')}</a>
            <a href="#roles" className="hover:text-brand-600 transition">{t('landing.rolesNav')}</a>
            <a href="#security" className="hover:text-brand-600 transition">{t('landing.securityNav')}</a>
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Link to="/login" className="btn-secondary hidden sm:inline-flex">
              {t('common.signIn')}
            </Link>
            <Link to="/login?demo=true" className="btn-primary">
              {t('landing.tryDemo')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-navy-800 text-white">
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, #1d63dc 0%, transparent 45%), radial-gradient(circle at 80% 70%, #0d9488 0%, transparent 40%)',
          }}
        />
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 lg:grid-cols-12 gap-10 px-4 sm:px-6 lg:px-8 py-20 lg:py-24 items-center">
          <div className="lg:col-span-7 space-y-6">
            <Badge variant="teal" className="bg-tealcare-500/20 text-tealcare-200 border-tealcare-400/30">
              {t('landing.badge')}
            </Badge>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.08]">
              {t('landing.heroTitle1')}{' '}
              <span className="text-tealcare-300">{t('landing.heroTitle2')}</span>
            </h1>
            <p className="max-w-2xl text-base sm:text-lg text-slate-200 leading-relaxed">
              {t('landing.heroDesc')}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link to="/login?demo=true" className="btn-teal px-6 py-3 text-sm">
                {t('landing.launchDemo')}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/20"
              >
                {t('common.createAccount')}
              </Link>
            </div>
            <p className="text-xs text-slate-300/90 max-w-xl">
              {t('common.disclaimerBody')}
            </p>
          </div>

          {/* Workflow Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-white/15 bg-white/10 p-6 backdrop-blur-md shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-tealcare-200">
                  Live Monitoring Pipeline
                </span>
                <span className="rounded-full bg-tealcare-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-tealcare-200">
                  PostgreSQL + REST API
                </span>
              </div>
              <div className="space-y-3">
                {[
                  { step: '01', label: 'Measurement Submitted', detail: 'Manual entry or SIMULATED_DEVICE ingestion' },
                  { step: '02', label: 'Validated & Persisted', detail: 'Unit checks, sanity bounds, duplicate-ID guard' },
                  { step: '03', label: 'Threshold Evaluation', detail: 'Compared against patient-specific boundaries' },
                  { step: '04', label: 'Alert & Confirmation', detail: 'Clinician review queue + immutable audit trail' },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex items-start gap-3.5 rounded-2xl bg-navy-900/60 border border-white/10 px-4 py-3"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-600/80 text-xs font-bold text-white">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{item.label}</p>
                      <p className="text-xs text-slate-300 mt-0.5">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Key Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-600">Core Capabilities</p>
          <h2 className="mt-2 text-3xl font-extrabold text-navy-800">
            Built for reliable remote monitoring workflows
          </h2>
          <p className="mt-3 text-slate-600">
            Every workflow runs against real backend APIs and a relational PostgreSQL database with role-based access enforcement.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <div key={feature.title} className="card p-6 transition hover:shadow-cardHover">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-navy-800">{feature.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{feature.description}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="bg-white border-y border-slate-200/80 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-bold uppercase tracking-wider text-tealcare-600">How It Works</p>
            <h2 className="mt-2 text-3xl font-extrabold text-navy-800">
              End-to-end continuity of care
            </h2>
          </div>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-4 gap-6">
            {[
              { title: 'Capture', text: 'Patients log vitals manually or via clearly labelled simulated monitoring devices.' },
              { title: 'Evaluate', text: 'Backend services verify units, store readings, and compare against per-patient rules.' },
              { title: 'Verify', text: 'Unusual entries can enter a confirmation flow while keeping the original value intact.' },
              { title: 'Follow Up', text: 'Assigned clinicians review trends, acknowledge alerts, track missing logs, and add notes.' },
            ].map((s, idx) => (
              <div key={s.title} className="relative rounded-2xl border border-slate-200 bg-[#f4f7fa] p-6">
                <span className="text-xs font-bold text-brand-600">STEP 0{idx + 1}</span>
                <h3 className="mt-2 text-lg font-bold text-navy-800">{s.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="card p-8 border-t-4 border-t-tealcare-500">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-tealcare-50 text-tealcare-600">
              <UserCheck className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-bold text-navy-800">Patient Portal</h3>
            <p className="mt-2 text-sm text-slate-600">
              A focused personal workspace for recording daily measurements and staying aligned with your care plan.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Add blood pressure, glucose, heart rate, weight & SpO2',
                'View clear measurement source badges (Manual vs DEMO DEVICE)',
                'Track daily, weekly, and monthly health trend charts',
                'Confirm or flag readings that need verification',
                'See overdue measurement reminders separately from alerts',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-tealcare-600 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-8 border-t-4 border-t-brand-600">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Stethoscope className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-xl font-bold text-navy-800">Clinician Dashboard</h3>
            <p className="mt-2 text-sm text-slate-600">
              A structured monitoring workspace scoped strictly to each clinician&apos;s assigned patients.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Search and filter assigned patient caseloads',
                'Configure individual patient-specific thresholds',
                'Acknowledge, review, and close alerts with audit logs',
                'Request patient confirmation for questionable readings',
                'Monitor missing/overdue logs and record follow-up notes',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className="bg-navy-900 text-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-tealcare-300">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-white">Role-Based Access Control</h4>
              <p className="mt-1 text-sm text-slate-300">
                Strict backend ownership &amp; clinician-assignment checks prevent unauthorised patient record access.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-white">Validated &amp; Audited APIs</h4>
              <p className="mt-1 text-sm text-slate-300">
                bcrypt hashing, HttpOnly JWT sessions, Zod validation, rate limiting, Helmet headers, and audit logs.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-amber-300">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-bold text-white">Synthetic Data Only</h4>
              <p className="mt-1 text-sm text-slate-300">
                This public demonstration contains zero real patient records or identifiable health information.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex flex-col sm:flex-row max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 text-xs text-slate-500">
          <BrandLogo size="sm" />
          <p>CareTrack — Remote Patient Monitoring Demonstration Platform · Synthetic Data Only</p>
        </div>
      </footer>
    </div>
  );
}
