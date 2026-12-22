import React from 'react';
import { Globe } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { cn } from '../../lib/utils';

export function LanguageSwitcher({
  dark = false,
  className,
}: {
  dark?: boolean;
  className?: string;
}) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-xl border p-0.5 text-xs font-semibold',
        dark
          ? 'border-white/15 bg-white/10 text-white'
          : 'border-slate-200 bg-slate-100 text-slate-700',
        className
      )}
      role="group"
      aria-label={t('common.language')}
    >
      <Globe className={cn('h-3.5 w-3.5 ml-1.5 mr-0.5 shrink-0', dark ? 'text-tealcare-300' : 'text-slate-500')} />
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={cn(
          'rounded-lg px-2 py-1 transition whitespace-nowrap',
          language === 'en'
            ? 'bg-white text-navy-800 shadow-sm'
            : dark
              ? 'text-slate-200 hover:bg-white/10'
              : 'text-slate-600 hover:text-navy-800'
        )}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage('te')}
        aria-pressed={language === 'te'}
        className={cn(
          'rounded-lg px-2 py-1 transition whitespace-nowrap',
          language === 'te'
            ? 'bg-white text-navy-800 shadow-sm'
            : dark
              ? 'text-slate-200 hover:bg-white/10'
              : 'text-slate-600 hover:text-navy-800'
        )}
      >
        తెలుగు
      </button>
    </div>
  );
}
