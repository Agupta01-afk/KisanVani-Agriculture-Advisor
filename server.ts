import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isSafeImageUrl,
  isValidEmail,
  sanitizeText,
  searchCropKnowledge,
  searchDiseaseKnowledge,
  validatePasswordStrength,
  validatePositiveAcres,
  validateSoilPh,
} from './server/agriLogic.ts';
import {
  addCommunityComment,
  appendChatMessage,
  createCommunityPost,
  createHealthRecord,
  createNotification,
  createUserCrop,
  deleteCommunityPost,
  getDbMode,
  getFarmerByToken,
  listChatHistory,
  listCommunityComments,
  listCommunityPosts,
  listCropScans,
  listFarmingRecommendations,
  listHealthRecords,
  listNotifications,
  listUserCrops,
  loginFarmer,
  markNotificationRead,
  registerFarmer,
  requestPasswordReset,
  resolveSafeUploadFile,
  saveCropScan,
  saveFarmingRecommendation,
  saveUploadedImage,
  toggleCommunityLike,
  updateFarmerProfile,
  type FarmerProfile,
} from './server/db.ts';
import {
  analyzeCropDiseaseImage,
  chatWithKrishiMitra,
  generateFarmingRecommendations,
  speakFarmerText,
  transcribeFarmerAudio,
} from './server/services/gemini.ts';
import { fetchLiveMandiPrices } from './server/services/mandi.ts';
import { fetchLiveWeather } from './server/services/weather.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const COOKIE_NAME = 'kisanvani_session';

interface AuthedRequest extends Request {
  user?: FarmerProfile | null;
  authToken?: string;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function extractToken(req: Request): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || '';
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps,
    path: '/',
  });
}

function verifySameOriginForCookieMutation(req: Request): boolean {
  // If Bearer token is explicitly used, CSRF via cookies does not apply
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  const expectedHost = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === expectedHost;
  } catch {
    return false;
  }
}

