import {
  AlertTriangle,
  Bot,
  Camera,
  FileSearch,
  Loader2,
  Mic,
  Search,
  Send,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type {
  ChatMessage,
  DiseaseVisionAnalysis,
  FarmerProfile,
  Language,
  LiveWeatherPayload,
} from '../types/agri';

interface CropKnowledgeResult {
  id: string;
  nameEn: string;
  nameHi: string;
  season: string;
  soilEn: string;
  soilHi: string;
  waterEn: string;
  waterHi: string;
  seedRateEn: string;
  seedRateHi: string;
  summaryEn: string;
  summaryHi: string;
}

interface DiseaseKnowledgeResult {
  id: string;
  nameEn: string;
  nameHi: string;
  cropEn: string;
  cropHi: string;
  symptomsEn: string;
  symptomsHi: string;
  firstStepsEn: string;
  firstStepsHi: string;
}

interface KnowledgeAndChatGridProps {
  lang: Language;
  user: FarmerProfile | null;
  weather: LiveWeatherPayload | null;
  chatRef?: React.RefObject<HTMLDivElement | null>;
  onScanCompleted?: () => void;
}

export function KnowledgeAndChatGrid({
  lang,
  user,
  weather,
  chatRef,
  onScanCompleted,
}: KnowledgeAndChatGridProps) {
  const t = UI_TEXT[lang];

  // Knowledge vs Disease Scan mode
  const [leftTab, setLeftTab] = useState<'knowledge' | 'scan'>('knowledge');
  const [cropQuery, setCropQuery] = useState('');
  const [diseaseQuery, setDiseaseQuery] = useState('');
  const [crops, setCrops] = useState<CropKnowledgeResult[]>([]);
  const [diseases, setDiseases] = useState<DiseaseKnowledgeResult[]>([]);
  const [knowledgeLoaded, setKnowledgeLoaded] = useState(false);

  // Crop Disease Scan state
  const [scanPreview, setScanPreview] = useState('');
  const [scanMime, setScanMime] = useState('image/jpeg');
  const [scanCropHint, setScanCropHint] = useState('');
  const [scanNotes, setScanNotes] = useState('');
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<DiseaseVisionAnalysis | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Chatbot state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  async function runKnowledgeSearch(cropQ = cropQuery, diseaseQ = diseaseQuery) {
    try {
      const res = await apiFetch<{ crops: CropKnowledgeResult[]; diseases: DiseaseKnowledgeResult[] }>(
        `/api/knowledge?crop=${encodeURIComponent(cropQ)}&disease=${encodeURIComponent(diseaseQ)}`
      );
      setCrops(res.crops);
      setDiseases(res.diseases);
      setKnowledgeLoaded(true);
    } catch {
      // Keep quiet on initial search
    }
  }

  useEffect(() => {
    void runKnowledgeSearch('', '');
  }, []);

  useEffect(() => {
    if (!user) {
      setMessages([]);
      return;
    }
    apiFetch<{ messages: ChatMessage[] }>('/api/ai/chat/history')
      .then((res) => setMessages(res.messages || []))
      .catch(() => {});
  }, [user]);

  function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setScanError(lang === 'hi' ? 'कृपया केवल JPG, PNG या WEBP फोटो चुनें।' : 'Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setScanError(lang === 'hi' ? 'फोटो का आकार 8 MB से कम होना चाहिए।' : 'Image must be smaller than 8 MB.');
      return;
    }
    setScanError('');
    setScanResult(null);
    setScanMime(file.type);
    const reader = new FileReader();
    reader.onload = () => setScanPreview(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleRunDiseaseScan(e: FormEvent) {
    e.preventDefault();
    if (!scanPreview) {
      setScanError(lang === 'hi' ? 'कृपया पहले फसल की फोटो अपलोड करें।' : 'Please upload or capture a crop photo first.');
      return;
    }
    setScanLoading(true);
    setScanError('');
    try {
      const res = await apiFetch<{ analysis: DiseaseVisionAnalysis }>('/api/ai/disease-scan', {
        method: 'POST',
        body: JSON.stringify({
          imageBase64: scanPreview,
          mimeType: scanMime,
          cropHint: scanCropHint,
          notes: scanNotes,
          language: lang,
        }),
      });
      setScanResult(res.analysis);
      onScanCompleted?.();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Disease scan failed.');
    } finally {
      setScanLoading(false);
    }
  }

  async function sendChatMessage(textToSend: string, mode: 'text' | 'voice' = 'text') {
    const clean = textToSend.trim();
    if (!clean || chatLoading) return;

    const userMsg: ChatMessage = { id: `local-${Date.now()}`, role: 'user', message: clean, input_mode: mode };
    setMessages((prev) => [...prev, userMsg]);
    setChatInput('');
    setChatLoading(true);
    setChatError('');

    try {
      const weatherContext = weather
        ? `${weather.locationName}: ${weather.current.tempC}°C, ${weather.current.conditionLabelEn}, Rain Prob ${weather.current.rainProbabilityPct}%`
        : '';
      const res = await apiFetch<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          language: lang,
          inputMode: mode,
          weatherContext,
        }),
      });
      setMessages((prev) => [
        ...prev,
        { id: `bot-${Date.now()}`, role: 'assistant', message: res.reply, input_mode: mode },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach Krishi Mitra.');
    } finally {
      setChatLoading(false);
    }
  }

  function handleChatVoiceInput() {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setChatError(
        lang === 'hi'
          ? 'सीधे माइक के लिए ऊपर "बोलकर पूछें" कार्ड का उपयोग करें।'
          : 'Use the "Ask By Voice" card above to record voice in any browser.'
      );
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    rec.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.onresult = (event) => {
      const spoken = event.results?.[0]?.[0]?.transcript?.trim();
      if (spoken) {
        void sendChatMessage(spoken, 'voice');
      }
    };
    rec.start();
  }

  const quickPrompts =
    lang === 'hi'
      ? ['गेहूं में यूरिया', 'गेहूं का पीला रतुआ', 'ड्रिप सिंचाई सुझाव']
      : ['Urea schedule for wheat', 'Wheat yellow rust control', 'Drip irrigation tips'];

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left 5 cols: Knowledge Search + AI Crop Disease Scanner */}
      <div
        id="disease-scan"
        className="scroll-mt-24 flex flex-col rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md lg:col-span-5 dark:border-white/10 dark:bg-[#142018]"
      >
        <div className="border-b border-emerald-900/10 p-6 dark:border-white/10">
          <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">{t.knowledgeTitle}</h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{t.knowledgeDesc}</p>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#FAF8F3] p-1 dark:bg-[#0D1610]">
            <button
              type="button"
              onClick={() => setLeftTab('knowledge')}
              data-testid="tab-knowledge-search"
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                leftTab === 'knowledge'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-emerald-900 hover:bg-emerald-900/5 dark:text-emerald-100'
              }`}
            >
              {t.tabKnowledge}
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('scan')}
              data-testid="tab-disease-scan"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                leftTab === 'scan'
                  ? 'bg-emerald-700 text-white shadow-sm'
                  : 'text-emerald-900 hover:bg-emerald-900/5 dark:text-emerald-100'
              }`}
            >
              <Camera className="size-3.5" aria-hidden="true" />
              <span>{t.tabDiseaseScan}</span>
            </button>
          </div>
        </div>

        {leftTab === 'knowledge' ? (
          <div className="flex flex-1 flex-col gap-3 p-6">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={cropQuery}
                onChange={(e) => {
                  setCropQuery(e.target.value);
                  void runKnowledgeSearch(e.target.value, diseaseQuery);
                }}
                placeholder={t.searchCropPh}
                aria-label={t.searchCropPh}
                className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white pl-10 pr-10 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
              <button
                type="button"
                onClick={() => void runKnowledgeSearch(cropQuery, diseaseQuery)}
                aria-label={t.searchCropPh}
                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
              >
                <Search className="size-4" />
              </button>
            </div>

            <div className="relative">
              <FileSearch
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={diseaseQuery}
                onChange={(e) => {
                  setDiseaseQuery(e.target.value);
                  void runKnowledgeSearch(cropQuery, e.target.value);
                }}
                placeholder={t.searchDiseasePh}
                aria-label={t.searchDiseasePh}
                className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white pl-10 pr-10 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
              <button
                type="button"
                onClick={() => void runKnowledgeSearch(cropQuery, diseaseQuery)}
                aria-label={t.searchDiseasePh}
                className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
              >
                <Search className="size-4" />
              </button>
            </div>

            {knowledgeLoaded && (
              <div className="mt-1 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {crops.slice(0, 3).map((crop) => (
                  <div
                    key={crop.id}
                    className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-3 text-xs dark:border-white/10 dark:bg-white/5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-900 dark:text-emerald-200">
                        {lang === 'hi' ? crop.nameHi : crop.nameEn}
                      </span>
                      <span className="text-[11px] font-medium uppercase text-slate-500">{crop.season}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">
                      {lang === 'hi' ? crop.summaryHi : crop.summaryEn}
                    </p>
                    <p className="mt-1 text-[11px] text-emerald-800 dark:text-emerald-300">
                      {lang === 'hi' ? `बीज दर: ${crop.seedRateHi}` : `Seed rate: ${crop.seedRateEn}`}
                    </p>
                  </div>
                ))}

                {diseases.slice(0, 3).map((dis) => (
                  <div
                    key={dis.id}
                    className="rounded-xl border border-amber-900/15 bg-amber-50/50 p-3 text-xs dark:border-amber-700/30 dark:bg-amber-950/20"
                  >
                    <div className="font-bold text-amber-950 dark:text-amber-200">
                      {lang === 'hi' ? dis.nameHi : dis.nameEn} ·{' '}
                      <span className="font-normal">{lang === 'hi' ? dis.cropHi : dis.cropEn}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200">
                      <strong>{lang === 'hi' ? 'लक्षण:' : 'Symptoms:'}</strong>{' '}
                      {lang === 'hi' ? dis.symptomsHi : dis.symptomsEn}
                    </p>
                    <p className="mt-1 text-emerald-900 dark:text-emerald-300">
                      <strong>{lang === 'hi' ? 'शुरुआती कदम:' : 'First steps:'}</strong>{' '}
                      {lang === 'hi' ? dis.firstStepsHi : dis.firstStepsEn}
                    </p>
                  </div>
                ))}

                {crops.length === 0 && diseases.length === 0 && (
                  <p className="py-4 text-center text-xs text-slate-500">
                    {lang === 'hi' ? 'कोई मिलान नहीं मिला। AI चैट या फोटो स्कैन आज़माएं।' : 'No matching guide. Try AI chat or photo scan.'}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleRunDiseaseScan} className="flex flex-1 flex-col gap-3 p-6">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleFileSelected}
              data-testid="disease-scan-file-input"
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-700/30 bg-[#FAF8F3] p-5 text-center transition hover:border-emerald-700 dark:border-emerald-400/30 dark:bg-white/5"
            >
              {scanPreview ? (
                <img
                  src={scanPreview}
                  alt={lang === 'hi' ? 'अपलोड की गई फसल की फोटो' : 'Uploaded crop photo'}
                  className="max-h-40 rounded-xl object-contain"
                />
              ) : (
                <>
                  <Upload className="size-7 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                  <span className="mt-2 text-xs font-semibold text-emerald-950 dark:text-emerald-50">
                    {lang === 'hi' ? 'पत्ती या फसल की फोटो अपलोड / कैप्चर करें' : 'Upload or Capture Crop Leaf Photo'}
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-500">JPG, PNG, WEBP · Max 8 MB</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={scanCropHint}
                onChange={(e) => setScanCropHint(e.target.value)}
                placeholder={lang === 'hi' ? 'फसल का नाम (जैसे टमाटर)' : 'Crop name (e.g. Tomato)'}
                className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
              <input
                type="text"
                value={scanNotes}
                onChange={(e) => setScanNotes(e.target.value)}
                placeholder={lang === 'hi' ? 'अतिरिक्त विवरण (वैकल्पिक)' : 'Notes (optional)'}
                className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
            </div>

            {scanError && (
              <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                {scanError}
              </p>
            )}

            <button
              type="submit"
              disabled={scanLoading || !scanPreview}
              data-testid="disease-scan-submit-btn"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              {scanLoading ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
              <span>{lang === 'hi' ? 'AI से रोग जांचें' : 'Analyze Crop With AI'}</span>
            </button>

            {scanResult && (
              <div
                data-testid="disease-scan-result"
                className={`space-y-2 rounded-xl border p-3.5 text-xs ${
                  scanResult.is_uncertain
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700/40 dark:bg-amber-950/30 dark:text-amber-100'
                    : 'border-emerald-900/15 bg-emerald-50/70 text-emerald-950 dark:border-emerald-700/30 dark:bg-emerald-950/30 dark:text-emerald-50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold">{scanResult.disease_name}</div>
                    <div className="text-[11px] opacity-80">
                      {scanResult.crop_name} · {lang === 'hi' ? 'गंभीरता' : 'Severity'}: {scanResult.severity} ·{' '}
                      {lang === 'hi' ? 'विश्वास' : 'Confidence'}: {scanResult.confidence_level}
                    </div>
                  </div>
                  {scanResult.is_uncertain && <AlertTriangle className="size-5 shrink-0 text-amber-600" />}
                </div>

                {scanResult.is_uncertain ? (
                  <p className="font-medium">{scanResult.uncertainty_reason}</p>
                ) : (
                  <>
                    {scanResult.symptoms?.length > 0 && (
                      <div>
                        <strong>{lang === 'hi' ? 'लक्षण:' : 'Symptoms:'}</strong> {scanResult.symptoms.join(', ')}
                      </div>
                    )}
                    <div>
                      <strong>{lang === 'hi' ? 'उपचार:' : 'Treatment:'}</strong> {scanResult.treatment}
                    </div>
                    <div>
                      <strong>{lang === 'hi' ? 'रोकथाम:' : 'Prevention:'}</strong> {scanResult.prevention}
                    </div>
                  </>
                )}
                <div className="border-t border-black/10 pt-1.5 text-[11px] opacity-85 dark:border-white/10">
                  {scanResult.when_to_consult_expert}
                </div>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Right 7 cols: Krishi Mitra 24/7 AI Chatbot */}
      <div
        ref={chatRef}
        id="krishi-mitra"
        className="scroll-mt-24 flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md lg:col-span-7 dark:border-white/10 dark:bg-[#142018]"
      >
        <div className="flex items-center justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
              <Bot className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-emerald-950 dark:text-emerald-50">{t.chatTitle}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">{t.chatDesc}</p>
            </div>
          </div>
          <span className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
            {t.chatReady}
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-4 p-6">
          <div data-testid="chat-messages-list" className="max-h-80 min-h-56 space-y-3 overflow-y-auto pr-1">
            <div className="max-w-[85%] rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50">
              {t.chatWelcome}
            </div>

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-[#FAF8F3] text-emerald-950 border border-emerald-900/10 dark:bg-white/10 dark:text-emerald-50 dark:border-white/10'
                  }`}
                >
                  {m.message}
                </div>
              </div>
            ))}

            {chatLoading && (
              <div className="inline-flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                <Loader2 className="size-3.5 animate-spin" />
                <span>{lang === 'hi' ? 'कृषि मित्र सोच रहा है...' : 'Krishi Mitra is thinking...'}</span>
              </div>
            )}
          </div>

          {chatError && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
              {chatError}
            </p>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendChatMessage(prompt)}
                  className="rounded-full border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-50 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-100"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage(chatInput);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={t.chatInputPh}
                aria-label={t.chatInputPh}
                data-testid="chat-input"
                className="h-11 flex-1 rounded-xl border border-emerald-900/15 bg-white px-4 text-sm text-emerald-950 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
              <button
                type="button"
                onClick={handleChatVoiceInput}
                aria-label={t.voiceTapHint}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-emerald-900/15 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-200"
              >
                <Mic className="size-4" aria-hidden="true" />
              </button>
              <button
                type="submit"
                disabled={!chatInput.trim() || chatLoading}
                data-testid="chat-send-btn"
                aria-label={lang === 'hi' ? 'सवाल भेजें' : 'Send question'}
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-700 text-white transition-colors hover:bg-emerald-800 disabled:opacity-45"
              >
                <Send className="size-4" aria-hidden="true" />
              </button>
            </form>

            <div className="flex items-start gap-2 rounded-xl border border-amber-900/15 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-700/30 dark:bg-amber-950/30 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <span>{t.chatDisclaimer}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
