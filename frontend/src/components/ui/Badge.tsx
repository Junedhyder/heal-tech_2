import React from 'react';
import { cn } from '../../lib/utils';
import { useLanguage } from '../../context/LanguageContext';

type BadgeVariant =
  | 'default'
  | 'navy'
  | 'blue'
  | 'teal'
  | 'amber'
  | 'red'
  | 'slate'
  | 'purple'
  | 'outline';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-slate-100 text-slate-700 border-slate-200',
  navy: 'bg-navy-800 text-white border-navy-800',
  blue: 'bg-brand-50 text-brand-700 border-brand-200',
  teal: 'bg-tealcare-50 text-tealcare-700 border-tealcare-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-rose-50 text-rose-700 border-rose-200',
  slate: 'bg-slate-100 text-slate-600 border-slate-200',
  purple: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  outline: 'bg-white text-slate-600 border-slate-300',
};

export function Badge({
  children,
  variant = 'default',
  className,
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap',
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function AlertStatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  switch (status) {
    case 'NEW':
      return <Badge variant="red">{t('status.NEW')}</Badge>;
    case 'AWAITING_CONFIRMATION':
      return <Badge variant="amber">{t('status.AWAITING_CONFIRMATION')}</Badge>;
    case 'ACKNOWLEDGED':
      return <Badge variant="blue">{t('status.ACKNOWLEDGED')}</Badge>;
    case 'REVIEWED':
      return <Badge variant="teal">{t('status.REVIEWED')}</Badge>;
    case 'CLOSED':
      return <Badge variant="slate">{t('status.CLOSED')}</Badge>;
    default:
      return <Badge>{status}</Badge>;
  }
}

export function AlertTypeBadge({ alertType }: { alertType?: string }) {
  const { t } = useLanguage();
  if (alertType === 'MISSED_READING') {
    return <Badge variant="amber">{t('alertType.MISSED_READING')}</Badge>;
  }
  return <Badge variant="blue">{t('alertType.THRESHOLD_BREACH')}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const { t } = useLanguage();
  switch (priority) {
    case 'URGENT':
      return <Badge variant="red">{t('priority.URGENT')}</Badge>;
    case 'HIGH':
      return <Badge variant="amber">{t('priority.HIGH')}</Badge>;
    case 'MODERATE':
      return <Badge variant="blue">{t('priority.MODERATE')}</Badge>;
    default:
      return <Badge variant="slate">{t('priority.LOW')}</Badge>;
  }
}

export function SourceBadge({ sourceType }: { sourceType: string }) {
  const { t } = useLanguage();
  if (sourceType === 'SIMULATED_DEVICE') {
    return <Badge variant="purple">{t('source.SIMULATED_DEVICE')}</Badge>;
  }
  if (sourceType === 'DEVICE') {
    return <Badge variant="teal">{t('source.DEVICE')}</Badge>;
  }
  return <Badge variant="outline">{t('source.MANUAL')}</Badge>;
}

export function MeasurementStatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  switch (status) {
    case 'CONFIRMED':
      return <Badge variant="teal">{t('status.CONFIRMED')}</Badge>;
    case 'AWAITING_CONFIRMATION':
      return <Badge variant="amber">{t('status.AWAITING_CONFIRMATION')}</Badge>;
    case 'DISPUTED':
      return <Badge variant="red">{t('status.DISPUTED')}</Badge>;
    default:
      return <Badge variant="slate">{t('status.SUBMITTED')}</Badge>;
  }
}

export function ReminderStatusBadge({ status, hasData }: { status: string; hasData?: boolean }) {
  const { t } = useLanguage();
  if (hasData === false) {
    return <Badge variant="red">{t('status.NO_MEASUREMENT')}</Badge>;
  }
  switch (status) {
    case 'OVERDUE':
      return <Badge variant="amber">{t('status.OVERDUE')}</Badge>;
    case 'PENDING':
      return <Badge variant="blue">{t('status.PENDING')}</Badge>;
    case 'AWAITING_CONFIRMATION':
      return <Badge variant="purple">{t('status.AWAITING_CONFIRMATION')}</Badge>;
    case 'DISMISSED':
      return <Badge variant="slate">{t('status.DISMISSED')}</Badge>;
    default:
      return <Badge variant="teal">{t('status.SUBMITTED')}</Badge>;
  }
}
