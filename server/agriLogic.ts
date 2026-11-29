export interface WeatherConditionInfo {
  code: number;
  labelEn: string;
  labelHi: string;
  icon: 'sun' | 'cloud-sun' | 'cloud' | 'rain' | 'storm' | 'fog';
}

export interface CropKnowledgeItem {
  id: string;
  nameEn: string;
  nameHi: string;
  season: 'kharif' | 'rabi' | 'zaid';
  soilEn: string;
  soilHi: string;
  waterEn: string;
  waterHi: string;
  seedRateEn: string;
  seedRateHi: string;
  summaryEn: string;
  summaryHi: string;
}

export interface DiseaseKnowledgeItem {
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

export function isValidEmail(email: string): boolean {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed) && trimmed.length <= 254;
}

export function validatePasswordStrength(password: string): { valid: boolean; reason?: string } {
  if (typeof password !== 'string' || password.length < 6) {
    return { valid: false, reason: 'Password must be at least 6 characters long.' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password is too long.' };
  }
  return { valid: true };
}

export function validateSoilPh(ph: unknown): number | null {
  if (ph === undefined || ph === null || ph === '') return null;
  const num = Number(ph);
  if (!Number.isFinite(num) || num < 3.0 || num > 10.0) {
    throw new Error('Soil pH must be between 3.0 and 10.0.');
  }
  return Math.round(num * 10) / 10;
}

export function validatePositiveAcres(acres: unknown): number {
  const num = Number(acres);
  if (!Number.isFinite(num) || num <= 0 || num > 100000) {
    throw new Error('Farm size in acres must be a positive number.');
  }
  return Math.round(num * 100) / 100;
}

export function sanitizeText(value: unknown, maxLen = 2000): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/api/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function mapWmoWeatherCode(code: number): WeatherConditionInfo {
  if (code === 0) {
    return { code, labelEn: 'Clear sky', labelHi: 'साफ आसमान', icon: 'sun' };
  }
  if (code === 1 || code === 2) {
    return { code, labelEn: 'Partly cloudy', labelHi: 'हल्के बादल', icon: 'cloud-sun' };
  }
  if (code === 3) {
    return { code, labelEn: 'Overcast', labelHi: 'घने बादल', icon: 'cloud' };
  }
  if (code === 45 || code === 48) {
    return { code, labelEn: 'Fog / Mist', labelHi: 'कोहरा / धुंध', icon: 'fog' };
  }
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return { code, labelEn: 'Rain / Showers', labelHi: 'बारिश / बौछारें', icon: 'rain' };
  }
  if ([95, 96, 99].includes(code)) {
    return { code, labelEn: 'Thunderstorm', labelHi: 'आंधी-तूफान', icon: 'storm' };
  }
  return { code, labelEn: 'Variable clouds', labelHi: 'बदलता मौसम', icon: 'cloud-sun' };
}

export function buildWeatherFarmingAdvisory(
  params: {
    tempC: number;
    humidityPct: number;
    windSpeedKmh: number;
    rainProbPct: number;
  },
  lang: 'hi' | 'en' = 'hi'
): string[] {
  const tips: string[] = [];

  if (params.rainProbPct >= 60) {
    tips.push(
      lang === 'hi'
        ? 'अगले 24 घंटों में बारिश की उच्च संभावना है — सिंचाई रोकें और कीटनाशक या यूरिया का छिड़काव न करें।'
        : 'High chance of rain — skip scheduled irrigation and delay foliar sprays or urea top-dressing.'
    );
  } else if (params.rainProbPct <= 20 && params.tempC >= 34) {
    tips.push(
      lang === 'hi'
        ? 'तापमान अधिक है और बारिश की संभावना कम है — सुबह जल्दी या शाम के समय हल्की सिंचाई करें।'
        : 'High daytime heat with low rain probability — apply light irrigation early morning or late evening.'
    );
  }

  if (params.windSpeedKmh >= 18) {
    tips.push(
      lang === 'hi'
        ? 'तेज हवा चल रही है — स्प्रेयर से छिड़काव टालें ताकि दवा उड़कर बर्बाद न हो।'
        : 'Wind speed is elevated — postpone pesticide or nutrient spraying to prevent drift.'
    );
  } else if (params.rainProbPct < 30) {
    tips.push(
      lang === 'hi'
        ? 'हवा शांत और मौसम सूखा है — सुबह-शाम छिड़काव और निराई-गुड़ाई के लिए उपयुक्त समय है।'
        : 'Calm wind and dry window — suitable conditions for weeding and targeted spraying.'
    );
  }

  if (params.humidityPct >= 80) {
    tips.push(
      lang === 'hi'
        ? 'अधिक नमी से फफूंद रोग (ब्लाइट/रतुआ) का खतरा बढ़ सकता है — पत्तियों की निचली सतह की जांच करें।'
        : 'High humidity increases fungal disease risk (blight/rust) — inspect lower leaves regularly.'
    );
  }

  if (tips.length === 0) {
    tips.push(
      lang === 'hi'
        ? 'खेती के सामान्य कार्यों (निराई, मिट्टी जांच और नियमित निगरानी) के लिए मौसम अनुकूल है।'
        : 'Conditions are balanced for routine field inspection, weeding, and soil moisture checks.'
    );
  }

  return tips;
}

