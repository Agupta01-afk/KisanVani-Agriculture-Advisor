import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Loader2,
  MapPin,
  Mic,
  RefreshCw,
  Search,
  Sun,
  Thermometer,
  Wind,
} from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { Language, LiveWeatherPayload } from '../types/agri';

interface WeatherSectionProps {
  lang: Language;
  weather: LiveWeatherPayload | null;
  onWeatherLoaded: (data: LiveWeatherPayload) => void;
  defaultLocation?: string;
}

function WeatherGlyph({ icon, className = 'size-5' }: { icon: string; className?: string }) {
  switch (icon) {
    case 'sun':
      return <Sun className={className} aria-hidden="true" />;
    case 'cloud':
      return <Cloud className={className} aria-hidden="true" />;
    case 'rain':
      return <CloudRain className={className} aria-hidden="true" />;
    case 'storm':
      return <CloudLightning className={className} aria-hidden="true" />;
    case 'fog':
      return <CloudFog className={className} aria-hidden="true" />;
    default:
      return <CloudSun className={className} aria-hidden="true" />;
  }
}

export function WeatherSection({ lang, weather, onWeatherLoaded, defaultLocation }: WeatherSectionProps) {
  const t = UI_TEXT[lang];
  const [query, setQuery] = useState(defaultLocation || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Ignores late GPS responses so an old geolocation result or failure can
  // never overwrite a newer successful search.
  const requestSeqRef = useRef(0);

  function isStaleRequest(reqId: number): boolean {
    return requestSeqRef.current !== reqId;
  }

  async function searchByQuery(target: string) {
    const clean = target.trim();
    if (!clean) {
      setError(
        lang === 'hi'
          ? 'कृपया गांव, शहर, जिला या 6 अंकों का पिन कोड लिखें।'
          : 'Please enter a village, city, district, or 6-digit PIN code.'
      );
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<LiveWeatherPayload>(`/api/weather?q=${encodeURIComponent(clean)}`);
      if (isStaleRequest(reqId)) return;
      setError('');
      onWeatherLoaded(data);
    } catch (err) {
      if (isStaleRequest(reqId)) return;
      setError(err instanceof Error ? err.message : 'Unable to fetch weather.');
    } finally {
      if (!isStaleRequest(reqId)) setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void searchByQuery(query);
  }

  function handleGeolocation() {
    if (!navigator.geolocation) {
      setError(
        lang === 'hi'
          ? 'आपके ब्राउज़र में GPS लोकेशन उपलब्ध नहीं है। कृपया ऊपर शहर या पिन कोड लिखकर खोजें।'
          : 'Geolocation is not supported in this browser. Please search by city or PIN code above.'
      );
      return;
    }
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (isStaleRequest(reqId)) return;
        try {
          const data = await apiFetch<LiveWeatherPayload>(
            `/api/weather?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`
          );
          if (isStaleRequest(reqId)) return;
          setQuery(data.locationName);
          setError('');
          onWeatherLoaded(data);
        } catch (err) {
          if (isStaleRequest(reqId)) return;
          setError(err instanceof Error ? err.message : 'Could not fetch GPS weather.');
        } finally {
          if (!isStaleRequest(reqId)) setLoading(false);
        }
      },
      (geoErr) => {
        if (isStaleRequest(reqId)) return;
        setLoading(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setError(
            lang === 'hi'
              ? 'लोकेशन की अनुमति नहीं मिली। कोई बात नहीं — ऊपर अपना शहर, गांव या पिन कोड लिखकर खोजें।'
              : 'Location permission was not granted. No problem — search by your city, village, or PIN code above.'
          );
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setError(
            lang === 'hi'
              ? 'आपकी लोकेशन अभी पता नहीं कर सके। कृपया ऊपर शहर या पिन कोड लिखकर खोजें।'
              : 'We could not determine your location right now. Please search by city or PIN code above.'
          );
        } else {
          setError(
            lang === 'hi'
              ? 'लोकेशन लेने में बहुत समय लगा। कृपया फिर कोशिश करें या ऊपर शहर या पिन कोड लिखकर खोजें।'
              : 'Getting your location took too long. Please try again, or search by city or PIN code above.'
          );
        }
      },
      { timeout: 8000, maximumAge: 300000 }
    );
  }

  function handleQuickVoiceSearch() {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setError(
        lang === 'hi'
          ? 'सीधी आवाज़ खोज के लिए Chrome/Edge उपयोग करें या नीचे नाम लिखें।'
          : 'Voice keyboard shortcut is unavailable in this browser; please type the place name.'
      );
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
    recognition.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        setQuery(spoken);
        void searchByQuery(spoken);
      }
    };
    recognition.onerror = () => {
      setError(lang === 'hi' ? 'आवाज़ सुनने में समस्या आई।' : 'Could not capture voice input.');
    };
    recognition.start();
  }

  return (
    <section
      id="weather"
      data-testid="weather-section"
      className="scroll-mt-24 rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md dark:border-white/10 dark:bg-[#142018]"
    >
      <div className="flex items-start justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
        <div>
          <p data-testid="weather-section-kicker" className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">
            {t.weatherKicker}
          </p>
          <h2 data-testid="weather-title" className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
            {t.weatherTitle}
          </h2>
          <p data-testid="weather-description" className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.weatherDesc}
          </p>
        </div>
        <div className="hidden rounded-2xl bg-emerald-50 p-3 text-emerald-700 sm:block dark:bg-emerald-900/40 dark:text-emerald-300">
          <CloudSun className="size-7" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-4 p-6">
        <form onSubmit={handleSubmit} data-testid="weather-search-form" className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              data-testid="weather-search-input"
              aria-label={t.weatherPlaceholder}
              placeholder={t.weatherPlaceholder}
              className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white pl-10 pr-4 text-sm text-emerald-950 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={loading}
              data-testid="weather-search-button"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              <span>{t.searchBtn}</span>
            </button>
            <button
              type="button"
              onClick={handleQuickVoiceSearch}
              aria-label={lang === 'hi' ? 'बोलकर जगह खोजें' : 'Voice search location'}
              className="grid h-11 w-11 place-items-center rounded-xl border border-emerald-900/15 bg-white text-emerald-800 transition-colors hover:bg-emerald-50 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-200"
            >
              <Mic className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleGeolocation}
              disabled={loading}
              data-testid="weather-gps-button"
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white px-4 text-sm font-medium text-emerald-900 transition-colors hover:bg-emerald-50 whitespace-nowrap dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-100"
            >
              <MapPin className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>{t.myLocationBtn}</span>
            </button>
          </div>
        </form>

        <p className="text-xs text-slate-500 dark:text-slate-400">{t.keyboardHint}</p>

        {error && (
          <div
            role="alert"
            data-testid="weather-error"
            className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-200"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                if (weather || query.trim()) {
                  void searchByQuery(weather ? weather.locationName : query);
                } else {
                  handleGeolocation();
                }
              }}
              disabled={loading}
              data-testid="weather-retry-button"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-800 transition-colors hover:bg-red-100 disabled:opacity-60 sm:self-auto dark:border-red-800 dark:bg-transparent dark:text-red-200 dark:hover:bg-red-950/50"
            >
              <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{lang === 'hi' ? 'पुनः प्रयास' : 'Retry'}</span>
            </button>
          </div>
        )}

        {!weather && !loading && (
          <div className="rounded-2xl border border-dashed border-emerald-900/15 bg-[#FAF8F3] px-5 py-6 text-center sm:text-left dark:border-white/15 dark:bg-white/5">
            <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">{t.weatherEmptyTitle}</p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t.weatherEmptySub}</p>
          </div>
        )}

        {loading && !weather && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-emerald-900/5 dark:bg-white/5" />
            ))}
          </div>
        )}

        {weather && (
          <div data-testid="weather-results" className="space-y-5 pt-2">
            {/* Current Summary */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl bg-emerald-950 p-5 text-white sm:flex-row sm:items-center">
              <div>
                <div className="text-xs font-medium text-emerald-200/80">
                  {weather.locationName}
                  {weather.region ? ` · ${weather.region}` : ''}
                </div>
                <div className="mt-1 flex items-baseline gap-3">
                  <span className="font-mono-num text-4xl font-bold">{weather.current.tempC}°C</span>
                  <span className="text-sm font-medium text-emerald-100">
                    {lang === 'hi' ? weather.current.conditionLabelHi : weather.current.conditionLabelEn}
                  </span>
                </div>
                <div className="mt-1 text-xs text-emerald-200/75">
                  {lang === 'hi' ? 'महसूस होता है' : 'Feels like'} {weather.current.apparentTempC}°C
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-3 text-xs sm:grid-cols-5 sm:border-t-0 sm:pt-0">
                <div className="flex items-center gap-2">
                  <Droplets className="size-4 text-sky-300" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'नमी' : 'Humidity'}</div>
                    <div className="font-mono-num text-sm font-semibold">{weather.current.humidityPct}%</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CloudRain className="size-4 text-emerald-300" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'बारिश' : 'Rain Prob'}</div>
                    <div className="font-mono-num text-sm font-semibold">{weather.current.rainProbabilityPct}%</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CloudRain className="size-4 text-sky-200" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'वर्षा' : 'Rainfall'}</div>
                    <div className="font-mono-num text-sm font-semibold">{weather.current.precipitationMm} mm</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Wind className="size-4 text-amber-300" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'हवा' : 'Wind'}</div>
                    <div className="font-mono-num text-sm font-semibold">{weather.current.windSpeedKmh} km/h</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Sun className="size-4 text-orange-300" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'यूवी सूचकांक' : 'UV Index'}</div>
                    <div className="font-mono-num text-sm font-semibold">
                      {weather.current.uvIndexMaxToday === null ? '—' : weather.current.uvIndexMaxToday}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Thermometer className="size-4 text-teal-300" aria-hidden="true" />
                  <div>
                    <div className="text-emerald-200/75">{lang === 'hi' ? 'मिट्टी की नमी' : 'Soil Moisture'}</div>
                    <div className="font-mono-num text-sm font-semibold">
                      {weather.current.soilMoisturePct === null ? '—' : `${weather.current.soilMoisturePct}%`}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Weather-Based Farming Advisories */}
            <div className="rounded-xl border border-emerald-900/10 bg-emerald-50/70 p-4 dark:border-emerald-800/30 dark:bg-emerald-950/30">
              <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {lang === 'hi' ? 'मौसम आधारित खेती सलाह' : 'Weather-Based Farming Recommendations'}
              </div>
              <ul className="mt-2 space-y-1.5 text-sm text-emerald-950 dark:text-emerald-100">
                {(lang === 'hi' ? weather.advisoriesHi : weather.advisoriesEn).map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 7-Day Forecast */}
            <div>
              <div className="mb-2.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                {lang === 'hi' ? '7 दिन का पूर्वानुमान' : '7-Day Forecast'}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                {weather.forecast.map((day) => {
                  const dt = new Date(`${day.date}T00:00:00`);
                  const dayLabel = dt.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  });
                  return (
                    <div
                      key={day.date}
                      className="flex flex-col justify-between rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-3 text-xs dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="font-semibold text-emerald-950 dark:text-emerald-50">{dayLabel}</div>
                      <div className="my-2 flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                        <WeatherGlyph icon={day.icon} className="size-4" />
                        <span className="truncate">{lang === 'hi' ? day.conditionLabelHi : day.conditionLabelEn}</span>
                      </div>
                      <div className="font-mono-num flex items-baseline justify-between font-semibold text-emerald-950 dark:text-emerald-50">
                        <span>{day.tempMaxC}°</span>
                        <span className="text-slate-500 dark:text-slate-400">{day.tempMinC}°</span>
                      </div>
                      <div className="font-mono-num mt-1 flex items-center justify-between text-[11px] text-sky-700 dark:text-sky-300">
                        <span>
                          {lang === 'hi' ? 'बारिश' : 'Rain'}: {day.rainProbabilityPct}%
                        </span>
                        <span>
                          {day.precipitationMm > 0
                            ? `${lang === 'hi' ? 'मिमी' : ''} ${day.precipitationMm}${lang === 'hi' ? '' : ' mm'}`
                            : ''}
                        </span>
                      </div>
                      {day.uvIndexMax !== null && (
                        <div className="font-mono-num mt-0.5 text-[11px] text-orange-700 dark:text-orange-300">
                          {lang === 'hi' ? 'यूवी' : 'UV'}: {day.uvIndexMax}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
