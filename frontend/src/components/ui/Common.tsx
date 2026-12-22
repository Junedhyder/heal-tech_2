import React from 'react';
import { Activity, AlertCircle, Info, Loader2, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../context/LanguageContext';

export function BrandLogo({ dark = false, size = 'md' }: { dark?: boolean; size?: 'sm' | 'md' | 'lg' }) {
  const iconBox =
    size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const textSize =
    size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';
  return (
    <div className="inline-flex items-center gap-2.5">
      <div
        className={cn(
          'flex items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-tealcare-500 text-white shadow-sm',
          iconBox
        )}
      >
        <Activity className={size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'} strokeWidth={2.4} />
      </div>
      <div className="flex flex-col leading-none">
        <span className={cn('font-extrabold tracking-tight', textSize, dark ? 'text-white' : 'text-navy-800')}>
          Care<span className="text-tealcare-500">Track</span>
        </span>
        <span className={cn('text-[10px] font-medium tracking-wider uppercase', dark ? 'text-slate-300' : 'text-slate-500')}>
          Remote Monitoring
        </span>
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  accent = 'blue',
  badge,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: 'blue' | 'teal' | 'amber' | 'red' | 'navy';
  badge?: React.ReactNode;
}) {
  const accentMap = {
    blue: 'bg-brand-50 text-brand-600',
    teal: 'bg-tealcare-50 text-tealcare-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
    navy: 'bg-navy-50 text-navy-700',
  };

  return (
    <div className="card p-5 transition hover:shadow-cardHover">
      <div className="flex items-start justify-between gap-3">
        <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl', accentMap[accent])}>
          <Icon className="h-5 w-5" />
        </div>
        {badge}
      </div>
      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-navy-800">{value}</p>
        {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = AlertCircle,
  title,
  description,
  action,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm border border-slate-200">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-navy-800">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-slate-500 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading data...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

export function DisclaimerBanner({ compact = false }: { compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-brand-200/80 bg-brand-50/70 text-brand-900',
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-xs leading-relaxed'
      )}
    >
      <Info className="h-4 w-4 shrink-0 text-brand-600 mt-0.5" />
      <p>
        <strong className="font-semibold">{t('common.disclaimerTitle')}</strong> {t('common.disclaimerBody')}
      </p>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-[2px]">
      <div
        className={cn(
          'w-full rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden',
          maxWidth
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 id="modal-title" className="text-base font-bold text-navy-800">
              {title}
            </h3>
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6 max-h-[80vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function InlineAlert({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    success: 'bg-tealcare-50 border-tealcare-200 text-tealcare-900',
    error: 'bg-rose-50 border-rose-200 text-rose-900',
    info: 'bg-brand-50 border-brand-200 text-brand-900',
  };
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium',
        styles[type]
      )}
      role="alert"
    >
      <span>{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="opacity-70 hover:opacity-100" aria-label="Dismiss">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