export const CROP_KNOWLEDGE_BASE: CropKnowledgeItem[] = [
  {
    id: 'wheat',
    nameEn: 'Wheat (Gehun)',
    nameHi: 'गेहूं (रबी)',
    season: 'rabi',
    soilEn: 'Well-drained loamy / alluvial soil (pH 6.0–7.5)',
    soilHi: 'दोमट / जलोढ़ मिट्टी, अच्छी जल निकासी (pH 6.0–7.5)',
    waterEn: '4–6 irrigations; CRI stage (21 days) is critical',
    waterHi: '4–6 सिंचाइयां; बुवाई के 21 दिन बाद (CRI अवस्था) सबसे जरूरी',
    seedRateEn: '40–45 kg/acre (certified treated seed)',
    seedRateHi: '40–45 किग्रा/एकड़ (उपचारित प्रमाणित बीज)',
    summaryEn: 'Sow Nov–Dec; apply balanced NPK basal dose and split nitrogen after first irrigation.',
    summaryHi: 'नवंबर-दिसंबर में बुवाई; बेसल में NPK और पहली सिंचाई के बाद यूरिया की टॉप ड्रेसिंग करें।',
  },
  {
    id: 'paddy',
    nameEn: 'Paddy / Rice (Dhaan)',
    nameHi: 'धान (खरीफ)',
    season: 'kharif',
    soilEn: 'Clay loam / alluvial soil with good water retention',
    soilHi: 'चिकनी दोमट / जलोढ़ मिट्टी जो पानी रोक सके',
    waterEn: 'Maintain 2–5 cm standing water during vegetative phase; drain before harvest',
    waterHi: 'वानस्पतिक अवस्था में 2–5 सेमी पानी रखें; कटाई से 10–12 दिन पहले पानी निकाल दें',
    seedRateEn: '8–10 kg/acre for transplanting; 25–30 kg/acre DSR',
    seedRateHi: 'रोपाई के लिए 8–10 किग्रा/एकड़; सीधी बुवाई (DSR) में 25–30 किग्रा/एकड़',
    summaryEn: 'Use zinc sulfate if khaira symptoms appear and avoid excess nitrogen in cloudy weather.',
    summaryHi: 'खैरा रोग के लक्षण दिखने पर जिंक सल्फेट का प्रयोग करें और बदली में अधिक यूरिया से बचें।',
  },
  {
    id: 'onion',
    nameEn: 'Onion (Pyaaz)',
    nameHi: 'प्याज (खरीफ / रबी)',
    season: 'rabi',
    soilEn: 'Fertile sandy loam to loamy soil (pH 6.0–7.0)',
    soilHi: 'उपजाऊ बलुई दोमट मिट्टी, अच्छी जल निकासी (pH 6.0–7.0)',
    waterEn: 'Light, frequent irrigation (drip preferred); stop 15 days before harvest',
    waterHi: 'हल्की व नियमित सिंचाई (ड्रिप सर्वोत्तम); कटाई से 15 दिन पहले सिंचाई बंद करें',
    seedRateEn: '3.5–4 kg/acre nursery seed',
    seedRateHi: 'नर्सरी के लिए 3.5–4 किग्रा/एकड़ बीज',
    summaryEn: 'Ensure raised beds in Kharif to prevent waterlogging and purple blotch.',
    summaryHi: 'खरीफ में जलभराव और बैंगनी धब्बा रोग से बचने के लिए उठी हुई क्यारियों में रोपाई करें।',
  },
  {
    id: 'soybean',
    nameEn: 'Soybean',
    nameHi: 'सोयाबीन (खरीफ)',
    season: 'kharif',
    soilEn: 'Well-drained black cotton or loamy soil (pH 6.0–7.5)',
    soilHi: 'अच्छी जल निकासी वाली काली या दोमट मिट्टी (pH 6.0–7.5)',
    waterEn: 'Mostly rainfed; critical moisture at flowering & pod filling',
    waterHi: 'मुख्यतः वर्षा आधारित; फूल और फली भरते समय नमी जरूरी',
    seedRateEn: '28–32 kg/acre treated with Rhizobium & Trichoderma',
    seedRateHi: '28–32 किग्रा/एकड़ (राइजोबियम व ट्राइकोडर्मा से उपचारित)',
    summaryEn: 'Avoid water stagnation; watch for yellow mosaic virus and girdle beetle.',
    summaryHi: 'खेत में पानी न रुकने दें; पीला मोजेक वायरस और गर्डल बीटल की नियमित निगरानी करें।',
  },
  {
    id: 'cotton',
    nameEn: 'Cotton (Kapas)',
    nameHi: 'कपास (खरीफ)',
    season: 'kharif',
    soilEn: 'Deep black cotton soil or alluvial loam',
    soilHi: 'गहरी काली मिट्टी या जलोढ़ दोमट मिट्टी',
    waterEn: 'Moderate; avoid water stress during square & boll formation',
    waterHi: 'मध्यम सिंचाई; टिंडे और फूल बनते समय नमी की कमी न होने दें',
    seedRateEn: '0.9–1.2 kg/acre Bt hybrid seed',
    seedRateHi: '0.9–1.2 किग्रा/एकड़ प्रमाणित बीज',
    summaryEn: 'Install pheromone traps for pink bollworm monitoring from 45 days after sowing.',
    summaryHi: 'गुलाबी सुंडी की निगरानी के लिए बुवाई के 45 दिन बाद फेरोमोन ट्रैप लगाएं।',
  },
  {
    id: 'mustard',
    nameEn: 'Mustard (Sarson)',
    nameHi: 'सरसों (रबी)',
    season: 'rabi',
    soilEn: 'Sandy loam to clay loam (pH 6.0–7.5)',
    soilHi: 'बलुई दोमट से मध्यम दोमट मिट्टी (pH 6.0–7.5)',
    waterEn: '2–3 irrigations: pre-flowering (30–35 days) and pod filling (65–70 days)',
    waterHi: '2–3 सिंचाइयां: फूल आने से पहले (30–35 दिन) और फली भरते समय (65–70 दिन)',
    seedRateEn: '1.5–2 kg/acre',
    seedRateHi: '1.5–2 किग्रा/एकड़',
    summaryEn: 'Sulfur application improves oil content; monitor for aphids during cloudy spells.',
    summaryHi: 'तेल की मात्रा बढ़ाने के लिए सल्फर का उपयोग करें; बादल छाने पर माहू (चेपा) की जांच करें।',
  },
];

