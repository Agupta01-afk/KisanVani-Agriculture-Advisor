import { Loader2, LogOut, ShieldCheck, User, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { apiFetch, clearAccessToken, setAccessToken } from '../lib/api';
import type { FarmerProfile, Language } from '../types/agri';

interface AuthProfileModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  user: FarmerProfile | null;
  dbMode: string;
  onAuthChanged: (user: FarmerProfile | null) => void;
}

export function AuthProfileModal({
  open,
  onClose,
  lang,
  user,
  dbMode,
  onAuthChanged,
}: AuthProfileModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [location, setLocation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Profile editor fields
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pState, setPState] = useState('');
  const [pDistrict, setPDistrict] = useState('');
  const [pLang, setPLang] = useState('hi');
  const [pSoil, setPSoil] = useState('alluvial');
  const [pAcres, setPAcres] = useState('1');
  const [pIrrigation, setPIrrigation] = useState('limited');
  const [pCrops, setPCrops] = useState('');

  useEffect(() => {
    if (user) {
      setPName(user.full_name || '');
      setPPhone(user.phone || '');
      setPLocation(user.location || '');
      setPState(user.state || '');
      setPDistrict(user.district || '');
      setPLang(user.preferred_language || 'hi');
      setPSoil(user.soil_type || 'alluvial');
      setPAcres(String(user.farm_size_acres || 1));
      setPIrrigation(user.irrigation_type || 'limited');
      setPCrops((user.primary_crops || []).join(', '));
    }
  }, [user]);

  if (!open) return null;

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch<{ user: FarmerProfile; accessToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAccessToken(res.accessToken);
      onAuthChanged(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch<{ user: FarmerProfile; accessToken: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, fullName, location, preferredLanguage: lang }),
      });
      setAccessToken(res.accessToken);
      onAuthChanged(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, newPassword: newPassword || undefined }),
      });
      setSuccessMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await apiFetch<{ user: FarmerProfile }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: pName,
          phone: pPhone,
          location: pLocation,
          state: pState,
          district: pDistrict,
          preferred_language: pLang,
          soil_type: pSoil,
          farm_size_acres: Number(pAcres || 1),
          irrigation_type: pIrrigation,
          primary_crops: pCrops
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      onAuthChanged(res.user);
      setSuccessMsg(lang === 'hi' ? 'प्रोफ़ाइल सुरक्षित सहेजी गई।' : 'Profile saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAccessToken();
    onAuthChanged(null);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={user ? 'Farmer Profile' : 'Farmer Sign In'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-emerald-900/15 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#142018]">
        <div className="flex items-center justify-between border-b border-emerald-900/10 pb-4 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
              <User className="size-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-emerald-950 dark:text-emerald-50">
                {user
                  ? lang === 'hi'
                    ? 'किसान प्रोफ़ाइल'
                    : 'Farmer Profile'
                  : lang === 'hi'
                    ? 'किसान खाता लॉगिन / पंजीकरण'
                    : 'Farmer Account Sign In'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {dbMode === 'supabase'
                  ? 'Connected: Supabase Auth & RLS'
                  : 'Preview Storage Active (Configure SUPABASE_URL & SUPABASE_ANON_KEY for cloud Supabase)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="size-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            {successMsg}
          </div>
        )}

        {!user ? (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#FAF8F3] p-1 text-xs font-semibold dark:bg-[#0D1610]">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError('');
                }}
                className={`rounded-lg py-2 ${tab === 'login' ? 'bg-emerald-700 text-white' : 'text-emerald-900 dark:text-emerald-100'}`}
              >
                {lang === 'hi' ? 'लॉगिन' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
                data-testid="auth-tab-register"
                className={`rounded-lg py-2 ${tab === 'register' ? 'bg-emerald-700 text-white' : 'text-emerald-900 dark:text-emerald-100'}`}
              >
                {lang === 'hi' ? 'नया खाता' : 'Register'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('reset');
                  setError('');
                }}
                className={`rounded-lg py-2 ${tab === 'reset' ? 'bg-emerald-700 text-white' : 'text-emerald-900 dark:text-emerald-100'}`}
              >
                {lang === 'hi' ? 'रीसेट' : 'Reset'}
              </button>
            </div>

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'ईमेल' : 'Email'}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    data-testid="auth-email-input"
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'पासवर्ड' : 'Password'}</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    data-testid="auth-password-input"
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  data-testid="auth-login-submit"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 font-semibold text-white hover:bg-emerald-800"
                >
                  {loading && <Loader2 className="size-4 animate-spin" />}
                  <span>{lang === 'hi' ? 'लॉगिन करें' : 'Sign In'}</span>
                </button>

                {dbMode === 'sqlite' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmail('ramesh.patil@kisanvani.in');
                      setPassword('KisanDemo@2026');
                    }}
                    className="w-full rounded-xl border border-emerald-900/15 py-2 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50 dark:border-white/15 dark:text-emerald-200"
                  >
                    {lang === 'hi' ? 'डेमो किसान खाता भरें (Ramesh Patil)' : 'Fill Demo Farmer Credentials'}
                  </button>
                )}
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'पूरा नाम' : 'Full Name'}</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    data-testid="auth-fullname-input"
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'गांव / जिला' : 'Village / District'}</label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder={lang === 'hi' ? 'जैसे नासिक, महाराष्ट्र' : 'e.g. Nashik, Maharashtra'}
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'ईमेल' : 'Email'}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    data-testid="auth-reg-email-input"
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'पासवर्ड (कम से कम 6 अक्षर)' : 'Password (min 6 chars)'}</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    data-testid="auth-reg-password-input"
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  data-testid="auth-register-submit"
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 font-semibold text-white hover:bg-emerald-800"
                >
                  {loading && <Loader2 className="size-4 animate-spin" />}
                  <span>{lang === 'hi' ? 'खाता बनाएं' : 'Create Farmer Account'}</span>
                </button>
              </form>
            )}

            {tab === 'reset' && (
              <form onSubmit={handleReset} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-semibold">{lang === 'hi' ? 'पंजीकृत ईमेल' : 'Registered Email'}</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                  />
                </div>
                {dbMode === 'sqlite' && (
                  <div>
                    <label className="mb-1 block font-semibold">{lang === 'hi' ? 'नया पासवर्ड' : 'New Password'}</label>
                    <input
                      type="password"
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 font-semibold text-white hover:bg-emerald-800"
                >
                  {loading && <Loader2 className="size-4 animate-spin" />}
                  <span>{lang === 'hi' ? 'पासवर्ड रीसेट करें' : 'Reset Password'}</span>
                </button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 rounded-xl bg-emerald-50/80 px-3 py-2 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
              <ShieldCheck className="size-4 shrink-0" />
              <span>{user.email}</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'नाम' : 'Full Name'}</label>
                <input
                  type="text"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'फ़ोन' : 'Phone'}</label>
                <input
                  type="text"
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'गांव / शहर' : 'Location'}</label>
                <input
                  type="text"
                  value={pLocation}
                  onChange={(e) => setPLocation(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'जिला / राज्य' : 'District / State'}</label>
                <input
                  type="text"
                  value={pDistrict || pState}
                  onChange={(e) => {
                    setPDistrict(e.target.value);
                    setPState(e.target.value);
                  }}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'पसंदीदा भाषा' : 'Language'}</label>
                <select
                  value={pLang}
                  onChange={(e) => setPLang(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="hi">हिंदी (Hindi)</option>
                  <option value="en">English</option>
                  <option value="mr">मराठी (Marathi)</option>
                  <option value="pa">ਪੰਜਾਬੀ (Punjabi)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'मिट्टी का प्रकार' : 'Soil Type'}</label>
                <select
                  value={pSoil}
                  onChange={(e) => setPSoil(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="alluvial">Alluvial</option>
                  <option value="black">Black Cotton</option>
                  <option value="red">Red Loam</option>
                  <option value="sandy">Sandy</option>
                  <option value="clay">Clay</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'जमीन (एकड़)' : 'Farm Size (Acres)'}</label>
                <input
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={pAcres}
                  onChange={(e) => setPAcres(e.target.value)}
                  className="font-mono-num h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">{lang === 'hi' ? 'सिंचाई साधन' : 'Irrigation'}</label>
                <select
                  value={pIrrigation}
                  onChange={(e) => setPIrrigation(e.target.value)}
                  className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="limited">Limited</option>
                  <option value="drip">Drip / Sprinkler</option>
                  <option value="abundant">Canal / Borewell</option>
                  <option value="rainfed">Rainfed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold">
                {lang === 'hi' ? 'मुख्य फसलें (कॉमा से अलग लिखें)' : 'Primary Crops (comma separated)'}
              </label>
              <input
                type="text"
                value={pCrops}
                onChange={(e) => setPCrops(e.target.value)}
                placeholder="Wheat, Onion, Soybean"
                className="h-10 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={handleLogout}
                data-testid="auth-logout-btn"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-red-200 px-4 font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/40 dark:text-red-300"
              >
                <LogOut className="size-4" />
                <span>{lang === 'hi' ? 'लॉगआउट' : 'Sign Out'}</span>
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-5 font-semibold text-white hover:bg-emerald-800"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                <span>{lang === 'hi' ? 'प्रोफ़ाइल सहेजें' : 'Save Profile'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
