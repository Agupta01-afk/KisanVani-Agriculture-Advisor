import { ArrowRight, CheckCircle2, Sprout } from 'lucide-react';
import { UI_TEXT } from '../i18n/translations';
import type { Language } from '../types/agri';

interface HeroSectionProps {
  lang: Language;
}

export function HeroSection({ lang }: HeroSectionProps) {
  const t = UI_TEXT[lang];

  return (
    <section
      id="top"
      className="relative overflow-hidden rounded-3xl bg-[#0D3321] p-6 text-white shadow-xl sm:p-10 lg:p-12"
    >
      {/* Background generated agricultural photo with measured dark emerald scrim */}
      <img
        src="/src/assets/images/hero_indian_farm_1795682694638.jpg"
        alt={lang === 'hi' ? 'हरे भारतीय खेत में काम करता किसान और ट्रैक्टर' : 'Indian farmer operating a tractor in lush green terraced paddy fields'}
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 mix-blend-luminosity"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#092919]/95 via-[#0D3823]/85 to-[#0D3823]/55"
      />

      <div className="relative z-10 max-w-2xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-semibold text-emerald-100">
          <Sprout className="size-3.5 text-amber-400" aria-hidden="true" />
          <span>{t.heroKicker}</span>
        </div>

        <h1
          data-testid="hero-title"
          className="mt-4 text-3xl font-bold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-5xl sm:leading-[1.15]"
        >
          {t.heroTitle}
        </h1>

        <p data-testid="hero-description" className="mt-4 max-w-xl text-sm leading-7 text-emerald-50/85 sm:text-base">
          {t.heroDesc}
        </p>

        <div className="mt-7 flex flex-wrap gap-3">
          <a
            href="#weather"
            data-testid="hero-weather-link"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-amber-950 shadow-sm transition-colors hover:bg-amber-400 whitespace-nowrap"
          >
            <span>{t.heroWeatherCta}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
          <a
            href="#crop-advisor"
            data-testid="hero-advisor-link"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 whitespace-nowrap"
          >
            <span>{t.heroAdvisorCta}</span>
            <Sprout className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div
        data-testid="hero-trust-note"
        className="relative z-10 mt-9 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/15 pt-4 text-xs font-medium text-emerald-100/85"
      >
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="size-4 text-emerald-300" aria-hidden="true" />
          {t.trustWeather}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="size-4 text-emerald-300" aria-hidden="true" />
          {t.trustBilingual}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="size-4 text-emerald-300" aria-hidden="true" />
          {t.trustFarmReady}
        </span>
      </div>
    </section>
  );
}
