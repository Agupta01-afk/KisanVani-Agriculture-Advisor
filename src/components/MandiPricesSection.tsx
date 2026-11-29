import { AlertCircle, Loader2, RefreshCw, Store } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { Language, MandiResponse } from '../types/agri';

interface MandiPricesSectionProps {
  lang: Language;
}

const CROPS = ['Wheat', 'Onion', 'Potato', 'Tomato', 'Paddy(Dhan)(Common)', 'Soyabean', 'Cotton', 'Mustard'];
const STATES = ['', 'Maharashtra', 'Madhya Pradesh', 'Uttar Pradesh', 'Punjab', 'Rajasthan', 'Gujarat', 'Karnataka'];

export function MandiPricesSection({ lang }: MandiPricesSectionProps) {
  const t = UI_TEXT[lang];
  const [crop, setCrop] = useState('Wheat');
  const [state, setState] = useState('');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<MandiResponse | null>(null);

  async function loadMandi(selectedCrop = crop, selectedState = state) {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedCrop) qs.set('crop', selectedCrop);
      if (selectedState) qs.set('state', selectedState);
      const res = await apiFetch<MandiResponse>(`/api/mandi?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setData({
        available: false,
        messageEn: err instanceof Error ? err.message : 'Unable to reach Mandi price API.',
        messageHi: 'मंडी भाव सेवा अभी उपलब्ध नहीं है।',
        records: [],
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMandi('Wheat', '');
  }, []);

  function handleFilter(e: FormEvent) {
    e.preventDefault();
    void loadMandi(crop, state);
  }

  return (
    <section
      id="mandi"
      data-testid="mandi-section"
      className="scroll-mt-24 rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md dark:border-white/10 dark:bg-[#142018]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
        <div>
          <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">{t.mandiKicker}</p>
          <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">{t.mandiTitle}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.mandiDesc}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
          <Store className="size-6" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-4 p-6">
        <form onSubmit={handleFilter} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="mandi-crop" className="mb-1 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              {lang === 'hi' ? 'फसल चुनें' : 'Select Crop'}
            </label>
            <select
              id="mandi-crop"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            >
              {CROPS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="mandi-state" className="mb-1 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
              {lang === 'hi' ? 'राज्य (वैकल्पिक)' : 'State (Optional)'}
            </label>
            <select
              id="mandi-state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            >
              {STATES.map((s) => (
                <option key={s || 'all'} value={s}>
                  {s || (lang === 'hi' ? 'सभी राज्य' : 'All States')}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              data-testid="mandi-refresh-btn"
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              <span>{lang === 'hi' ? 'मंडी भाव देखें' : 'Check Mandi Prices'}</span>
            </button>
          </div>
        </form>

        {data && !data.available && (
          <div
            data-testid="mandi-unavailable-notice"
            className="flex items-start gap-3 rounded-xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700/40 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <div>
              <p className="font-semibold">{lang === 'hi' ? 'लाइव मंडी भाव उपलब्ध नहीं' : 'Live Mandi Data Unavailable'}</p>
              <p className="mt-1 text-xs leading-relaxed opacity-90">
                {lang === 'hi' ? data.messageHi : data.messageEn}
              </p>
            </div>
          </div>
        )}

        {data && data.records.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-emerald-900/10 dark:border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF8F3] text-emerald-950 dark:bg-white/5 dark:text-emerald-100">
                <tr>
                  <th className="px-4 py-3 font-semibold">{lang === 'hi' ? 'फसल' : 'Crop'}</th>
                  <th className="px-4 py-3 font-semibold">{lang === 'hi' ? 'मंडी' : 'Market'}</th>
                  <th className="px-4 py-3 font-semibold">{lang === 'hi' ? 'स्थान' : 'Location'}</th>
                  <th className="px-4 py-3 text-right font-semibold">{lang === 'hi' ? 'न्यूनतम (₹)' : 'Min (₹)'}</th>
                  <th className="px-4 py-3 text-right font-semibold">{lang === 'hi' ? 'अधिकतम (₹)' : 'Max (₹)'}</th>
                  <th className="px-4 py-3 text-right font-semibold">{lang === 'hi' ? 'मॉडल भाव (₹)' : 'Modal (₹)'}</th>
                  <th className="px-4 py-3 font-semibold">{lang === 'hi' ? 'दिनांक' : 'Updated'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/10 dark:divide-white/10">
                {data.records.map((rec, idx) => (
                  <tr key={`${rec.marketName}-${idx}`} className="hover:bg-emerald-50/40 dark:hover:bg-white/5">
                    <td className="px-4 py-3 font-semibold text-emerald-950 dark:text-emerald-50">
                      {rec.commodity} {rec.variety ? `(${rec.variety})` : ''}
                    </td>
                    <td className="px-4 py-3">{rec.marketName}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {[rec.district, rec.state].filter(Boolean).join(', ')}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-right">{rec.minPrice ?? '—'}</td>
                    <td className="font-mono-num px-4 py-3 text-right">{rec.maxPrice ?? '—'}</td>
                    <td className="font-mono-num px-4 py-3 text-right font-bold text-emerald-700 dark:text-emerald-300">
                      {rec.modalPrice ?? '—'}
                    </td>
                    <td className="font-mono-num px-4 py-3 text-slate-500">{rec.arrivalDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