export const DISEASE_KNOWLEDGE_BASE: DiseaseKnowledgeItem[] = [
  {
    id: 'yellow-rust',
    nameEn: 'Wheat Yellow Rust',
    nameHi: 'गेहूं का पीला रतुआ',
    cropEn: 'Wheat',
    cropHi: 'गेहूं',
    symptomsEn: 'Bright yellow-orange powdery pustules arranged in stripes along leaf veins.',
    symptomsHi: 'पत्तियों की नसों के समानांतर चमकीले पीले-नारंगी पाउडर जैसी धारियां बनना।',
    firstStepsEn: 'Inspect early patches, avoid overhead irrigation, and confirm recommended fungicide dose with local KVK/agriculture officer.',
    firstStepsHi: 'प्रभावित हिस्से की तुरंत जांच करें, अधिक सिंचाई से बचें, और नजदीकी कृषि विज्ञान केंद्र (KVK) की सलाह पर उचित फफूंदनाशी का छिड़काव करें।',
  },
  {
    id: 'late-blight',
    nameEn: 'Late Blight (Tomato / Potato)',
    nameHi: 'पछेती झुलसा (टमाटर / आलू)',
    cropEn: 'Tomato, Potato',
    cropHi: 'टमाटर, आलू',
    symptomsEn: 'Water-soaked dark green to brown patches on leaves with white mold on underside in humid weather.',
    symptomsHi: 'नमी वाले मौसम में पत्तियों पर गहरे भूरे पानी से भीगे धब्बे और निचली सतह पर सफेद फफूंद।',
    firstStepsEn: 'Remove heavily infected leaves, ensure field drainage, and consult local agronomist before chemical spraying.',
    firstStepsHi: 'अधिक संक्रमित पत्तियों को हटाकर नष्ट करें, जल निकासी सुधारें और कृषि विशेषज्ञ से अनुशंसित दवा पूछें।',
  },
  {
    id: 'blast',
    nameEn: 'Rice Blast',
    nameHi: 'धान का झोंका (ब्लास्ट) रोग',
    cropEn: 'Paddy / Rice',
    cropHi: 'धान',
    symptomsEn: 'Spindle-shaped spots with grey centers and brown margins on leaves or neck rot near panicles.',
    symptomsHi: 'पत्तियों पर आंख के आकार के धब्बे (बीच में धूसर, किनारे भूरे) या बाली की गर्दन काला पड़ना।',
    firstStepsEn: 'Avoid excess nitrogen fertilizer and stagnant deep water; consult local agriculture extension officer.',
    firstStepsHi: 'अतिरिक्त यूरिया का उपयोग तुरंत रोकें, पानी का स्तर संतुलित रखें और कृषि अधिकारी से परामर्श लें।',
  },
  {
    id: 'pink-bollworm',
    nameEn: 'Pink Bollworm',
    nameHi: 'कपास की गुलाबी सुंडी',
    cropEn: 'Cotton',
    cropHi: 'कपास',
    symptomsEn: 'Rosette flowers, tiny entry holes in green bolls, and stained lint inside opened bolls.',
    symptomsHi: 'फूलों का गुलाब जैसा मुड़ जाना (रोसेट फूल), हरे टिंडों में छोटे छेद और रेशे का खराब होना।',
    firstStepsEn: 'Use pheromone traps (4–5/acre) for threshold tracking and remove rosette flowers early.',
    firstStepsHi: 'प्रति एकड़ 4–5 फेरोमोन ट्रैप लगाकर कीट संख्या देखें और शुरुआती मुड़े फूलों को नष्ट करें।',
  },
  {
    id: 'aphids',
    nameEn: 'Mustard Aphid (Chepa / Mahu)',
    nameHi: 'सरसों का माहू (चेपा)',
    cropEn: 'Mustard, Vegetables',
    cropHi: 'सरसों, सब्जियां',
    symptomsEn: 'Dense colonies of green-yellow soft insects on shoots and buds causing curling and sticky honeydew.',
    symptomsHi: 'टहनियों और कलियों पर छोटे हरे-पीले कीड़ों का झुंड, पत्तियों का मुड़ना और चिपचिपा पदार्थ।',
    firstStepsEn: 'Install yellow sticky traps and apply neem-based bio-insecticide at early infestation before pods suffer.',
    firstStepsHi: 'शुरुआती अवस्था में पीले चिपचिपे कार्ड (स्टिकी ट्रैप) लगाएं और नीम आधारित कीटनाशक का उपयोग करें।',
  },
];

export function searchCropKnowledge(query: string): CropKnowledgeItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return CROP_KNOWLEDGE_BASE;
  return CROP_KNOWLEDGE_BASE.filter(
    (item) =>
      item.nameEn.toLowerCase().includes(q) ||
      item.nameHi.toLowerCase().includes(q) ||
      item.season.toLowerCase().includes(q) ||
      item.summaryEn.toLowerCase().includes(q) ||
      item.summaryHi.toLowerCase().includes(q)
  );
}

export function searchDiseaseKnowledge(query: string): DiseaseKnowledgeItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return DISEASE_KNOWLEDGE_BASE;
  return DISEASE_KNOWLEDGE_BASE.filter(
    (item) =>
      item.nameEn.toLowerCase().includes(q) ||
      item.nameHi.toLowerCase().includes(q) ||
      item.cropEn.toLowerCase().includes(q) ||
      item.cropHi.toLowerCase().includes(q) ||
      item.symptomsEn.toLowerCase().includes(q) ||
      item.symptomsHi.toLowerCase().includes(q)
  );
}

export function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}
