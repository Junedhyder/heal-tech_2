import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  Clock,
  Cpu,
  LayoutDashboard,
  LineChart,
  LogOut,
  Menu,
  PlusCircle,
  SlidersHorizontal,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { TranslationKey } from '../../i18n/translations';
import { BrandLogo, DisclaimerBanner } from '../ui/Common';
import { Badge } from '../ui/Badge';
import { LanguageSwitcher } from '../ui/LanguageSwitcher';
import { cn } from '../../lib/utils';

interface NavItem {
  to: string;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const PATIENT_NAV: NavItem[] = [
  { to: '/patient', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/patient/measurements/new', labelKey: 'nav.logMeasurement', icon: PlusCircle },
  { to: '/patient/history', labelKey: 'nav.historyTrends', icon: LineChart },
  { to: '/patient/alerts', labelKey: 'nav.alertsConfirmations', icon: Bell },
  { to: '/patient/devices', labelKey: 'nav.remindersDevices', icon: Cpu },
  { to: '/patient/profile', labelKey: 'nav.profileSettings', icon: User },
];

const CLINICIAN_NAV: NavItem[] = [
  { to: '/clinician', labelKey: 'nav.overview', icon: LayoutDashboard, end: true },
  { to: '/clinician/patients', labelKey: 'nav.patients', icon: Users },
  { to: '/clinician/alerts', labelKey: 'nav.alertManagement', icon: Bell },
  { to: '/clinician/thresholds', labelKey: 'nav.thresholds', icon: SlidersHorizontal },
  { to: '/clinician/reminders', labelKey: 'nav.missingData', icon: Clock },
];

export function DashboardLayout({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isClinician = user?.role === 'CLINICIAN';
  const navItems = isClinician ? CLINICIAN_NAV : PATIENT_NAV;

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
        <BrandLogo dark size="sm" />
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-300 hover:bg-white/10"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 py-4">
        <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-tealcare-300">
            {isClinician ? t('nav.clinicianWorkspace') : t('nav.patientPortal')}
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white truncate">{user?.fullName}</p>
          <p className="text-[11px] text-slate-300 truncate">
            {isClinician
              ? user?.clinicianProfile?.specialty || 'Care Team'
              : user?.patientProfile?.patientCode || 'Patient'}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition',
                  isActive
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                )
              }
            >
              <Icon className="h-4.5 w-4.5 shrink-0" />
              <span className="truncate">{t(item.labelKey)}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-slate-300">{t('common.language')}</span>
          <LanguageSwitcher dark />
        </div>
        {user?.isDemo && (
          <div className="rounded-xl bg-tealcare-500/15 border border-tealcare-400/30 px-3 py-2 text-[11px] text-tealcare-100">
            <span className="font-semibold">{t('common.syntheticDemoMode')}</span>
            <p className="text-tealcare-200/80 mt-0.5">{t('common.notRealClinicalRecords')}</p>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <LogOut className="h-4 w-4" />
          {t('common.signOut')}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f4f7fa]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-navy-800 shadow-xl z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-navy-800 h-full shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 sm:px-6 lg:px-8 py-3.5 backdrop-blur">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-navy-800 truncate">{title}</h1>
                {user?.isDemo && <Badge variant="teal">{t('common.syntheticDemo')}</Badge>}
              </div>
              {subtitle && <p className="text-xs sm:text-sm text-slate-500 truncate">{subtitle}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <LanguageSwitcher className="hidden sm:inline-flex" />
            {actions}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 space-y-6 max-w-[1440px] w-full mx-auto">
          {children}
          <DisclaimerBanner compact />
        </main>
      </div>
    </div>
  );
}
