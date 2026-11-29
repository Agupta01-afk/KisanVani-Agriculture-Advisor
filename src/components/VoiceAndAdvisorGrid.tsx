import {
  ArrowRight,
  Loader2,
  Mic,
  Play,
  Sprout,
  Square,
  Volume2,
} from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { SUPPORTED_VOICE_LANGUAGES, UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { FarmingAdviceOutput, Language, LiveWeatherPayload } from '../types/agri';

interface VoiceAndAdvisorGridProps {
  lang: Language;
  weather: LiveWeatherPayload | null;
  defaultLocation?: string;
  onRecommendationSaved?: () => void;
}

export function VoiceAndAdvisorGrid({
  lang,
  weather,
  defaultLocation,
  onRecommendationSaved,
}: VoiceAndAdvisorGridProps) {
  const t = UI_TEXT[lang];

  // Voice AI State
  const [voiceLang, setVoiceLang] = useState<string>(lang);
  const [listening, setListening] = useState(false);
  const [processingVoice, setProcessingVoice] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceAnswer, setVoiceAnswer] = useState('');
  const [speakAnswer, setSpeakAnswer] = useState(true);
  const [voiceError, setVoiceError] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  // Crop Advisor Form State
  const [location, setLocation] = useState(defaultLocation || '');
  const [soilType, setSoilType] = useState('alluvial');
  const [soilPh, setSoilPh] = useState('');
  const [waterAvailability, setWaterAvailability] = useState('limited');
  const [season, setSeason] = useState('kharif');
  const [acres, setAcres] = useState('1');
  const [cropName, setCropName] = useState('');
  const [growthStage, setGrowthStage] = useState('pre_sowing');
  const [soilMoisturePct, setSoilMoisturePct] = useState('');
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorError, setAdvisorError] = useState('');
  const [advice, setAdvice] = useState<FarmingAdviceOutput | null>(null);

  async function playTtsResponse(text: string, targetLang: string) {
    try {
      const tts = await apiFetch<{ audioBase64: string; mimeType: string }>('/api/ai/voice-speak', {
        method: 'POST',
        body: JSON.stringify({ text, language: targetLang }),
      });
      const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
      await audio.play();
    } catch {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = targetLang === 'en' ? 'en-IN' : 'hi-IN';
        window.speechSynthesis.speak(utter);
      }
    }
  }

  async function handleVoiceQuestionSubmit(spokenText: string) {
    const clean = spokenText.trim();
    if (!clean) return;
    setProcessingVoice(true);
    setVoiceError('');
    try {
      const weatherContext = weather
        ? `${weather.locationName}: ${weather.current.tempC}°C, ${weather.current.conditionLabelEn}, Humidity ${weather.current.humidityPct}%`
        : '';
      const res = await apiFetch<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          language: voiceLang,
          inputMode: 'voice',
          weatherContext,
        }),
      });
      setVoiceAnswer(res.reply);
      if (speakAnswer) {
        await playTtsResponse(res.reply, voiceLang);
      }
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice AI error.');
    } finally {
      setProcessingVoice(false);
    }
  }

  async function startVoiceCapture() {
    setVoiceError('');
    setVoiceAnswer('');

    // Prefer MediaRecorder + Gemini 3.5 Transcribe so all browsers & Indian languages work reliably
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        audioChunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((tr) => tr.stop());
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 400) {
            setVoiceError(lang === 'hi' ? 'कोई आवाज़ रिकॉर्ड नहीं हुई। कृपया फिर बोलें।' : 'No audio captured. Please try again.');
            return;
          }
          setProcessingVoice(true);
          try {
            const reader = new FileReader();
            const base64 = await new Promise<string>((resolve, reject) => {
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('Audio read error'));
              reader.readAsDataURL(blob);
            });
            const tr = await apiFetch<{ transcript: string }>('/api/ai/voice-transcribe', {
              method: 'POST',
              body: JSON.stringify({
                audioBase64: base64,
                mimeType: blob.type || 'audio/webm',
                language: voiceLang,
              }),
            });
            setTranscript(tr.transcript);
            await handleVoiceQuestionSubmit(tr.transcript);
          } catch (err) {
            setVoiceError(err instanceof Error ? err.message : 'Audio transcription failed.');
            setProcessingVoice(false);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setListening(true);
        return;
      } catch {
        // Fall through to Web Speech API if mic permissions or MediaRecorder unavailable
      }
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        lang === 'hi'
          ? 'माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र में माइक अनुमति दें।'
          : 'Microphone access unavailable. Please allow microphone permission in your browser.'
      );
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    const selected = SUPPORTED_VOICE_LANGUAGES.find((l) => l.code === voiceLang);
    recognition.lang = selected?.bcp47 || 'hi-IN';
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || '';
      setTranscript(spoken);
      void handleVoiceQuestionSubmit(spoken);
    };
    recognition.onerror = () => {
      setListening(false);
      setVoiceError(lang === 'hi' ? 'माइक्रोफ़ोन सुनने में त्रुटि आई।' : 'Speech recognition error.');
    };
    recognition.onend = () => setListening(false);
    speechRecRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function stopVoiceCapture() {
    setListening(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (speechRecRef.current) {
      speechRecRef.current.stop();
    }
  }

  async function handleAdvisorSubmit(e: FormEvent) {
    e.preventDefault();
    if (!location.trim()) {
      setAdvisorError(lang === 'hi' ? 'कृपया गांव, जिला या शहर का नाम लिखें।' : 'Please enter your village, district, or city.');
      return;
    }
    setAdvisorLoading(true);
    setAdvisorError('');
    try {
      const weatherSummary = weather
        ? `${weather.locationName}: ${weather.current.tempC}°C, ${weather.current.conditionLabelEn}, Rain Prob ${weather.current.rainProbabilityPct}%, Humidity ${weather.current.humidityPct}%`
        : '';

      const res = await apiFetch<{ advice: FarmingAdviceOutput }>('/api/ai/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          location,
          soilType,
          soilPh: soilPh || null,
          waterAvailability,
          season,
          acres: Number(acres || 1),
          cropName,
          growthStage,
          soilMoisturePct: soilMoisturePct !== '' ? Number(soilMoisturePct) : null,
          weatherSummary,
          language: lang,
        }),
      });
      setAdvice(res.advice);
      onRecommendationSaved?.();
    } catch (err) {
      setAdvisorError(err instanceof Error ? err.message : 'Failed to get recommendations.');
    } finally {
      setAdvisorLoading(false);
    }
  }

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left 1/3: Voice AI */}
      <div className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md lg:col-span-4 dark:border-white/10 dark:bg-[#142018]">
        <div className="flex items-start justify-between gap-3 border-b border-emerald-900/10 p-6 dark:border-white/10">
          <div>
            <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">{t.voiceKicker}</p>
            <h2 className="mt-1 text-xl font-bold text-emerald-950 dark:text-emerald-50">{t.voiceTitle}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{t.voiceDesc}</p>
          </div>
          <div className="rounded-2xl bg-rose-50 p-2.5 text-rose-500 dark:bg-rose-950/40 dark:text-rose-300">
            <Mic className="size-5" aria-hidden="true" />
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-between gap-4 p-6 text-center">
          <div className="w-full">
            <label htmlFor="voice-lang-select" className="sr-only">
              {lang === 'hi' ? 'आवाज़ की भाषा' : 'Voice language'}
            </label>
            <select
              id="voice-lang-select"
              value={voiceLang}
              onChange={(e) => setVoiceLang(e.target.value)}
              className="h-9 w-full rounded-lg border border-emerald-900/15 bg-[#FAF8F3] px-3 text-xs font-medium text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            >
              {SUPPORTED_VOICE_LANGUAGES.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="my-2 flex flex-col items-center">
            <button
              type="button"
              onClick={listening ? stopVoiceCapture : startVoiceCapture}
              disabled={processingVoice}
              data-testid="voice-mic-btn"
              aria-label={t.voiceTapHint}
              className={`grid size-24 place-items-center rounded-full text-white shadow-lg transition-transform active:scale-95 ${
                listening
                  ? 'bg-rose-600 ring-8 ring-rose-500/20'
                  : 'bg-emerald-700 hover:bg-emerald-800'
              } disabled:opacity-60`}
            >
              {processingVoice ? (
                <Loader2 className="size-9 animate-spin" />
              ) : (
                <Mic className="size-9" aria-hidden="true" />
              )}
            </button>
            <p className="mt-3 text-xs font-semibold text-emerald-950 dark:text-emerald-50">
              {listening ? t.voiceRecording : t.voiceTapHint}
            </p>
          </div>

          <div className="w-full rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-3 text-left text-xs text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200">
            {transcript ? (
              <p className="font-medium text-emerald-950 dark:text-emerald-50">{transcript}</p>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">{t.voiceTranscriptPlaceholder}</p>
            )}
          </div>

          {voiceError && (
            <p className="w-full rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
              {voiceError}
            </p>
          )}

          {voiceAnswer && (
            <div className="w-full rounded-xl border border-emerald-700/20 bg-emerald-50/70 p-3 text-left text-xs leading-relaxed text-emerald-950 dark:border-emerald-500/20 dark:bg-emerald-950/40 dark:text-emerald-50">
              <div className="mb-1 flex items-center justify-between font-bold text-emerald-800 dark:text-emerald-300">
                <span>{lang === 'hi' ? 'कृषि मित्र जवाब' : 'Krishi Mitra Reply'}</span>
                <button
                  type="button"
                  onClick={() => playTtsResponse(voiceAnswer, voiceLang)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-emerald-700/10"
                >
                  <Volume2 className="size-3.5" />
                  <span>{lang === 'hi' ? 'सुनें' : 'Play'}</span>
                </button>
              </div>
              <p className="whitespace-pre-line">{voiceAnswer}</p>
            </div>
          )}

          <div className="grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={stopVoiceCapture}
              disabled={!listening}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white text-xs font-semibold text-emerald-900 disabled:opacity-45 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-100"
            >
              <Square className="size-3.5" aria-hidden="true" />
              <span>{t.voiceStop}</span>
            </button>
            <button
              type="button"
              onClick={startVoiceCapture}
              disabled={listening || processingVoice}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-900/15 bg-white text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-45 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-100"
            >
              <Play className="size-3.5" aria-hidden="true" />
              <span>{t.voiceRetry}</span>
            </button>
          </div>

          <label className="flex w-full cursor-pointer items-center gap-2 text-xs font-medium text-emerald-950 dark:text-emerald-100">
            <input
              type="checkbox"
              checked={speakAnswer}
              onChange={(e) => setSpeakAnswer(e.target.checked)}
              className="size-4 rounded border-emerald-700 text-emerald-700 focus:ring-emerald-600"
            />
            <span>{t.voiceListenAnswer}</span>
          </label>
        </div>
      </div>

      {/* Right 2/3: Farmer Crop Advisor */}
      <div
        id="crop-advisor"
        className="scroll-mt-24 rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md lg:col-span-8 dark:border-white/10 dark:bg-[#142018]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
          <div>
            <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">{t.advisorKicker}</p>
            <h2 className="mt-1 text-xl font-bold text-emerald-950 dark:text-emerald-50">{t.advisorTitle}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{t.advisorDesc}</p>
          </div>
          <div className="rounded-2xl bg-amber-50 p-2.5 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
            <Sprout className="size-5" aria-hidden="true" />
          </div>
        </div>

        <div className="space-y-5 p-6">
          <form onSubmit={handleAdvisorSubmit} className="space-y-4">
            <div>
              <label htmlFor="advisor-location" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                {t.fieldLocation}
              </label>
              <input
                id="advisor-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={t.fieldLocationPh}
                data-testid="advisor-location-input"
                className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="advisor-soil" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldSoil}
                </label>
                <select
                  id="advisor-soil"
                  value={soilType}
                  onChange={(e) => setSoilType(e.target.value)}
                  className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="alluvial">{lang === 'hi' ? 'जलोढ़ मिट्टी (Alluvial)' : 'Alluvial Soil'}</option>
                  <option value="black">{lang === 'hi' ? 'काली मिट्टी (Black Cotton)' : 'Black Cotton Soil'}</option>
                  <option value="red">{lang === 'hi' ? 'लाल मिट्टी (Red)' : 'Red Loam Soil'}</option>
                  <option value="sandy">{lang === 'hi' ? 'बलुई मिट्टी (Sandy)' : 'Sandy Soil'}</option>
                  <option value="clay">{lang === 'hi' ? 'चिकनी मिट्टी (Clay)' : 'Clay Soil'}</option>
                </select>
              </div>

              <div>
                <label htmlFor="advisor-ph" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldPh} <span className="font-normal text-slate-500">{t.optional}</span>
                </label>
                <input
                  id="advisor-ph"
                  type="number"
                  step="0.1"
                  min="3"
                  max="10"
                  value={soilPh}
                  onChange={(e) => setSoilPh(e.target.value)}
                  placeholder="6.5"
                  className="font-mono-num h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>

              <div>
                <label htmlFor="advisor-water" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldWater}
                </label>
                <select
                  id="advisor-water"
                  value={waterAvailability}
                  onChange={(e) => setWaterAvailability(e.target.value)}
                  className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="limited">{lang === 'hi' ? 'सीमित सिंचाई (Limited)' : 'Limited Irrigation'}</option>
                  <option value="abundant">{lang === 'hi' ? 'पर्याप्त सिंचाई (Canal / Borewell)' : 'Abundant (Canal / Borewell)'}</option>
                  <option value="rainfed">{lang === 'hi' ? 'वर्षा आधारित (Rainfed)' : 'Rainfed Only'}</option>
                  <option value="drip">{lang === 'hi' ? 'ड्रिप / फव्वारा (Drip / Sprinkler)' : 'Drip / Sprinkler'}</option>
                </select>
              </div>

              <div>
                <label htmlFor="advisor-season" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldSeason}
                </label>
                <select
                  id="advisor-season"
                  value={season}
                  onChange={(e) => setSeason(e.target.value)}
                  className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="kharif">{lang === 'hi' ? 'खरीफ (Kharif)' : 'Kharif (Monsoon)'}</option>
                  <option value="rabi">{lang === 'hi' ? 'रबी (Rabi)' : 'Rabi (Winter)'}</option>
                  <option value="zaid">{lang === 'hi' ? 'जायद (Zaid)' : 'Zaid (Summer)'}</option>
                </select>
              </div>

              <div>
                <label htmlFor="advisor-acres" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldAcres}
                </label>
                <input
                  id="advisor-acres"
                  type="number"
                  step="0.25"
                  min="0.25"
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                  className="font-mono-num h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>

              <div>
                <label htmlFor="advisor-crop" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldCropOpt}
                </label>
                <input
                  id="advisor-crop"
                  type="text"
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  placeholder={lang === 'hi' ? 'जैसे गेहूं, प्याज, धान' : 'e.g. Wheat, Onion, Paddy'}
                  className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>

              <div>
                <label htmlFor="advisor-stage" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {t.fieldStageOpt}
                </label>
                <select
                  id="advisor-stage"
                  value={growthStage}
                  onChange={(e) => setGrowthStage(e.target.value)}
                  className="h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                >
                  <option value="pre_sowing">{lang === 'hi' ? 'बुवाई से पहले / योजना' : 'Pre-sowing / Planning'}</option>
                  <option value="seedling">{lang === 'hi' ? 'अंकुरण / नर्सरी' : 'Seedling / Germination'}</option>
                  <option value="vegetative">{lang === 'hi' ? 'वानस्पतिक बढ़वार' : 'Vegetative Growth'}</option>
                  <option value="flowering">{lang === 'hi' ? 'फूल और दाना भरना' : 'Flowering & Grain Filling'}</option>
                  <option value="maturity">{lang === 'hi' ? 'पकने / कटाई अवस्था' : 'Maturity / Harvest'}</option>
                </select>
              </div>

              <div>
                <label htmlFor="advisor-moisture" className="mb-1.5 block text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                  {lang === 'hi' ? 'मिट्टी की नमी % (वैकल्पिक)' : 'Soil Moisture % (Optional)'}
                </label>
                <input
                  id="advisor-moisture"
                  type="number"
                  min="0"
                  max="100"
                  value={soilMoisturePct}
                  onChange={(e) => setSoilMoisturePct(e.target.value)}
                  placeholder="55"
                  className="font-mono-num h-11 w-full rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 outline-none focus:border-emerald-600 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
                />
              </div>
            </div>

            {advisorError && (
              <p className="rounded-xl bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:bg-red-950/30 dark:text-red-300">
                {advisorError}
              </p>
            )}

            <button
              type="submit"
              disabled={advisorLoading}
              data-testid="advisor-submit-btn"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
            >
              {advisorLoading ? <Loader2 className="size-4 animate-spin" /> : null}
              <span>{t.advisorSubmit}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </form>

          {advice && (
            <div data-testid="advisor-results" className="space-y-4 border-t border-emerald-900/10 pt-5 dark:border-white/10">
              <div className="rounded-xl bg-emerald-50/80 p-4 text-sm font-medium text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50">
                {advice.summary}
              </div>

              {advice.recommended_crops?.length > 0 && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {advice.recommended_crops.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-emerald-900/10 bg-[#FAF8F3] p-3.5 text-xs dark:border-white/10 dark:bg-white/5"
                    >
                      <div className="text-sm font-bold text-emerald-900 dark:text-emerald-200">{c.crop_name}</div>
                      <div className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {c.expected_duration}
                      </div>
                      <p className="mt-2 text-slate-700 dark:text-slate-200">
                        <strong>{lang === 'hi' ? 'कारण:' : 'Why:'}</strong> {c.suitability_reason}
                      </p>
                      <p className="mt-1.5 text-amber-800 dark:text-amber-300">
                        <strong>{lang === 'hi' ? 'सावधानी:' : 'Precaution:'}</strong> {c.precaution}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: lang === 'hi' ? 'सिंचाई योजना' : 'Irrigation Plan', val: advice.irrigation_plan },
                  { label: lang === 'hi' ? 'उर्वरक एवं खाद' : 'Fertilizer Application', val: advice.fertilizer_plan },
                  { label: lang === 'hi' ? 'कीट प्रबंधन' : 'Pest Management', val: advice.pest_management },
                  { label: lang === 'hi' ? 'फसल सुरक्षा' : 'Crop Protection', val: advice.crop_protection },
                  { label: lang === 'hi' ? 'कटाई योजना' : 'Harvest Planning', val: advice.harvest_planning },
                ].map((item, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-emerald-900/10 bg-white p-3.5 text-xs dark:border-white/10 dark:bg-[#0D1610]"
                  >
                    <div className="font-bold text-emerald-800 dark:text-emerald-300">{item.label}</div>
                    <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-200">{item.val}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
