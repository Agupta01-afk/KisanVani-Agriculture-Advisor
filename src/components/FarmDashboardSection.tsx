import { Activity, Bell, Camera, ClipboardList, Loader2, Plus, Sprout, UserCheck } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type {
  CropRecord,
  CropScanRecord,
  FarmerProfile,
  HealthRecord,
  Language,
  NotificationRecord,
} from '../types/agri';

interface SavedRecommendation {
  id: string;
  title: string;
  summary: string;
  location: string;
  season: string;
  created_at: string;
}

interface FarmDashboardSectionProps {
  lang: Language;
  user: FarmerProfile | null;
  refreshTrigger: number;
  onOpenAuth: () => void;
  onNotificationsLoaded: (list: NotificationRecord[]) => void;
}

export function FarmDashboardSection({
  lang,
  user,
  refreshTrigger,
  onOpenAuth,
  onNotificationsLoaded,
}: FarmDashboardSectionProps) {
  const t = UI_TEXT[lang];
  const [crops, setCrops] = useState<CropRecord[]>([]);
  const [healthRecords, setHealthRecords] = useState<HealthRecord[]>([]);
  const [scans, setScans] = useState<CropScanRecord[]>([]);
  const [recs, setRecs] = useState<SavedRecommendation[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Add crop form
  const [showAddCrop, setShowAddCrop] = useState(false);
  const [newCropName, setNewCropName] = useState('');
  const [newCropSeason, setNewCropSeason] = useState('kharif');
  const [newCropAcres, setNewCropAcres] = useState('1');
  const [newCropStage, setNewCropStage] = useState('vegetative');

  // Add health check form
  const [selectedCropId, setSelectedCropId] = useState('');
  const [healthStatus, setHealthStatus] = useState<'healthy' | 'attention' | 'critical'>('healthy');
  const [moisturePct, setMoisturePct] = useState('55');
  const [observations, setObservations] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState('');

  async function loadDashboard() {
    if (!user) return;
    setLoading(true);
    try {
      const [cRes, hRes, sRes, rRes, nRes] = await Promise.all([
        apiFetch<{ crops: CropRecord[] }>('/api/crops'),
        apiFetch<{ records: HealthRecord[] }>('/api/health-records'),
        apiFetch<{ scans: CropScanRecord[] }>('/api/scans'),
        apiFetch<{ recommendations: SavedRecommendation[] }>('/api/recommendations'),
        apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications'),
      ]);
      setCrops((prev) => {
        const fetched = cRes.crops || [];
        const fetchedIds = new Set(fetched.map((c) => c.id));
        const localOnly = prev.filter((c) => !fetchedIds.has(c.id));
        return [...localOnly, ...fetched];
      });
      if (cRes.crops?.length && !selectedCropId) {
        setSelectedCropId(cRes.crops[0].id);
      }
      setHealthRecords(hRes.records || []);
      setScans(sRes.scans || []);
      setRecs(rRes.recommendations || []);
      setNotifications(nRes.notifications || []);
      onNotificationsLoaded(nRes.notifications || []);
    } catch {
      // ignore transient
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) {
      void loadDashboard();
    } else {
      setCrops([]);
      setHealthRecords([]);
      setScans([]);
      setRecs([]);
      setNotifications([]);
      onNotificationsLoaded([]);
    }
  }, [user, refreshTrigger]);

  async function handleAddCrop(e: FormEvent) {
    e.preventDefault();
    if (!newCropName.trim()) return;
    setSubmitting(true);
    setFormMsg('');
    try {
      const res = await apiFetch<{ crop: CropRecord }>('/api/crops', {
        method: 'POST',
        body: JSON.stringify({
          crop_name: newCropName.trim(),
          season: newCropSeason,
          area_acres: Number(newCropAcres || 1),
          growth_stage: newCropStage,
          soil_type: user?.soil_type || 'alluvial',
        }),
      });
      setCrops((prev) => (prev.some((c) => c.id === res.crop.id) ? prev : [res.crop, ...prev]));
      setSelectedCropId(res.crop.id);
      setNewCropName('');
      setShowAddCrop(false);
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Failed to add crop.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddHealth(e: FormEvent) {
    e.preventDefault();
    if (!selectedCropId || !observations.trim()) return;
    setSubmitting(true);
    setFormMsg('');
    try {
      await apiFetch('/api/health-records', {
        method: 'POST',
        body: JSON.stringify({
          crop_id: selectedCropId,
          health_status: healthStatus,
          soil_moisture_pct: moisturePct ? Number(moisturePct) : null,
          observations: observations.trim(),
        }),
      });
      setObservations('');
      await loadDashboard();
    } catch (err) {
      setFormMsg(err instanceof Error ? err.message : 'Failed to log health record.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      id="farm-dashboard"
      data-testid="farm-dashboard-section"
      className="scroll-mt-24 rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md dark:border-white/10 dark:bg-[#142018]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
        <div>
          <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">{t.farmKicker}</p>
          <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">{t.farmTitle}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.farmDesc}</p>
        </div>

        {user && (
          <button
            type="button"
            onClick={() => setShowAddCrop((prev) => !prev)}
            data-testid="toggle-add-crop-btn"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{lang === 'hi' ? 'नई फसल जोड़ें' : 'Add Crop'}</span>
          </button>
        )}
      </div>

      <div className="p-6">
        {!user ? (
          <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-dashed border-emerald-900/20 bg-[#FAF8F3] p-6 text-center sm:flex-row sm:text-left dark:border-white/15 dark:bg-white/5">
            <div>
              <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                {lang === 'hi'
                  ? 'अपने खेत, फसल स्वास्थ्य और स्कैन इतिहास को सुरक्षित सहेजने के लिए लॉगिन करें'
                  : 'Sign in to save your crops, soil health logs, and disease scan history'}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {lang === 'hi'
                  ? 'लॉगिन के बाद आपकी फसल योजनाएं, अलर्ट और कृषि मित्र चैट सुरक्षित रहती हैं।'
                  : 'Your farming plans, alerts, and Krishi Mitra conversations stay linked to your farmer profile.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
            >
              <UserCheck className="size-4" aria-hidden="true" />
              <span>{t.loginBtn}</span>
            </button>
          </div>
        ) : loading && crops.length === 0 ? (
          <div className="flex items-center justify-center py-10 text-sm text-emerald-800 dark:text-emerald-200">
            <Loader2 className="mr-2 size-5 animate-spin" />
            <span>{lang === 'hi' ? 'खेत का डेटा लोड हो रहा है...' : 'Loading your farm dashboard...'}</span>
          </div>
        ) : (
          <div className="space-y-6">
            {showAddCrop && (
              <form
                onSubmit={handleAddCrop}
                className="grid grid-cols-1 gap-3 rounded-2xl border border-emerald-900/15 bg-[#FAF8F3] p-4 sm:grid-cols-5 dark:border-white/15 dark:bg-white/5"
              >
                <input
                  type="text"
                  required
                  value={newCropName}
                  onChange={(e) => setNewCropName(e.target.value)}
                  placeholder={lang === 'hi' ? 'फसल नाम (जैसे गेहूं)' : 'Crop name (e.g. Wheat)'}
                  className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 sm:col-span-2 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
                <select
                  value={newCropSeason}
                  onChange={(e) => setNewCropSeason(e.target.value)}
                  className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="kharif">Kharif</option>
                  <option value="rabi">Rabi</option>
                  <option value="zaid">Zaid</option>
                </select>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={newCropAcres}
                  onChange={(e) => setNewCropAcres(e.target.value)}
                  placeholder="Acres"
                  className="font-mono-num h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  {lang === 'hi' ? 'सहेजें' : 'Save Crop'}
                </button>
                <input
                  type="text"
                  value={newCropStage}
                  onChange={(e) => setNewCropStage(e.target.value)}
                  placeholder={lang === 'hi' ? 'अवस्था (जैसे vegetative)' : 'Stage (e.g. vegetative)'}
                  className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 sm:col-span-2 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </form>
            )}

            {formMsg && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                {formMsg}
              </p>
            )}

            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Sprout className="size-4 text-emerald-700" />
                  <span>{lang === 'hi' ? 'मेरी फसलें' : 'Active Crops'}</span>
                </div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
                  {crops.length}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Activity className="size-4 text-sky-600" />
                  <span>{lang === 'hi' ? 'स्वास्थ्य जांच' : 'Health Logs'}</span>
                </div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
                  {healthRecords.length}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Camera className="size-4 text-amber-600" />
                  <span>{lang === 'hi' ? 'रोग स्कैन' : 'Disease Scans'}</span>
                </div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
                  {scans.length}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-4 dark:border-white/10 dark:bg-white/5">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Bell className="size-4 text-rose-600" />
                  <span>{lang === 'hi' ? 'नई सूचनाएं' : 'Unread Alerts'}</span>
                </div>
                <div className="font-mono-num mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">
                  {notifications.filter((n) => !n.is_read).length}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Crops & Log Health */}
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-emerald-50">
                  <ClipboardList className="size-4 text-emerald-700" />
                  <span>{lang === 'hi' ? 'फसल स्वास्थ्य और नमी दर्ज करें' : 'Log Crop Health & Soil Moisture'}</span>
                </h3>

                {crops.length > 0 ? (
                  <>
                    <div className="space-y-2">
                      {crops.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-emerald-900/10 bg-[#FAF8F3] px-4 py-2.5 text-xs dark:border-white/10 dark:bg-white/5"
                        >
                          <div>
                            <div className="font-bold text-emerald-950 dark:text-emerald-50">{c.crop_name}</div>
                            <div className="text-slate-500 dark:text-slate-400">
                              {c.season} · {c.area_acres} {lang === 'hi' ? 'एकड़' : 'acres'} · {c.growth_stage}
                            </div>
                          </div>
                          {c.soil_moisture_pct !== null && (
                            <span className="font-mono-num font-semibold text-sky-700 dark:text-sky-300">
                              {c.soil_moisture_pct}% {lang === 'hi' ? 'नमी' : 'moisture'}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAddHealth} className="space-y-2.5 rounded-xl border border-emerald-900/10 p-3.5 text-xs dark:border-white/10">
                      <div className="grid grid-cols-3 gap-2">
                        <select
                          value={selectedCropId}
                          onChange={(e) => setSelectedCropId(e.target.value)}
                          className="h-9 rounded-lg border border-emerald-900/15 bg-white px-2 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                        >
                          {crops.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.crop_name}
                            </option>
                          ))}
                        </select>
                        <select
                          value={healthStatus}
                          onChange={(e) => setHealthStatus(e.target.value as 'healthy' | 'attention' | 'critical')}
                          className="h-9 rounded-lg border border-emerald-900/15 bg-white px-2 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                        >
                          <option value="healthy">{lang === 'hi' ? 'स्वस्थ' : 'Healthy'}</option>
                          <option value="attention">{lang === 'hi' ? 'ध्यान दें' : 'Attention'}</option>
                          <option value="critical">{lang === 'hi' ? 'गंभीर' : 'Critical'}</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={moisturePct}
                          onChange={(e) => setMoisturePct(e.target.value)}
                          placeholder={lang === 'hi' ? 'नमी %' : 'Moisture %'}
                          className="font-mono-num h-9 rounded-lg border border-emerald-900/15 bg-white px-2 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                        />
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={observations}
                          onChange={(e) => setObservations(e.target.value)}
                          placeholder={lang === 'hi' ? 'आज के खेत निरीक्षण लिखें...' : 'Field observations today...'}
                          className="h-9 flex-1 rounded-lg border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                        />
                        <button
                          type="submit"
                          disabled={submitting || !observations.trim()}
                          className="h-9 rounded-lg bg-emerald-700 px-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                        >
                          {lang === 'hi' ? 'दर्ज करें' : 'Log'}
                        </button>
                      </div>
                    </form>
                  </>
                ) : (
                  <p className="rounded-xl bg-[#FAF8F3] p-4 text-xs text-slate-500 dark:bg-white/5">
                    {lang === 'hi' ? 'अपनी पहली फसल जोड़ने के लिए ऊपर "नई फसल जोड़ें" दबाएं।' : 'Click "Add Crop" above to track your first field crop.'}
                  </p>
                )}
              </div>

              {/* Saved Recommendations & Scans */}
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                  {lang === 'hi' ? 'पिछली सलाह और स्कैन इतिहास' : 'Recent Advisories & Scan History'}
                </h3>

                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1 text-xs">
                  {scans.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-start gap-3 rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-3 dark:border-white/10 dark:bg-white/5"
                    >
                      {s.image_url && (
                        <img
                          src={s.image_url}
                          alt={s.detected_disease}
                          referrerPolicy="no-referrer"
                          className="size-12 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div>
                        <div className="font-bold text-emerald-950 dark:text-emerald-50">{s.detected_disease}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.crop_name} · {s.confidence_level} · {new Date(s.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                  ))}

                  {recs.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-emerald-900/10 bg-emerald-50/50 p-3 dark:border-white/10 dark:bg-emerald-950/30"
                    >
                      <div className="font-bold text-emerald-900 dark:text-emerald-200">{r.title}</div>
                      <p className="mt-1 text-slate-700 dark:text-slate-200">{r.summary}</p>
                    </div>
                  ))}

                  {scans.length === 0 && recs.length === 0 && (
                    <p className="rounded-xl bg-[#FAF8F3] p-4 text-slate-500 dark:bg-white/5">
                      {lang === 'hi'
                        ? 'फसल सलाह या फोटो स्कैन चलाने पर यहां आपका इतिहास दिखेगा।'
                        : 'Your saved crop advisories and disease scans will appear here.'}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
