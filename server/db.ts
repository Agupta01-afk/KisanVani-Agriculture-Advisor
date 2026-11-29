import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type DbMode = 'supabase' | 'sqlite';

export interface FarmerProfile {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  location: string;
  state: string;
  district: string;
  preferred_language: string;
  soil_type: string;
  farm_size_acres: number;
  irrigation_type: string;
  primary_crops: string[];
  created_at: string;
  updated_at: string;
}

export interface AuthSession {
  user: FarmerProfile;
  accessToken: string;
}

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

export function getDbMode(): DbMode {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    return 'supabase';
  }
  return 'sqlite';
}

// Ephemeral fallback signing secret when SESSION_SECRET isn't configured in env
const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || IN_MEMORY_SESSION_SECRET;
}

// ---------------------------------------------------------------------------
// Local SQLite Preview Store (used automatically when Supabase env vars unset)
// ---------------------------------------------------------------------------
const DATA_DIR = path.resolve(process.cwd(), '.data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

let sqliteDb: DatabaseSync | null = null;

function getSqlite(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'crop-scans'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'community-images'), { recursive: true });

  const db = new DatabaseSync(path.join(DATA_DIR, 'agri_advisor.sqlite'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS auth_accounts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users_profiles (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      preferred_language TEXT NOT NULL DEFAULT 'hi',
      soil_type TEXT NOT NULL DEFAULT 'alluvial',
      farm_size_acres REAL NOT NULL DEFAULT 1.0,
      irrigation_type TEXT NOT NULL DEFAULT 'limited',
      primary_crops TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crops (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      crop_name TEXT NOT NULL,
      variety TEXT NOT NULL DEFAULT '',
      season TEXT NOT NULL DEFAULT 'kharif',
      soil_type TEXT NOT NULL DEFAULT 'alluvial',
      area_acres REAL NOT NULL DEFAULT 1.0,
      growth_stage TEXT NOT NULL DEFAULT 'vegetative',
      soil_moisture_pct REAL,
      sowing_date TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crop_health_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      crop_id TEXT NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
      health_status TEXT NOT NULL DEFAULT 'healthy',
      soil_moisture_pct REAL,
      observations TEXT NOT NULL DEFAULT '',
      symptoms TEXT NOT NULL DEFAULT '',
      action_taken TEXT NOT NULL DEFAULT '',
      recorded_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS weather_data (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      location_name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      current_temp_c REAL,
      humidity_pct INTEGER,
      wind_speed_kmh REAL,
      rain_probability_pct INTEGER,
      condition_code INTEGER,
      condition_label TEXT NOT NULL DEFAULT '',
      forecast_json TEXT NOT NULL DEFAULT '[]',
      farming_advisory TEXT NOT NULL DEFAULT '',
      fetched_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mandi_prices (
      id TEXT PRIMARY KEY,
      commodity TEXT NOT NULL,
      variety TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT '',
      market_name TEXT NOT NULL,
      min_price REAL,
      max_price REAL,
      modal_price REAL,
      unit TEXT NOT NULL DEFAULT 'INR/Quintal',
      arrival_date TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'data.gov.in',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS farming_recommendations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      crop_id TEXT,
      location TEXT NOT NULL,
      soil_type TEXT NOT NULL,
      water_availability TEXT NOT NULL,
      season TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'comprehensive',
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      precaution TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS crop_scans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      crop_id TEXT,
      crop_name TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL,
      image_storage_path TEXT NOT NULL DEFAULT '',
      detected_disease TEXT NOT NULL,
      confidence_level TEXT NOT NULL DEFAULT 'medium',
      is_uncertain INTEGER NOT NULL DEFAULT 0,
      symptoms TEXT NOT NULL DEFAULT '[]',
      severity TEXT NOT NULL DEFAULT 'unknown',
      treatment TEXT NOT NULL DEFAULT '',
      prevention TEXT NOT NULL DEFAULT '',
      raw_analysis_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'advisory',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      action_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      author_location TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      crop_tag TEXT NOT NULL DEFAULT 'General',
      image_url TEXT NOT NULL DEFAULT '',
      image_storage_path TEXT NOT NULL DEFAULT '',
      likes_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_likes (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS community_comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users_profiles(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL DEFAULT 'default',
      role TEXT NOT NULL,
      message TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'hi',
      input_mode TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL
    );
  `);

  seedInitialCommunityDiscussions(db);
  sqliteDb = db;
  return db;
}

function seedInitialCommunityDiscussions(db: DatabaseSync) {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM community_posts').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const now = new Date().toISOString();
  const demoUserId = 'seed-farmer-ramesh';
  const existingUser = db.prepare('SELECT id FROM users_profiles WHERE id = ?').get(demoUserId);
  if (!existingUser) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync('KisanDemo@2026', salt, 64).toString('hex');
    db.prepare('INSERT INTO auth_accounts (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      demoUserId,
      'ramesh.patil@kisanvani.in',
      `${salt}:${hash}`,
      now
    );
    db.prepare(
      `INSERT INTO users_profiles
       (id, email, full_name, phone, location, state, district, preferred_language, soil_type, farm_size_acres, irrigation_type, primary_crops, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      demoUserId,
      'ramesh.patil@kisanvani.in',
      'रमेश पाटिल (Ramesh Patil)',
      '',
      'नासिक, महाराष्ट्र',
      'Maharashtra',
      'Nashik',
      'hi',
      'black',
      3.5,
      'drip',
      JSON.stringify(['Onion', 'Wheat']),
      now,
      now
    );

    db.prepare(
      `INSERT INTO crops (id, user_id, crop_name, variety, season, soil_type, area_acres, growth_stage, soil_moisture_pct, sowing_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      demoUserId,
      'प्याज (Onion - Bhima Shakti)',
      'Bhima Shakti',
      'rabi',
      'black',
      2.0,
      'bulb_development',
      62,
      '2026-10-15',
      'active',
      'ड्रिप सिंचाई से हर 4 दिन में हल्का पानी',
      now,
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, is_read, action_url, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      crypto.randomUUID(),
      demoUserId,
      'advisory',
      'सिंचाई और पाला चेतावनी / Irrigation Check',
      'नासिक क्षेत्र में सुबह की नमी अधिक है; पत्तियों पर बैंगनी धब्बा (Purple Blotch) की जांच करें।',
      '#weather',
      now
    );
  }

  const p1 = crypto.randomUUID();
  const p2 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO community_posts (id, user_id, author_name, author_location, title, content, crop_tag, image_url, image_storage_path, likes_count, comments_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 4, 1, ?, ?)`
  ).run(
    p1,
    demoUserId,
    'रमेश पाटिल',
    'नासिक, महाराष्ट्र',
    'प्याज की फसल में ड्रिप सिंचाई से पानी और खाद की बचत',
    'मैंने इस रबी सीजन में 2 एकड़ प्याज में ड्रिप सिंचाई अपनाई। पानी की खपत लगभग 35% कम हुई और कंद का आकार भी एक जैसा मिल रहा है। सुबह 6 से 8 बजे के बीच ही ड्रिप चलाता हूं।',
    'Onion',
    now,
    now
  );

  db.prepare(
    `INSERT INTO community_posts (id, user_id, author_name, author_location, title, content, crop_tag, image_url, image_storage_path, likes_count, comments_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 3, 0, ?, ?)`
  ).run(
    p2,
    demoUserId,
    'रमेश पाटिल',
    'नासिक, महाराष्ट्र',
    'गेहूं में पहली सिंचाई (CRI अवस्था) का सही समय',
    'बुवाई के 21 दिन बाद पहली सिंचाई करने से कल्ले अच्छे फूटते हैं। यदि हल्की बारिश की संभावना हो तो मौसम देखकर सिंचाई 2-3 दिन आगे बढ़ा दें।',
    'Wheat',
    now,
    now
  );

  db.prepare(
    `INSERT INTO community_comments (id, post_id, user_id, author_name, content, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    p1,
    demoUserId,
    'रमेश पाटिल',
    'खाद के साथ फर्टिगेशन करने पर पत्तियां भी स्वस्थ रहती हैं।',
    now
  );
}

// ---------------------------------------------------------------------------
// Password hashing & signed token helpers for local preview mode
// ---------------------------------------------------------------------------
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function signToken(userId: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded.sub;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Supabase Client Helpers (real RLS-enforced client per user JWT)
// ---------------------------------------------------------------------------
function getSupabaseAnon(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseForUser(accessToken: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getSupabaseAdmin(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapSqliteProfile(row: Record<string, unknown>): FarmerProfile {
  let primaryCrops: string[] = [];
  try {
    primaryCrops = JSON.parse(String(row.primary_crops || '[]'));
  } catch {
    primaryCrops = [];
  }
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name || ''),
    phone: String(row.phone || ''),
    location: String(row.location || ''),
    state: String(row.state || ''),
    district: String(row.district || ''),
    preferred_language: String(row.preferred_language || 'hi'),
    soil_type: String(row.soil_type || 'alluvial'),
    farm_size_acres: Number(row.farm_size_acres || 1),
    irrigation_type: String(row.irrigation_type || 'limited'),
    primary_crops: primaryCrops,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Auth & Profile Operations
// ---------------------------------------------------------------------------
export async function registerFarmer(params: {
  email: string;
  password: string;
  fullName: string;
  location: string;
  preferredLanguage: string;
}): Promise<AuthSession> {
  const email = params.email.trim().toLowerCase();
  const now = new Date().toISOString();

  if (getDbMode() === 'supabase') {
    const sb = getSupabaseAnon();
    const { data, error } = await sb.auth.signUp({
      email,
      password: params.password,
      options: {
        data: {
          full_name: params.fullName,
          location: params.location,
          preferred_language: params.preferredLanguage,
        },
      },
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Supabase registration failed.');
    }
    const token = data.session?.access_token;
    if (!token) {
      throw new Error('Registration succeeded. Please verify your email in your inbox before signing in.');
    }
    const userClient = getSupabaseForUser(token);
    const { data: profile, error: profErr } = await userClient
      .from('users_profiles')
      .upsert({
        id: data.user.id,
        email,
        full_name: params.fullName,
        location: params.location,
        preferred_language: params.preferredLanguage,
      })
      .select()
      .single();
    if (profErr || !profile) {
      throw new Error(profErr?.message || 'Failed to create farmer profile.');
    }
    return { user: profile as FarmerProfile, accessToken: token };
  }

  const db = getSqlite();
  const exists = db.prepare('SELECT id FROM auth_accounts WHERE email = ?').get(email);
  if (exists) {
    throw new Error('An account with this email already exists.');
  }

  const userId = crypto.randomUUID();
  const pwHash = hashPassword(params.password);
  db.prepare('INSERT INTO auth_accounts (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
    userId,
    email,
    pwHash,
    now
  );
  db.prepare(
    `INSERT INTO users_profiles
     (id, email, full_name, phone, location, state, district, preferred_language, soil_type, farm_size_acres, irrigation_type, primary_crops, created_at, updated_at)
     VALUES (?, ?, ?, '', ?, '', '', ?, 'alluvial', 1.0, 'limited', '[]', ?, ?)`
  ).run(userId, email, params.fullName, params.location, params.preferredLanguage || 'hi', now, now);

  const row = db.prepare('SELECT * FROM users_profiles WHERE id = ?').get(userId) as Record<string, unknown>;
  return { user: mapSqliteProfile(row), accessToken: signToken(userId) };
}

export async function loginFarmer(emailInput: string, password: string): Promise<AuthSession> {
  const email = emailInput.trim().toLowerCase();

  if (getDbMode() === 'supabase') {
    const sb = getSupabaseAnon();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error || !data.user || !data.session) {
      throw new Error(error?.message || 'Invalid email or password.');
    }
    const userClient = getSupabaseForUser(data.session.access_token);
    let { data: profile } = await userClient
      .from('users_profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!profile) {
      const { data: created } = await userClient
        .from('users_profiles')
        .upsert({
          id: data.user.id,
          email,
          full_name: String(data.user.user_metadata?.full_name || ''),
          location: String(data.user.user_metadata?.location || ''),
          preferred_language: String(data.user.user_metadata?.preferred_language || 'hi'),
        })
        .select()
        .single();
      profile = created;
    }
    if (!profile) throw new Error('Profile could not be loaded.');
    return { user: profile as FarmerProfile, accessToken: data.session.access_token };
  }

  const db = getSqlite();
  const account = db.prepare('SELECT id, password_hash FROM auth_accounts WHERE email = ?').get(email) as
    | { id: string; password_hash: string }
    | undefined;
  if (!account || !verifyPassword(password, account.password_hash)) {
    throw new Error('Invalid email or password.');
  }
  const row = db.prepare('SELECT * FROM users_profiles WHERE id = ?').get(account.id) as Record<string, unknown>;
  return { user: mapSqliteProfile(row), accessToken: signToken(account.id) };
}

export async function getFarmerByToken(token: string): Promise<FarmerProfile | null> {
  if (!token) return null;

  if (getDbMode() === 'supabase') {
    const userClient = getSupabaseForUser(token);
    const { data: authData, error } = await userClient.auth.getUser(token);
    if (error || !authData.user) return null;
    const { data: profile } = await userClient
      .from('users_profiles')
      .select('*')
      .eq('id', authData.user.id)
      .maybeSingle();
    return (profile as FarmerProfile) || null;
  }

  const userId = verifyToken(token);
  if (!userId) return null;
  const db = getSqlite();
  const row = db.prepare('SELECT * FROM users_profiles WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  return row ? mapSqliteProfile(row) : null;
}

export async function requestPasswordReset(emailInput: string, newPassword?: string): Promise<{ message: string }> {
  const email = emailInput.trim().toLowerCase();
  if (getDbMode() === 'supabase') {
    const sb = getSupabaseAnon();
    const redirectTo = process.env.APP_URL ? `${process.env.APP_URL}/#reset` : undefined;
    const { error } = await sb.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    if (error) throw new Error(error.message);
    return { message: 'Password reset link sent to your email address via Supabase Auth.' };
  }

  const db = getSqlite();
  const account = db.prepare('SELECT id FROM auth_accounts WHERE email = ?').get(email) as { id: string } | undefined;
  if (!account) {
    throw new Error('No farmer account found with that email.');
  }
  if (!newPassword) {
    return { message: 'Account verified. Provide a new password below to complete reset in preview mode.' };
  }
  db.prepare('UPDATE auth_accounts SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), account.id);
  return { message: 'Password updated successfully.' };
}

export async function updateFarmerProfile(
  userId: string,
  token: string,
  updates: Partial<Omit<FarmerProfile, 'id' | 'email' | 'created_at' | 'updated_at'>>
): Promise<FarmerProfile> {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const userClient = getSupabaseForUser(token);
    const { data, error } = await userClient
      .from('users_profiles')
      .update({ ...updates, updated_at: now })
      .eq('id', userId)
      .select()
      .single();
    if (error || !data) throw new Error(error?.message || 'Failed to update profile.');
    return data as FarmerProfile;
  }

  const db = getSqlite();
  const current = db.prepare('SELECT * FROM users_profiles WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  if (!current) throw new Error('Profile not found.');
  const existing = mapSqliteProfile(current);

  const next = {
    full_name: updates.full_name ?? existing.full_name,
    phone: updates.phone ?? existing.phone,
    location: updates.location ?? existing.location,
    state: updates.state ?? existing.state,
    district: updates.district ?? existing.district,
    preferred_language: updates.preferred_language ?? existing.preferred_language,
    soil_type: updates.soil_type ?? existing.soil_type,
    farm_size_acres: updates.farm_size_acres ?? existing.farm_size_acres,
    irrigation_type: updates.irrigation_type ?? existing.irrigation_type,
    primary_crops: JSON.stringify(updates.primary_crops ?? existing.primary_crops),
  };

  db.prepare(
    `UPDATE users_profiles
     SET full_name = ?, phone = ?, location = ?, state = ?, district = ?, preferred_language = ?,
         soil_type = ?, farm_size_acres = ?, irrigation_type = ?, primary_crops = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    next.full_name,
    next.phone,
    next.location,
    next.state,
    next.district,
    next.preferred_language,
    next.soil_type,
    next.farm_size_acres,
    next.irrigation_type,
    next.primary_crops,
    now,
    userId
  );

  const updated = db.prepare('SELECT * FROM users_profiles WHERE id = ?').get(userId) as Record<string, unknown>;
  return mapSqliteProfile(updated);
}

// ---------------------------------------------------------------------------
// File Upload Storage (Supabase Storage or confined local .data/uploads)
// ---------------------------------------------------------------------------
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function saveUploadedImage(params: {
  bucket: 'crop-scans' | 'community-images';
  userId: string;
  token: string;
  base64Data: string;
  mimeType: string;
}): Promise<{ imageUrl: string; storagePath: string }> {
  const ext = ALLOWED_MIME_EXT[params.mimeType.toLowerCase()];
  if (!ext) {
    throw new Error('Only JPEG, PNG, and WEBP image uploads are supported.');
  }

  const rawBase64 = params.base64Data.includes(',') ? params.base64Data.split(',')[1] : params.base64Data;
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
    throw new Error('Image size must be between 1 byte and 8 MB.');
  }

  const fileName = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const storagePath = `${params.userId}/${fileName}`;

  if (getDbMode() === 'supabase') {
    const client = getSupabaseAdmin() || getSupabaseForUser(params.token);
    const { error } = await client.storage.from(params.bucket).upload(storagePath, buffer, {
      contentType: params.mimeType,
      upsert: false,
    });
    if (error) {
      throw new Error(`Storage upload failed: ${error.message}`);
    }
    if (params.bucket === 'community-images') {
      const { data } = client.storage.from(params.bucket).getPublicUrl(storagePath);
      return { imageUrl: data.publicUrl, storagePath };
    }
    const { data: signed, error: signErr } = await client.storage
      .from(params.bucket)
      .createSignedUrl(storagePath, 60 * 60 * 24 * 7);
    if (signErr || !signed) {
      throw new Error('Failed to generate signed URL for crop scan image.');
    }
    return { imageUrl: signed.signedUrl, storagePath };
  }

  // Confined local storage under .data/uploads/<bucket>/<filename>
  const bucketDir = path.resolve(UPLOADS_DIR, params.bucket);
  fs.mkdirSync(bucketDir, { recursive: true });
  const targetPath = path.resolve(bucketDir, fileName);
  if (!targetPath.startsWith(bucketDir + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(targetPath, buffer);
  return {
    imageUrl: `/api/uploads/${params.bucket}/${fileName}`,
    storagePath: `${params.bucket}/${fileName}`,
  };
}

export function resolveSafeUploadFile(bucket: string, filename: string): string | null {
  if (bucket !== 'crop-scans' && bucket !== 'community-images') return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) return null;
  const bucketDir = path.resolve(UPLOADS_DIR, bucket);
  const resolved = path.resolve(bucketDir, filename);
  if (!resolved.startsWith(bucketDir + path.sep)) return null;
  if (!fs.existsSync(resolved)) return null;
  return resolved;
}

// ---------------------------------------------------------------------------
// Weather & Mandi Persistence
// ---------------------------------------------------------------------------
export async function logWeatherData(entry: {
  user_id?: string | null;
  location_name: string;
  latitude: number;
  longitude: number;
  current_temp_c: number;
  humidity_pct: number;
  wind_speed_kmh: number;
  rain_probability_pct: number;
  condition_code: number;
  condition_label: string;
  forecast_json: unknown[];
  farming_advisory: string;
}) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const client = getSupabaseAdmin();
    if (!client) return;
    await client.from('weather_data').insert({
      ...entry,
      fetched_at: now,
    });
    return;
  }

  const db = getSqlite();
  db.prepare(
    `INSERT INTO weather_data
     (id, user_id, location_name, latitude, longitude, current_temp_c, humidity_pct, wind_speed_kmh, rain_probability_pct, condition_code, condition_label, forecast_json, farming_advisory, fetched_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    entry.user_id || null,
    entry.location_name,
    entry.latitude,
    entry.longitude,
    entry.current_temp_c,
    entry.humidity_pct,
    entry.wind_speed_kmh,
    entry.rain_probability_pct,
    entry.condition_code,
    entry.condition_label,
    JSON.stringify(entry.forecast_json),
    entry.farming_advisory,
    now,
    now
  );
}

export async function getCachedMandiPrices(crop?: string, state?: string) {
  if (getDbMode() === 'supabase') {
    const sb = getSupabaseAnon();
    let q = sb.from('mandi_prices').select('*').order('arrival_date', { ascending: false }).limit(30);
    if (crop) q = q.ilike('commodity', `%${crop}%`);
    if (state) q = q.ilike('state', `%${state}%`);
    const { data } = await q;
    return data || [];
  }

  const db = getSqlite();
  const clauses: string[] = [];
  const args: string[] = [];
  if (crop) {
    clauses.push('LOWER(commodity) LIKE ?');
    args.push(`%${crop.toLowerCase()}%`);
  }
  if (state) {
    clauses.push('LOWER(state) LIKE ?');
    args.push(`%${state.toLowerCase()}%`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM mandi_prices ${where} ORDER BY arrival_date DESC LIMIT 30`).all(...args);
}

// ---------------------------------------------------------------------------
// Crops, Health Records, Farming Recommendations, Scans, Notifications, Chat
// ---------------------------------------------------------------------------
export async function listUserCrops(userId: string, token: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('crops')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  }
  return getSqlite().prepare('SELECT * FROM crops WHERE user_id = ? ORDER BY created_at DESC').all(userId);
}

export async function createUserCrop(
  userId: string,
  token: string,
  payload: {
    crop_name: string;
    variety?: string;
    season: string;
    soil_type: string;
    area_acres: number;
    growth_stage?: string;
    soil_moisture_pct?: number | null;
    sowing_date?: string | null;
    notes?: string;
  }
) {
  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    user_id: userId,
    crop_name: payload.crop_name,
    variety: payload.variety || '',
    season: payload.season || 'kharif',
    soil_type: payload.soil_type || 'alluvial',
    area_acres: payload.area_acres || 1,
    growth_stage: payload.growth_stage || 'vegetative',
    soil_moisture_pct: payload.soil_moisture_pct ?? null,
    sowing_date: payload.sowing_date || null,
    status: 'active',
    notes: payload.notes || '',
    created_at: now,
    updated_at: now,
  };

  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token).from('crops').insert(record).select().single();
    if (error) throw new Error(error.message);
    return data;
  }

  getSqlite()
    .prepare(
      `INSERT INTO crops (id, user_id, crop_name, variety, season, soil_type, area_acres, growth_stage, soil_moisture_pct, sowing_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      record.id,
      record.user_id,
      record.crop_name,
      record.variety,
      record.season,
      record.soil_type,
      record.area_acres,
      record.growth_stage,
      record.soil_moisture_pct,
      record.sowing_date,
      record.status,
      record.notes,
      record.created_at,
      record.updated_at
    );
  return record;
}

export async function listHealthRecords(userId: string, token: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('crop_health_records')
      .select('*, crops(crop_name)')
      .eq('user_id', userId)
      .order('recorded_at', { ascending: false })
      .limit(25);
    if (error) throw new Error(error.message);
    return data || [];
  }
  return getSqlite()
    .prepare(
      `SELECT r.*, c.crop_name FROM crop_health_records r
       LEFT JOIN crops c ON c.id = r.crop_id
       WHERE r.user_id = ?
       ORDER BY r.recorded_at DESC LIMIT 25`
    )
    .all(userId);
}

export async function createHealthRecord(
  userId: string,
  token: string,
  payload: {
    crop_id: string;
    health_status: 'healthy' | 'attention' | 'critical';
    soil_moisture_pct?: number | null;
    observations: string;
    symptoms?: string;
    action_taken?: string;
  }
) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('crop_health_records')
      .insert({
        user_id: userId,
        ...payload,
        recorded_at: now,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const db = getSqlite();
  const crop = db.prepare('SELECT id FROM crops WHERE id = ? AND user_id = ?').get(payload.crop_id, userId);
  if (!crop) throw new Error('Crop not found for this farmer.');
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO crop_health_records (id, user_id, crop_id, health_status, soil_moisture_pct, observations, symptoms, action_taken, recorded_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    userId,
    payload.crop_id,
    payload.health_status,
    payload.soil_moisture_pct ?? null,
    payload.observations,
    payload.symptoms || '',
    payload.action_taken || '',
    now,
    now
  );
  if (payload.soil_moisture_pct !== undefined && payload.soil_moisture_pct !== null) {
    db.prepare('UPDATE crops SET soil_moisture_pct = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
      payload.soil_moisture_pct,
      now,
      payload.crop_id,
      userId
    );
  }
  return db.prepare('SELECT * FROM crop_health_records WHERE id = ?').get(id);
}

export async function saveFarmingRecommendation(
  userId: string,
  token: string,
  payload: {
    crop_id?: string | null;
    location: string;
    soil_type: string;
    water_availability: string;
    season: string;
    category: string;
    title: string;
    summary: string;
    reason: string;
    precaution: string;
    details_json: unknown;
  }
) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('farming_recommendations')
      .insert({ user_id: userId, ...payload })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const id = crypto.randomUUID();
  getSqlite()
    .prepare(
      `INSERT INTO farming_recommendations (id, user_id, crop_id, location, soil_type, water_availability, season, category, title, summary, reason, precaution, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      userId,
      payload.crop_id || null,
      payload.location,
      payload.soil_type,
      payload.water_availability,
      payload.season,
      payload.category,
      payload.title,
      payload.summary,
      payload.reason,
      payload.precaution,
      JSON.stringify(payload.details_json),
      now
    );
  return { id, ...payload, created_at: now };
}

export async function listFarmingRecommendations(userId: string, token: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('farming_recommendations')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(15);
    if (error) throw new Error(error.message);
    return data || [];
  }
  const rows = getSqlite()
    .prepare('SELECT * FROM farming_recommendations WHERE user_id = ? ORDER BY created_at DESC LIMIT 15')
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({
    ...r,
    details_json: typeof r.details_json === 'string' ? JSON.parse(r.details_json) : r.details_json,
  }));
}

export async function saveCropScan(
  userId: string,
  token: string,
  payload: {
    crop_id?: string | null;
    crop_name: string;
    image_url: string;
    image_storage_path: string;
    detected_disease: string;
    confidence_level: 'high' | 'medium' | 'low' | 'uncertain';
    is_uncertain: boolean;
    symptoms: string[];
    severity: string;
    treatment: string;
    prevention: string;
    raw_analysis_json: unknown;
  }
) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('crop_scans')
      .insert({ user_id: userId, ...payload })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  const id = crypto.randomUUID();
  getSqlite()
    .prepare(
      `INSERT INTO crop_scans (id, user_id, crop_id, crop_name, image_url, image_storage_path, detected_disease, confidence_level, is_uncertain, symptoms, severity, treatment, prevention, raw_analysis_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      userId,
      payload.crop_id || null,
      payload.crop_name,
      payload.image_url,
      payload.image_storage_path,
      payload.detected_disease,
      payload.confidence_level,
      payload.is_uncertain ? 1 : 0,
      JSON.stringify(payload.symptoms),
      payload.severity,
      payload.treatment,
      payload.prevention,
      JSON.stringify(payload.raw_analysis_json),
      now
    );
  return { id, ...payload, created_at: now };
}

export async function listCropScans(userId: string, token: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('crop_scans')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    return data || [];
  }
  const rows = getSqlite()
    .prepare('SELECT * FROM crop_scans WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({
    ...r,
    is_uncertain: Boolean(r.is_uncertain),
    symptoms: typeof r.symptoms === 'string' ? JSON.parse(r.symptoms) : r.symptoms,
    raw_analysis_json: typeof r.raw_analysis_json === 'string' ? JSON.parse(r.raw_analysis_json) : r.raw_analysis_json,
  }));
}

export async function createNotification(
  userId: string,
  token: string,
  payload: { type: string; title: string; message: string; action_url?: string }
) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const { data } = await getSupabaseForUser(token)
      .from('notifications')
      .insert({ user_id: userId, ...payload })
      .select()
      .single();
    return data;
  }
  const id = crypto.randomUUID();
  getSqlite()
    .prepare(
      'INSERT INTO notifications (id, user_id, type, title, message, is_read, action_url, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
    )
    .run(id, userId, payload.type, payload.title, payload.message, payload.action_url || '', now);
  return { id, user_id: userId, ...payload, is_read: false, created_at: now };
}

export async function listNotifications(userId: string, token: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);
    return data || [];
  }
  const rows = getSqlite()
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(userId) as Record<string, unknown>[];
  return rows.map((r) => ({ ...r, is_read: Boolean(r.is_read) }));
}

export async function markNotificationRead(userId: string, token: string, notificationId: string) {
  if (getDbMode() === 'supabase') {
    const { error } = await getSupabaseForUser(token)
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }
  getSqlite()
    .prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?')
    .run(notificationId, userId);
}

export async function listChatHistory(userId: string, token: string, limit = 40) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('chat_history')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return data || [];
  }
  return getSqlite()
    .prepare('SELECT * FROM chat_history WHERE user_id = ? ORDER BY created_at ASC LIMIT ?')
    .all(userId, limit);
}

export async function appendChatMessage(
  userId: string,
  token: string,
  payload: { role: 'user' | 'assistant'; message: string; language: string; input_mode?: 'text' | 'voice' }
) {
  const now = new Date().toISOString();
  if (getDbMode() === 'supabase') {
    const { data } = await getSupabaseForUser(token)
      .from('chat_history')
      .insert({
        user_id: userId,
        session_id: 'default',
        role: payload.role,
        message: payload.message,
        language: payload.language,
        input_mode: payload.input_mode || 'text',
      })
      .select()
      .single();
    return data;
  }
  const id = crypto.randomUUID();
  getSqlite()
    .prepare(
      `INSERT INTO chat_history (id, user_id, session_id, role, message, language, input_mode, created_at)
       VALUES (?, ?, 'default', ?, ?, ?, ?, ?)`
    )
    .run(id, userId, payload.role, payload.message, payload.language, payload.input_mode || 'text', now);
  return { id, ...payload, created_at: now };
}

// ---------------------------------------------------------------------------
// Community Posts, Likes, Comments
// ---------------------------------------------------------------------------
export async function listCommunityPosts(cropTag?: string, currentUserId?: string) {
  if (getDbMode() === 'supabase') {
    const sb = getSupabaseAnon();
    let q = sb.from('community_posts').select('*').order('created_at', { ascending: false }).limit(30);
    if (cropTag && cropTag !== 'All') q = q.eq('crop_tag', cropTag);
    const { data: posts, error } = await q;
    if (error) throw new Error(error.message);

    const postIds = (posts || []).map((p) => p.id);
    let likedSet = new Set<string>();
    if (currentUserId && postIds.length) {
      const { data: likes } = await sb
        .from('community_likes')
        .select('post_id')
        .eq('user_id', currentUserId)
        .in('post_id', postIds);
      likedSet = new Set((likes || []).map((l) => l.post_id));
    }

    return (posts || []).map((p) => ({ ...p, liked_by_me: likedSet.has(p.id) }));
  }

  const db = getSqlite();
  const rows =
    cropTag && cropTag !== 'All'
      ? (db
          .prepare('SELECT * FROM community_posts WHERE crop_tag = ? ORDER BY created_at DESC LIMIT 30')
          .all(cropTag) as Record<string, unknown>[])
      : (db.prepare('SELECT * FROM community_posts ORDER BY created_at DESC LIMIT 30').all() as Record<string, unknown>[]);

  const likedIds = new Set<string>();
  if (currentUserId) {
    const likes = db
      .prepare('SELECT post_id FROM community_likes WHERE user_id = ?')
      .all(currentUserId) as { post_id: string }[];
    for (const l of likes) likedIds.add(l.post_id);
  }

  return rows.map((p) => ({
    ...p,
    liked_by_me: likedIds.has(String(p.id)),
  }));
}

export async function createCommunityPost(
  user: FarmerProfile,
  token: string,
  payload: { title: string; content: string; crop_tag: string; image_url?: string; image_storage_path?: string }
) {
  const now = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    user_id: user.id,
    author_name: user.full_name || user.email.split('@')[0],
    author_location: user.location || user.district || '',
    title: payload.title,
    content: payload.content,
    crop_tag: payload.crop_tag || 'General',
    image_url: payload.image_url || '',
    image_storage_path: payload.image_storage_path || '',
    likes_count: 0,
    comments_count: 0,
    created_at: now,
    updated_at: now,
  };

  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseForUser(token)
      .from('community_posts')
      .insert(record)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return { ...data, liked_by_me: false };
  }

  getSqlite()
    .prepare(
      `INSERT INTO community_posts (id, user_id, author_name, author_location, title, content, crop_tag, image_url, image_storage_path, likes_count, comments_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
    )
    .run(
      record.id,
      record.user_id,
      record.author_name,
      record.author_location,
      record.title,
      record.content,
      record.crop_tag,
      record.image_url,
      record.image_storage_path,
      record.created_at,
      record.updated_at
    );
  return { ...record, liked_by_me: false };
}

export async function toggleCommunityLike(userId: string, token: string, postId: string) {
  if (getDbMode() === 'supabase') {
    const userClient = getSupabaseForUser(token);
    const { data: existing } = await userClient
      .from('community_likes')
      .select('id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();

    if (existing) {
      await userClient.from('community_likes').delete().eq('id', existing.id);
    } else {
      await userClient.from('community_likes').insert({ post_id: postId, user_id: userId });
    }
    const { count } = await userClient
      .from('community_likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    const admin = getSupabaseAdmin();
    if (admin) {
      await admin.from('community_posts').update({ likes_count: count || 0 }).eq('id', postId);
    }
    return { liked: !existing, likes_count: count || 0 };
  }

  const db = getSqlite();
  const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(postId);
  if (!post) throw new Error('Post not found.');

  const existing = db
    .prepare('SELECT id FROM community_likes WHERE post_id = ? AND user_id = ?')
    .get(postId, userId) as { id: string } | undefined;
  if (existing) {
    db.prepare('DELETE FROM community_likes WHERE id = ?').run(existing.id);
  } else {
    db.prepare('INSERT INTO community_likes (id, post_id, user_id, created_at) VALUES (?, ?, ?, ?)').run(
      crypto.randomUUID(),
      postId,
      userId,
      new Date().toISOString()
    );
  }
  const { cnt } = db
    .prepare('SELECT COUNT(*) as cnt FROM community_likes WHERE post_id = ?')
    .get(postId) as { cnt: number };
  db.prepare('UPDATE community_posts SET likes_count = ? WHERE id = ?').run(cnt, postId);
  return { liked: !existing, likes_count: cnt };
}

export async function listCommunityComments(postId: string) {
  if (getDbMode() === 'supabase') {
    const { data, error } = await getSupabaseAnon()
      .from('community_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return data || [];
  }
  return getSqlite()
    .prepare('SELECT * FROM community_comments WHERE post_id = ? ORDER BY created_at ASC')
    .all(postId);
}

export async function addCommunityComment(user: FarmerProfile, token: string, postId: string, content: string) {
  const now = new Date().toISOString();
  const authorName = user.full_name || user.email.split('@')[0];

  if (getDbMode() === 'supabase') {
    const userClient = getSupabaseForUser(token);
    const { data, error } = await userClient
      .from('community_comments')
      .insert({
        post_id: postId,
        user_id: user.id,
        author_name: authorName,
        content,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);

    const { count } = await userClient
      .from('community_comments')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    const admin = getSupabaseAdmin();
    if (admin) {
      await admin.from('community_posts').update({ comments_count: count || 0 }).eq('id', postId);
    }
    return data;
  }

  const db = getSqlite();
  const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(postId);
  if (!post) throw new Error('Post not found.');

  const id = crypto.randomUUID();
  db.prepare(
    'INSERT INTO community_comments (id, post_id, user_id, author_name, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, postId, user.id, authorName, content, now);
  const { cnt } = db
    .prepare('SELECT COUNT(*) as cnt FROM community_comments WHERE post_id = ?')
    .get(postId) as { cnt: number };
  db.prepare('UPDATE community_posts SET comments_count = ? WHERE id = ?').run(cnt, postId);
  return { id, post_id: postId, user_id: user.id, author_name: authorName, content, created_at: now };
}

export async function deleteCommunityPost(userId: string, token: string, postId: string) {
  if (getDbMode() === 'supabase') {
    const { error } = await getSupabaseForUser(token)
      .from('community_posts')
      .delete()
      .eq('id', postId)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = getSqlite();
  const res = db.prepare('DELETE FROM community_posts WHERE id = ? AND user_id = ?').run(postId, userId);
  if (res.changes === 0) {
    throw new Error('Post not found or you are not authorized to delete it.');
  }
}
