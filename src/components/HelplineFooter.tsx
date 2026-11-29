import { MessageCircle, Phone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { Language } from '../types/agri';

interface SupportInfo {
  helplineName: string;
  tollFreeNumber: string;
  hours: string;
  whatsappAvailable: boolean;
  whatsappNote: string;
}

interface HelplineFooterProps {
  lang: Language;
  helplineModalOpen: boolean;
  onOpenHelpline: () => void;
  onCloseHelpline: () => void;
}

export function HelplineFooter({
  lang,
  helplineModalOpen,
  onOpenHelpline,
  onCloseHelpline,
}: HelplineFooterProps) {
  const t = UI_TEXT[lang];
  const [support, setSupport] = useState<SupportInfo | null>(null);

  useEffect(() => {
    apiFetch<SupportInfo>('/api/support')
      .then(setSupport)
      .catch(() => {});
  }, []);

  return (
    <>
      <section className="rounded-2xl border border-emerald-900/10 bg-emerald-50/75 p-6 shadow-sm sm:p-8 dark:border-white/10 dark:bg-emerald-950/30">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-300">
              {t.callCenterKicker}
            </p>
            <h2 className="mt-1 text-xl font-bold text-emerald-950 dark:text-emerald-50">{t.callCenterTitle}</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.callCenterDesc}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onOpenHelpline}
              data-testid="footer-help-btn"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
            >
              <Phone className="size-4" aria-hidden="true" />
              <span>{t.helpBtn}</span>
            </button>
            <button
              type="button"
              onClick={onOpenHelpline}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-emerald-900/15 bg-white px-4 text-sm font-medium text-emerald-900 hover:bg-emerald-50 whitespace-nowrap dark:border-white/15 dark:bg-[#142018] dark:text-emerald-100"
            >
              <MessageCircle className="size-4 text-slate-500" aria-hidden="true" />
              <span>{t.whatsappUnavail}</span>
            </button>
          </div>
        </div>
      </section>

      <footer className="flex flex-col justify-between gap-2 border-t border-emerald-900/10 py-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:border-white/10 dark:text-slate-400">
        <span>{t.footerAttrib}</span>
        <span>{t.footerWarn}</span>
      </footer>

      {helplineModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kisan Call Center"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-emerald-900/15 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#142018]">
            <div className="flex items-center justify-between border-b border-emerald-900/10 pb-3 dark:border-white/10">
              <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                {support?.helplineName || 'Kisan Call Center (KCC)'}
              </h3>
              <button
                type="button"
                onClick={onCloseHelpline}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm text-emerald-950 dark:text-emerald-50">
              <div className="rounded-xl bg-emerald-50 p-4 text-center dark:bg-emerald-950/40">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {lang === 'hi' ? 'टोल-फ्री नंबर (निःशुल्क)' : 'Toll-Free Helpline'}
                </div>
                <a
                  href={`tel:${support?.tollFreeNumber || '18001801551'}`}
                  className="font-mono-num mt-1 inline-block text-2xl font-bold text-emerald-800 underline dark:text-emerald-300"
                >
                  {support?.tollFreeNumber || '1800-180-1551'}
                </a>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {support?.hours || '6:00 AM – 10:00 PM (All 7 Days)'}
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {support?.whatsappNote ||
                  'Official WhatsApp channel is not connected. Call 1800-180-1551 or contact your nearest Krishi Vigyan Kendra.'}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
