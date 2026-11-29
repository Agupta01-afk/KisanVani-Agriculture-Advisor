import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { safeJsonParse } from '../agriLogic.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractCleanGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'AI service error.');
  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand') || raw.includes('GEMINI_TIMEOUT')) {
    return 'AI service is temporarily busy. Please try again in a few seconds.';
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return 'AI request quota reached. Please wait a moment and try again.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return 'Gemini API key is invalid or missing permissions in Settings > Secrets.';
  }
  return raw.startsWith('{') ? 'AI service encountered a temporary error. Please retry.' : raw;
}

async function runWithGeminiRetry<T>(
  fn: (model: string) => Promise<T>,
  primaryModel = 'gemini-4-hydrogen',
  fallbackModel = 'gemini-3.1-flash-lite'
): Promise<T> {
  const attempts: Array<{ model: string; timeoutMs: number }> = [
    { model: primaryModel, timeoutMs: 18000 },
    { model: fallbackModel, timeoutMs: 25000 },
    { model: fallbackModel, timeoutMs: 25000 },
  ];
  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, timeoutMs } = attempts[i];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        fn(model),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('GEMINI_TIMEOUT')), timeoutMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      return result;
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('500') ||
        msg.includes('429') ||
        msg.includes('GEMINI_TIMEOUT') ||
        msg.includes('ECONNRESET');
      if (!isTransient || i === attempts.length - 1) {
        throw new Error(extractCleanGeminiError(err));
      }
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw new Error(extractCleanGeminiError(lastError));
}

export async function chatWithKrishiMitra(params: {
  message: string;
  language: string;
  farmerContext?: {
    name?: string;
    location?: string;
    soilType?: string;
    crops?: string[];
  };
  weatherContext?: string;
  history?: Array<{ role: 'user' | 'assistant'; message: string }>;
}): Promise<string> {
  const ai = getAiClient();
  const langLabel =
    params.language === 'en'
      ? 'English'
      : params.language === 'hi'
        ? 'simple, natural Hindi (Devanagari script)'
        : `${params.language} (or simple Hindi/English if regional script unavailable)`;

  const systemInstruction = `You are Krishi Mitra (कृषि मित्र), a practical, trustworthy agricultural advisor helping Indian farmers.
Respond in ${langLabel}.
Cover crop selection, irrigation scheduling, balanced fertilizer usage, crop disease identification, pest management, and simple practical farming methods.
Guidelines:
- Keep answers concise, clear, and easy for a farmer to act on (use short bullet points).
- Never prescribe banned or hazardous pesticide mixtures without advising local KVK / Agriculture Officer verification.
- If location or crop details are provided, tailor advice to them.
- Farmer profile context: ${JSON.stringify(params.farmerContext || {})}
- Current weather context: ${params.weatherContext || 'Not queried yet'}
- Add a brief safety reminder when recommending chemical sprays.`;

  const contents = [
    ...(params.history || []).slice(-8).map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.message }],
    })),
    {
      role: 'user',
      parts: [{ text: params.message }],
    },
  ];

  const response = await runWithGeminiRetry((model) =>
    ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        ...(model.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
      },
    })
  );

  const reply = response.text?.trim();
  if (!reply) {
    throw new Error('AI assistant did not return a response.');
  }
  return reply;
}

export interface DiseaseVisionAnalysis {
  is_plant_or_crop_clear: boolean;
  is_uncertain: boolean;
  uncertainty_reason: string;
  crop_name: string;
  disease_name: string;
  confidence_level: 'high' | 'medium' | 'low' | 'uncertain';
  severity: 'none' | 'mild' | 'moderate' | 'severe' | 'unknown';
  symptoms: string[];
  treatment: string;
  prevention: string;
  when_to_consult_expert: string;
}