async function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (token) {
      const user = await getFarmerByToken(token);
      req.user = user;
      req.authToken = user ? token : '';
    } else {
      req.user = null;
      req.authToken = '';
    }
  } catch {
    req.user = null;
    req.authToken = '';
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!verifySameOriginForCookieMutation(req)) {
    res.status(403).json({ error: 'Cross-origin mutation rejected.' });
    return;
  }
  if (!req.user || !req.authToken) {
    res.status(401).json({ error: 'Please sign in to access your farmer account.' });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use(express.json({ limit: '12mb' }));
  app.use(attachUser);

  // -------------------------------------------------------------------------
  // System & Support Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      dbMode: getDbMode(),
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      mandiApiConfigured: Boolean((process.env.DATA_GOV_IN_API_KEY || '').trim()),
    });
  });

  app.get('/api/support', (_req, res) => {
    res.json({
      helplineName: 'Kisan Call Center (KCC)',
      tollFreeNumber: '1800-180-1551',
      hours: '6:00 AM – 10:00 PM (All 7 Days)',
      whatsappAvailable: false,
      whatsappNote: 'Official WhatsApp channel is not connected. Call 1800-180-1551 or visit your nearest KVK.',
    });
  });

  // -------------------------------------------------------------------------
  // Auth & Profile
  // -------------------------------------------------------------------------
  app.post('/api/auth/register', async (req: AuthedRequest, res) => {
    try {
      const email = sanitizeText(req.body?.email, 254);
      const password = String(req.body?.password || '');
      const fullName = sanitizeText(req.body?.fullName, 120);
      const location = sanitizeText(req.body?.location, 150);
      const preferredLanguage = sanitizeText(req.body?.preferredLanguage || 'hi', 10);

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        res.status(400).json({ error: pwCheck.reason });
        return;
      }
      if (!fullName) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }

      const session = await registerFarmer({ email, password, fullName, location, preferredLanguage });
      setSessionCookie(req, res, session.accessToken);
      res.status(201).json({ user: session.user, accessToken: session.accessToken });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
    }
  });

  app.post('/api/auth/login', async (req: AuthedRequest, res) => {
    try {
      const email = sanitizeText(req.body?.email, 254);
      const password = String(req.body?.password || '');
      if (!isValidEmail(email) || !password) {
        res.status(400).json({ error: 'Valid email and password are required.' });
        return;
      }
      const session = await loginFarmer(email, password);
      setSessionCookie(req, res, session.accessToken);
      res.json({ user: session.user, accessToken: session.accessToken });
    } catch (err) {
      res.status(401).json({ error: err instanceof Error ? err.message : 'Invalid login credentials.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const email = sanitizeText(req.body?.email, 254);
      const newPassword = req.body?.newPassword ? String(req.body.newPassword) : undefined;
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (newPassword) {
        const pwCheck = validatePasswordStrength(newPassword);
        if (!pwCheck.valid) {
          res.status(400).json({ error: pwCheck.reason });
          return;
        }
      }
      const result = await requestPasswordReset(email, newPassword);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Password reset failed.' });
    }
  });

  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    res.json({ user: req.user || null, dbMode: getDbMode() });
  });

  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const updates: Record<string, unknown> = {};
      if (req.body?.full_name !== undefined) updates.full_name = sanitizeText(req.body.full_name, 120);
      if (req.body?.phone !== undefined) updates.phone = sanitizeText(req.body.phone, 20);
      if (req.body?.location !== undefined) updates.location = sanitizeText(req.body.location, 150);
      if (req.body?.state !== undefined) updates.state = sanitizeText(req.body.state, 80);
      if (req.body?.district !== undefined) updates.district = sanitizeText(req.body.district, 80);
      if (req.body?.preferred_language !== undefined)
        updates.preferred_language = sanitizeText(req.body.preferred_language, 10);
      if (req.body?.soil_type !== undefined) updates.soil_type = sanitizeText(req.body.soil_type, 40);
      if (req.body?.irrigation_type !== undefined)
        updates.irrigation_type = sanitizeText(req.body.irrigation_type, 40);
      if (req.body?.farm_size_acres !== undefined)
        updates.farm_size_acres = validatePositiveAcres(req.body.farm_size_acres);
      if (Array.isArray(req.body?.primary_crops)) {
        updates.primary_crops = req.body.primary_crops
          .map((c: unknown) => sanitizeText(c, 50))
          .filter(Boolean)
          .slice(0, 12);
      }

      const updated = await updateFarmerProfile(req.user!.id, req.authToken!, updates);
      res.json({ user: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update profile.' });
    }
  });

  // -------------------------------------------------------------------------
  // Live Weather & Knowledge Search
  // -------------------------------------------------------------------------
  app.get('/api/weather', async (req: AuthedRequest, res) => {
    try {
      const q = sanitizeText(req.query.q, 120);
      const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
      const lon = req.query.lon !== undefined ? Number(req.query.lon) : undefined;
      const data = await fetchLiveWeather({
        query: q,
        lat,
        lon,
        userId: req.user?.id || null,
      });
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch weather data.' });
    }
  });

  app.get('/api/knowledge', (req, res) => {
    const cropQuery = sanitizeText(req.query.crop, 80);
    const diseaseQuery = sanitizeText(req.query.disease, 80);
    res.json({
      crops: searchCropKnowledge(cropQuery),
      diseases: searchDiseaseKnowledge(diseaseQuery),
    });
  });

  // -------------------------------------------------------------------------
  // Mandi Prices
  // -------------------------------------------------------------------------
  app.get('/api/mandi', async (req, res) => {
    try {
      const crop = sanitizeText(req.query.crop, 80);
      const state = sanitizeText(req.query.state, 80);
      const district = sanitizeText(req.query.district, 80);
      const result = await fetchLiveMandiPrices({ crop, state, district });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        available: false,
        reason: 'upstream_unavailable',
        messageEn: err instanceof Error ? err.message : 'Mandi service error.',
        messageHi: 'मंडी भाव सेवा में त्रुटि आई है।',
        records: [],
      });
    }
  });

  // -------------------------------------------------------------------------
  // AI Assistant, Recommendations, Crop Disease Vision & Voice AI
  // -------------------------------------------------------------------------
  app.get('/api/ai/chat/history', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const messages = await listChatHistory(req.user!.id, req.authToken!);
      res.json({ messages });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load chat history.' });
    }
  });

  app.post('/api/ai/chat', async (req: AuthedRequest, res) => {
    try {
      const message = sanitizeText(req.body?.message, 1500);
      const language = sanitizeText(req.body?.language || 'hi', 10);
      const inputMode = req.body?.inputMode === 'voice' ? 'voice' : 'text';
      const weatherContext = sanitizeText(req.body?.weatherContext, 400);

      if (!message) {
        res.status(400).json({ error: 'Please enter a question.' });
        return;
      }

      let history: Array<{ role: 'user' | 'assistant'; message: string }> = [];
      if (req.user && req.authToken) {
        const stored = (await listChatHistory(req.user.id, req.authToken, 10)) as Array<{
          role: 'user' | 'assistant';
          message: string;
        }>;
        history = stored;
      }

      const reply = await chatWithKrishiMitra({
        message,
        language,
        farmerContext: req.user
          ? {
              name: req.user.full_name,
              location: req.user.location,
              soilType: req.user.soil_type,
              crops: req.user.primary_crops,
            }
          : undefined,
        weatherContext,
        history,
      });

      if (req.user && req.authToken) {
        await appendChatMessage(req.user.id, req.authToken, {
          role: 'user',
          message,
          language,
          input_mode: inputMode,
        });
        await appendChatMessage(req.user.id, req.authToken, {
          role: 'assistant',
          message: reply,
          language,
          input_mode: inputMode,
        });
      }

      res.json({ reply });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI assistant error.' });
    }
  });

  app.post('/api/ai/recommendations', async (req: AuthedRequest, res) => {
    try {
      const location = sanitizeText(req.body?.location, 150);
      const soilType = sanitizeText(req.body?.soilType || 'alluvial', 40);
      const soilPh = validateSoilPh(req.body?.soilPh);
      const waterAvailability = sanitizeText(req.body?.waterAvailability || 'limited', 40);
      const season = sanitizeText(req.body?.season || 'kharif', 30);
      const acres = validatePositiveAcres(req.body?.acres ?? 1);
      const cropName = sanitizeText(req.body?.cropName, 80);
      const growthStage = sanitizeText(req.body?.growthStage, 60);
      const soilMoisturePct =
        req.body?.soilMoisturePct !== undefined && req.body?.soilMoisturePct !== ''
          ? Number(req.body.soilMoisturePct)
          : null;
      const weatherSummary = sanitizeText(req.body?.weatherSummary, 350);
      const diseaseNotes = sanitizeText(req.body?.diseaseNotes, 300);
      const language = req.body?.language === 'en' ? 'en' : 'hi';
      const cropId = req.body?.cropId ? sanitizeText(req.body.cropId, 80) : null;

      if (!location) {
        res.status(400).json({ error: 'Please enter your village, district, or city.' });
        return;
      }

      const advice = await generateFarmingRecommendations({
        location,
        soilType,
        soilPh,
        waterAvailability,
        season,
        acres,
        cropName,
        growthStage,
        soilMoisturePct,
        weatherSummary,
        diseaseNotes,
        language,
      });

      let savedRecord = null;
      if (req.user && req.authToken) {
        const topCrop = advice.recommended_crops?.[0];
        savedRecord = await saveFarmingRecommendation(req.user.id, req.authToken, {
          crop_id: cropId,
          location,
          soil_type: soilType,
          water_availability: waterAvailability,
          season,
          category: 'comprehensive',
          title: cropName
            ? `${cropName} — ${season.toUpperCase()} Plan`
            : `${location} — ${season.toUpperCase()} Crop Plan`,
          summary: advice.summary,
          reason: topCrop?.suitability_reason || '',
          precaution: topCrop?.precaution || '',
          details_json: advice,
        });

        await createNotification(req.user.id, req.authToken, {
          type: 'recommendation',
          title: language === 'hi' ? 'नई फसल सलाह तैयार है' : 'New Crop Advisory Ready',
          message: advice.summary.slice(0, 180),
          action_url: '#crop-advisor',
        });
      }

      res.json({ advice, savedRecord });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate recommendations.' });
    }
  });

  app.post('/api/ai/disease-scan', async (req: AuthedRequest, res) => {
    try {
      const base64Image = String(req.body?.imageBase64 || '');
      const mimeType = sanitizeText(req.body?.mimeType || 'image/jpeg', 40);
      const cropHint = sanitizeText(req.body?.cropHint, 80);
      const notes = sanitizeText(req.body?.notes, 300);
      const cropId = req.body?.cropId ? sanitizeText(req.body.cropId, 80) : null;
      const language = req.body?.language === 'en' ? 'en' : 'hi';

      if (!base64Image) {
        res.status(400).json({ error: 'Please upload or capture a crop image.' });
        return;
      }

      const analysis = await analyzeCropDiseaseImage({
        base64Image,
        mimeType,
        cropHint,
        notes,
        language,
      });

      let savedScan = null;
      if (req.user && req.authToken) {
        const uploaded = await saveUploadedImage({
          bucket: 'crop-scans',
          userId: req.user.id,
          token: req.authToken,
          base64Data: base64Image,
          mimeType,
        });

        savedScan = await saveCropScan(req.user.id, req.authToken, {
          crop_id: cropId,
          crop_name: analysis.crop_name || cropHint || 'Unknown',
          image_url: uploaded.imageUrl,
          image_storage_path: uploaded.storagePath,
          detected_disease: analysis.disease_name,
          confidence_level: analysis.confidence_level,
          is_uncertain: analysis.is_uncertain,
          symptoms: analysis.symptoms,
          severity: analysis.severity,
          treatment: analysis.treatment,
          prevention: analysis.prevention,
          raw_analysis_json: analysis,
        });

        await createNotification(req.user.id, req.authToken, {
          type: 'disease_scan',
          title:
            language === 'hi'
              ? `फसल स्कैन: ${analysis.disease_name}`
              : `Crop Scan: ${analysis.disease_name}`,
          message: analysis.is_uncertain
            ? analysis.uncertainty_reason.slice(0, 180)
            : analysis.treatment.slice(0, 180),
          action_url: '#disease-scan',
        });
      }

      res.json({ analysis, savedScan });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to analyze crop image.' });
    }
  });

  app.post('/api/ai/voice-transcribe', async (req, res) => {
    try {
      const base64Audio = String(req.body?.audioBase64 || '');
      const mimeType = sanitizeText(req.body?.mimeType || 'audio/webm', 50);
      const language = sanitizeText(req.body?.language || 'hi', 15);
      if (!base64Audio) {
        res.status(400).json({ error: 'Audio recording is required.' });
        return;
      }
      const transcript = await transcribeFarmerAudio({ base64Audio, mimeType, language });
      res.json({ transcript });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Voice transcription failed.' });
    }
  });

  app.post('/api/ai/voice-speak', async (req, res) => {
    try {
      const text = sanitizeText(req.body?.text, 1200);
      const language = sanitizeText(req.body?.language || 'hi', 15);
      if (!text) {
        res.status(400).json({ error: 'Text is required for speech output.' });
        return;
      }
      const audioBase64 = await speakFarmerText({ text, language });
      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Speech generation failed.' });
    }
  });

  // -------------------------------------------------------------------------
  // Farm Dashboard (Crops, Health Records, Scans, Recommendations, Notifications)
  // -------------------------------------------------------------------------
  app.get('/api/crops', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const crops = await listUserCrops(req.user!.id, req.authToken!);
      res.json({ crops });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load crops.' });
    }
  });

  app.post('/api/crops', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const cropName = sanitizeText(req.body?.crop_name, 80);
      if (!cropName) {
        res.status(400).json({ error: 'Crop name is required.' });
        return;
      }
      const crop = await createUserCrop(req.user!.id, req.authToken!, {
        crop_name: cropName,
        variety: sanitizeText(req.body?.variety, 80),
        season: sanitizeText(req.body?.season || 'kharif', 30),
        soil_type: sanitizeText(req.body?.soil_type || 'alluvial', 40),
        area_acres: validatePositiveAcres(req.body?.area_acres ?? 1),
        growth_stage: sanitizeText(req.body?.growth_stage || 'vegetative', 40),
        soil_moisture_pct:
          req.body?.soil_moisture_pct !== undefined && req.body?.soil_moisture_pct !== ''
            ? Number(req.body.soil_moisture_pct)
            : null,
        sowing_date: req.body?.sowing_date ? sanitizeText(req.body.sowing_date, 20) : null,
        notes: sanitizeText(req.body?.notes, 500),
      });
      res.status(201).json({ crop });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not save crop.' });
    }
  });

  app.get('/api/health-records', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const records = await listHealthRecords(req.user!.id, req.authToken!);
      res.json({ records });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load health records.' });
    }
  });

  app.post('/api/health-records', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const cropId = sanitizeText(req.body?.crop_id, 80);
      const observations = sanitizeText(req.body?.observations, 600);
      const healthStatusRaw = sanitizeText(req.body?.health_status || 'healthy', 20);
      const healthStatus = ['healthy', 'attention', 'critical'].includes(healthStatusRaw)
        ? (healthStatusRaw as 'healthy' | 'attention' | 'critical')
        : 'healthy';
      if (!cropId || !observations) {
        res.status(400).json({ error: 'Crop selection and observations are required.' });
        return;
      }
      const record = await createHealthRecord(req.user!.id, req.authToken!, {
        crop_id: cropId,
        health_status: healthStatus,
        soil_moisture_pct:
          req.body?.soil_moisture_pct !== undefined && req.body?.soil_moisture_pct !== ''
            ? Number(req.body.soil_moisture_pct)
            : null,
        observations,
        symptoms: sanitizeText(req.body?.symptoms, 300),
        action_taken: sanitizeText(req.body?.action_taken, 300),
      });
      res.status(201).json({ record });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to log health record.' });
    }
  });

  app.get('/api/recommendations', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const recommendations = await listFarmingRecommendations(req.user!.id, req.authToken!);
      res.json({ recommendations });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load recommendations.' });
    }
  });

  app.get('/api/scans', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const scans = await listCropScans(req.user!.id, req.authToken!);
      res.json({ scans });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load scan history.' });
    }
  });

  app.get('/api/notifications', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const notifications = await listNotifications(req.user!.id, req.authToken!);
      res.json({ notifications });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load notifications.' });
    }
  });

  app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthedRequest, res) => {
    try {
      await markNotificationRead(req.user!.id, req.authToken!, sanitizeText(req.params.id, 80));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to mark notification read.' });
    }
  });

  // -------------------------------------------------------------------------
  // Community Forum
  // -------------------------------------------------------------------------
  app.get('/api/community/posts', async (req: AuthedRequest, res) => {
    try {
      const cropTag = sanitizeText(req.query.tag, 40);
      const posts = await listCommunityPosts(cropTag, req.user?.id);
      res.json({ posts });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load community posts.' });
    }
  });

  app.post('/api/community/posts', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const title = sanitizeText(req.body?.title, 160);
      const content = sanitizeText(req.body?.content, 2000);
      const cropTag = sanitizeText(req.body?.crop_tag || 'General', 40);
      const imageBase64 = req.body?.imageBase64 ? String(req.body.imageBase64) : '';
      const imageMimeType = sanitizeText(req.body?.imageMimeType || 'image/jpeg', 40);

      if (!title || !content) {
        res.status(400).json({ error: 'Post title and description are required.' });
        return;
      }

      let imageUrl = '';
      let imageStoragePath = '';
      if (imageBase64) {
        const uploaded = await saveUploadedImage({
          bucket: 'community-images',
          userId: req.user!.id,
          token: req.authToken!,
          base64Data: imageBase64,
          mimeType: imageMimeType,
        });
        imageUrl = uploaded.imageUrl;
        imageStoragePath = uploaded.storagePath;
      }

      if (!isSafeImageUrl(imageUrl)) {
        res.status(400).json({ error: 'Unsafe image URL.' });
        return;
      }

      const post = await createCommunityPost(req.user!, req.authToken!, {
        title,
        content,
        crop_tag: cropTag,
        image_url: imageUrl,
        image_storage_path: imageStoragePath,
      });
      res.status(201).json({ post });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not publish post.' });
    }
  });

  app.post('/api/community/posts/:id/like', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const result = await toggleCommunityLike(req.user!.id, req.authToken!, sanitizeText(req.params.id, 80));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not update like.' });
    }
  });

  app.get('/api/community/posts/:id/comments', async (req, res) => {
    try {
      const comments = await listCommunityComments(sanitizeText(req.params.id, 80));
      res.json({ comments });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load comments.' });
    }
  });

  app.post('/api/community/posts/:id/comments', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const content = sanitizeText(req.body?.content, 1000);
      if (!content) {
        res.status(400).json({ error: 'Comment cannot be empty.' });
        return;
      }
      const comment = await addCommunityComment(req.user!, req.authToken!, sanitizeText(req.params.id, 80), content);
      res.status(201).json({ comment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not add comment.' });
    }
  });

  app.delete('/api/community/posts/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      await deleteCommunityPost(req.user!.id, req.authToken!, sanitizeText(req.params.id, 80));
      res.json({ ok: true });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Could not delete post.' });
    }
  });

  // -------------------------------------------------------------------------
  // Confined Local Image Retrieval (Preview SQLite Mode)
  // -------------------------------------------------------------------------
  app.get('/api/uploads/:bucket/:filename', (req, res) => {
    const bucket = String(req.params.bucket || '');
    const filename = String(req.params.filename || '');
    const resolved = resolveSafeUploadFile(bucket, filename);
    if (!resolved) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Production Static Dist
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KisanVani AGRI-ADVISOR server running on http://0.0.0.0:${PORT} (DB mode: ${getDbMode()})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