export async function analyzeCropDiseaseImage(params: {
  base64Image: string;
  mimeType: string;
  cropHint?: string;
  notes?: string;
  language: 'hi' | 'en';
}): Promise<DiseaseVisionAnalysis> {
  const ai = getAiClient();
  const cleanBase64 = params.base64Image.includes(',') ? params.base64Image.split(',')[1] : params.base64Image;

  const langRule =
    params.language === 'hi'
      ? 'Write all descriptive fields (uncertainty_reason, crop_name, disease_name, symptoms, treatment, prevention, when_to_consult_expert) in clear Hindi (Devanagari).'
      : 'Write all descriptive fields in clear, practical English.';

  const prompt = `Inspect this crop photograph carefully as an agricultural plant pathologist.
${langRule}
Farmer crop hint: ${params.cropHint || 'Not specified'}
Additional notes: ${params.notes || 'None'}

CRITICAL HONESTY RULES:
1. If the photo is NOT a plant/crop, is blurry, too dark, too far away, or symptoms are ambiguous, set is_uncertain = true, confidence_level = "uncertain", disease_name = "${
    params.language === 'hi' ? 'स्पष्ट पहचान संभव नहीं' : 'Unable to confidently identify'
  }", and explain clearly in uncertainty_reason what photo angle or close-up is needed. NEVER invent or guess a disease when uncertain.
2. Only mark high/medium confidence if visible leaf/stem/fruit symptoms are genuinely clear.
3. For treatment, prioritize safe IPM/cultural steps and tell the farmer to verify chemical dosage with their local KVK/agriculture officer.`;

  const response = await runWithGeminiRetry((model) =>
    ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType,
              data: cleanBase64,
            },
          },
          { text: prompt },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        ...(model.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            is_plant_or_crop_clear: { type: Type.BOOLEAN },
            is_uncertain: { type: Type.BOOLEAN },
            uncertainty_reason: { type: Type.STRING },
            crop_name: { type: Type.STRING },
            disease_name: { type: Type.STRING },
            confidence_level: { type: Type.STRING },
            severity: { type: Type.STRING },
            symptoms: { type: Type.ARRAY, items: { type: Type.STRING } },
            treatment: { type: Type.STRING },
            prevention: { type: Type.STRING },
            when_to_consult_expert: { type: Type.STRING },
          },
          required: [
            'is_plant_or_crop_clear',
            'is_uncertain',
            'uncertainty_reason',
            'crop_name',
            'disease_name',
            'confidence_level',
            'severity',
            'symptoms',
            'treatment',
            'prevention',
            'when_to_consult_expert',
          ],
        },
      },
    })
  );

  const parsed = safeJsonParse<DiseaseVisionAnalysis>(response.text, {
    is_plant_or_crop_clear: false,
    is_uncertain: true,
    uncertainty_reason:
      params.language === 'hi'
        ? 'छवि का विश्लेषण स्पष्ट नहीं हो सका। कृपया दिन के उजाले में पत्ती के पास से साफ फोटो लें।'
        : 'Could not clearly analyze the image. Please take a sharper close-up photo in daylight.',
    crop_name: params.cropHint || 'Unknown',
    disease_name: params.language === 'hi' ? 'अनिश्चित परिणाम' : 'Uncertain result',
    confidence_level: 'uncertain',
    severity: 'unknown',
    symptoms: [],
    treatment: '',
    prevention: '',
    when_to_consult_expert:
      params.language === 'hi'
        ? 'नजदीकी कृषि विज्ञान केंद्र (KVK) से संपर्क करें।'
        : 'Consult your nearest Krishi Vigyan Kendra (KVK).',
  });

  // Normalize enum values safely
  const validConf = ['high', 'medium', 'low', 'uncertain'];
  if (!validConf.includes(parsed.confidence_level)) parsed.confidence_level = 'uncertain';
  const validSev = ['none', 'mild', 'moderate', 'severe', 'unknown'];
  if (!validSev.includes(parsed.severity)) parsed.severity = 'unknown';

  return parsed;
}

export interface FarmingAdviceOutput {
  recommended_crops: Array<{
    crop_name: string;
    suitability_reason: string;
    precaution: string;
    expected_duration: string;
  }>;
  irrigation_plan: string;
  fertilizer_plan: string;
  pest_management: string;
  crop_protection: string;
  harvest_planning: string;
  summary: string;
}

export async function generateFarmingRecommendations(params: {
  location: string;
  soilType: string;
  soilPh: number | null;
  waterAvailability: string;
  season: string;
  acres: number;
  cropName?: string;
  growthStage?: string;
  soilMoisturePct?: number | null;
  weatherSummary?: string;
  diseaseNotes?: string;
  language: 'hi' | 'en';
}): Promise<FarmingAdviceOutput> {
  const ai = getAiClient();
  const langRule =
    params.language === 'hi'
      ? 'Write ALL output fields in simple, practical Hindi (Devanagari).'
      : 'Write ALL output fields in simple, practical English.';

  const prompt = `Generate a practical, region-aware agricultural recommendation plan for an Indian farmer.
${langRule}
Farm Inputs:
- Location: ${params.location}
- Soil type: ${params.soilType}
- Soil pH: ${params.soilPh ?? 'Not tested'}
- Water availability: ${params.waterAvailability}
- Season: ${params.season}
- Land size: ${params.acres} acres
- Target/Current crop: ${params.cropName || 'Suggest best 3 crops for these conditions'}
- Growth stage: ${params.growthStage || 'Pre-sowing / Planning'}
- Soil moisture: ${params.soilMoisturePct !== null && params.soilMoisturePct !== undefined ? `${params.soilMoisturePct}%` : 'Not measured'}
- Live weather context: ${params.weatherSummary || 'Not provided'}
- Disease/pest notes: ${params.diseaseNotes || 'None reported'}

Provide:
1. Top 3 recommended_crops with clear suitability_reason, precaution, and expected_duration.
2. Specific, actionable guidance for: irrigation_plan, fertilizer_plan, pest_management, crop_protection, harvest_planning, and a 2-sentence summary.`;

  const response = await runWithGeminiRetry((model) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        ...(model.startsWith('gemini-4') ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommended_crops: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                crop_name: { type: Type.STRING },
                suitability_reason: { type: Type.STRING },
                precaution: { type: Type.STRING },
                expected_duration: { type: Type.STRING },
              },
              required: ['crop_name', 'suitability_reason', 'precaution', 'expected_duration'],
            },
          },
          irrigation_plan: { type: Type.STRING },
          fertilizer_plan: { type: Type.STRING },
          pest_management: { type: Type.STRING },
          crop_protection: { type: Type.STRING },
          harvest_planning: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: [
          'recommended_crops',
          'irrigation_plan',
          'fertilizer_plan',
          'pest_management',
          'crop_protection',
          'harvest_planning',
          'summary',
        ],
      },
    },
  }));

  const parsed = safeJsonParse<FarmingAdviceOutput>(response.text, {
    recommended_crops: [],
    irrigation_plan: '',
    fertilizer_plan: '',
    pest_management: '',
    crop_protection: '',
    harvest_planning: '',
    summary: response.text || 'Unable to parse recommendation.',
  });
  return parsed;
}

export async function transcribeFarmerAudio(params: {
  base64Audio: string;
  mimeType: string;
  language: string;
}): Promise<string> {
  const ai = getAiClient();
  const clean = params.base64Audio.includes(',') ? params.base64Audio.split(',')[1] : params.base64Audio;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.mimeType || 'audio/webm',
              data: clean,
            },
          },
          {
            text: `Transcribe this farmer's spoken question accurately. Preferred language hint: ${
              params.language === 'hi' ? 'Hindi (Devanagari)' : params.language
            }. Return only the spoken text.`,
          },
        ],
      },
    });

    return (response.text || '').trim();
  } catch (err) {
    throw new Error(extractCleanGeminiError(err));
  }
}

export async function speakFarmerText(params: { text: string; language: string }): Promise<string> {
  const ai = getAiClient();
  const cleanText = params.text.trim().slice(0, 1200);
  if (!cleanText) throw new Error('Text is required for speech generation.');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanText,
              speechMetadata: {
                style:
                  params.language === 'hi'
                    ? 'Warm, clear, respectful Indian agricultural advisor speaking Hindi'
                    : 'Warm, clear, helpful agricultural advisor speaking English',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('TTS model did not return audio data.');
    }
    return base64Audio;
  } catch (err) {
    throw new Error(extractCleanGeminiError(err));
  }
}
