/*
# Create KisanVani production schema (tables, RLS, grants, storage)

1. Overview
   This migration creates the complete initial database for the KisanVani
   Agriculture Advisor app: farmer profiles, crops, crop health records,
   weather history, mandi (market) prices, AI farming recommendations,
   crop disease scans, notifications, a community forum (posts, likes,
   comments), and the AI chat history. It matches the schema the
   application's data layer already expects (Supabase Auth + PostgREST).

2. New Tables (all in schema `public`)
   - `users_profiles`        — one row per farmer, linked 1:1 to an auth user.
   - `crops`                 — a farmer's crops (name, variety, season, area, stage).
   - `crop_health_records`   — field observations per crop.
   - `weather_data`          — log of live Open-Meteo lookups per location.
   - `mandi_prices`          — cached mandi price records.
   - `farming_recommendations` — saved AI crop plans.
   - `crop_scans`            — crop disease image scan results.
   - `notifications`         — per-user in-app notifications.
   - `community_posts`       — community forum posts (public read).
   - `community_likes`       — one like per user per post (unique).
   - `community_comments`    — comments on posts (public read).
   - `chat_history`          — AI assistant conversation history per user.

3. Shared Objects
   - Function `public.set_updated_at()` plus BEFORE UPDATE triggers keep
     `updated_at` current on `users_profiles`, `crops`, and `community_posts`.
   - Indexes on all frequently-queried columns (user_id, dates, lookups).

4. Security (Row Level Security)
   - RLS is ENABLED on every table. Policies are split per verb
     (SELECT / INSERT / UPDATE / DELETE), never FOR ALL.
   - Private tables (crops, health records, recommendations, scans,
     notifications, chat history): owner-scoped via `auth.uid() = user_id`,
     granted to `authenticated` only.
   - Public-read tables (weather_data, mandi_prices, community posts/likes/
     comments): SELECT open to `anon` + authenticated (intentionally shared
     data); writes restricted to `authenticated`.
   - `users_profiles`: each authenticated user can read/insert/update only
     their own profile row.
   - Explicit GRANTs are added for every table for exactly the roles that
     may reach it (the Data API fails with permission-denied without them).
     `service_role` is granted full access for server-side (trusted) code.
   - EXECUTE on the trigger helper function is revoked from PUBLIC/anon.

5. Storage
   - Creates private bucket `crop-scans` and public bucket `community-images`.
   - Storage policies: users read/write only their own folder in
     `crop-scans`; community images are publicly readable and writable by
     any signed-in user.

6. Important Notes
   - The script is idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS) so it
     is safe to re-run or replay on a fresh database rebuild.
   - No data is seeded here; no destructive operations are performed.
*/

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------------------
-- Shared updated_at trigger helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- 1. users_profiles
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  location TEXT DEFAULT '',
  state TEXT DEFAULT '',
  district TEXT DEFAULT '',
  preferred_language TEXT NOT NULL DEFAULT 'hi' CHECK (preferred_language IN ('hi', 'en', 'mr', 'pa', 'gu', 'ta', 'te', 'bn')),
  soil_type TEXT DEFAULT 'alluvial',
  farm_size_acres NUMERIC(8, 2) DEFAULT 1.0,
  irrigation_type TEXT DEFAULT 'limited',
  primary_crops TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_profiles_location ON public.users_profiles(location);

DROP TRIGGER IF EXISTS trg_users_profiles_updated_at ON public.users_profiles;
CREATE TRIGGER trg_users_profiles_updated_at
  BEFORE UPDATE ON public.users_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. crops
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  variety TEXT DEFAULT '',
  season TEXT NOT NULL DEFAULT 'kharif',
  soil_type TEXT NOT NULL DEFAULT 'alluvial',
  area_acres NUMERIC(8, 2) NOT NULL DEFAULT 1.0,
  growth_stage TEXT NOT NULL DEFAULT 'vegetative',
  soil_moisture_pct NUMERIC(5, 2),
  sowing_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'harvested', 'planned')),
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crops_user_id ON public.crops(user_id);
CREATE INDEX IF NOT EXISTS idx_crops_status ON public.crops(user_id, status);

DROP TRIGGER IF EXISTS trg_crops_updated_at ON public.crops;
CREATE TRIGGER trg_crops_updated_at
  BEFORE UPDATE ON public.crops
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. crop_health_records
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crop_health_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  crop_id UUID NOT NULL REFERENCES public.crops(id) ON DELETE CASCADE,
  health_status TEXT NOT NULL DEFAULT 'healthy' CHECK (health_status IN ('healthy', 'attention', 'critical')),
  soil_moisture_pct NUMERIC(5, 2),
  observations TEXT NOT NULL DEFAULT '',
  symptoms TEXT DEFAULT '',
  action_taken TEXT DEFAULT '',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_health_user_crop ON public.crop_health_records(user_id, crop_id, recorded_at DESC);

-- ---------------------------------------------------------------------------
-- 4. weather_data
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.weather_data (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
  location_name TEXT NOT NULL,
  latitude NUMERIC(8, 5) NOT NULL,
  longitude NUMERIC(8, 5) NOT NULL,
  current_temp_c NUMERIC(5, 2),
  humidity_pct INTEGER,
  wind_speed_kmh NUMERIC(5, 2),
  rain_probability_pct INTEGER,
  condition_code INTEGER,
  condition_label TEXT DEFAULT '',
  forecast_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  farming_advisory TEXT DEFAULT '',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weather_data_location ON public.weather_data(location_name, fetched_at DESC);

-- ---------------------------------------------------------------------------
-- 5. mandi_prices
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mandi_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commodity TEXT NOT NULL,
  variety TEXT DEFAULT '',
  state TEXT NOT NULL,
  district TEXT DEFAULT '',
  market_name TEXT NOT NULL,
  min_price NUMERIC(10, 2),
  max_price NUMERIC(10, 2),
  modal_price NUMERIC(10, 2),
  unit TEXT NOT NULL DEFAULT 'INR/Quintal',
  arrival_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'data.gov.in',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mandi_prices_lookup ON public.mandi_prices(commodity, state, arrival_date DESC);

-- ---------------------------------------------------------------------------
-- 6. farming_recommendations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.farming_recommendations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  crop_id UUID REFERENCES public.crops(id) ON DELETE SET NULL,
  location TEXT NOT NULL,
  soil_type TEXT NOT NULL,
  water_availability TEXT NOT NULL,
  season TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'comprehensive',
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  reason TEXT DEFAULT '',
  precaution TEXT DEFAULT '',
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farming_recs_user ON public.farming_recommendations(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 7. crop_scans
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crop_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  crop_id UUID REFERENCES public.crops(id) ON DELETE SET NULL,
  crop_name TEXT DEFAULT '',
  image_url TEXT NOT NULL,
  image_storage_path TEXT DEFAULT '',
  detected_disease TEXT NOT NULL,
  confidence_level TEXT NOT NULL DEFAULT 'medium' CHECK (confidence_level IN ('high', 'medium', 'low', 'uncertain')),
  is_uncertain BOOLEAN NOT NULL DEFAULT FALSE,
  symptoms TEXT[] DEFAULT '{}',
  severity TEXT NOT NULL DEFAULT 'unknown',
  treatment TEXT DEFAULT '',
  prevention TEXT DEFAULT '',
  raw_analysis_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_scans_user ON public.crop_scans(user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. notifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'advisory',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  action_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

-- ---------------------------------------------------------------------------
-- 9. community_posts & community_likes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_location TEXT DEFAULT '',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  crop_tag TEXT DEFAULT 'General',
  image_url TEXT DEFAULT '',
  image_storage_path TEXT DEFAULT '',
  likes_count INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_created ON public.community_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_tag ON public.community_posts(crop_tag, created_at DESC);

DROP TRIGGER IF EXISTS trg_community_posts_updated_at ON public.community_posts;
CREATE TRIGGER trg_community_posts_updated_at
  BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.community_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(post_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 10. community_comments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments(post_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- 11. chat_history
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL DEFAULT 'default',
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  message TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'hi',
  input_mode TEXT NOT NULL DEFAULT 'text' CHECK (input_mode IN ('text', 'voice')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_history_user_session ON public.chat_history(user_id, session_id, created_at ASC);

-- ============================================================================
-- ROW LEVEL SECURITY — enable on every table
-- ============================================================================
ALTER TABLE public.users_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crop_health_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mandi_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farming_recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crop_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_history ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- users_profiles: own profile only
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users read own profile" ON public.users_profiles;
CREATE POLICY "Users read own profile" ON public.users_profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users insert own profile" ON public.users_profiles;
CREATE POLICY "Users insert own profile" ON public.users_profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users update own profile" ON public.users_profiles;
CREATE POLICY "Users update own profile" ON public.users_profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- crops: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own crops" ON public.crops;
CREATE POLICY "Users select own crops" ON public.crops
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own crops" ON public.crops;
CREATE POLICY "Users insert own crops" ON public.crops
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own crops" ON public.crops;
CREATE POLICY "Users update own crops" ON public.crops
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own crops" ON public.crops;
CREATE POLICY "Users delete own crops" ON public.crops
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- crop_health_records: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own health records" ON public.crop_health_records;
CREATE POLICY "Users select own health records" ON public.crop_health_records
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own health records" ON public.crop_health_records;
CREATE POLICY "Users insert own health records" ON public.crop_health_records
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own health records" ON public.crop_health_records;
CREATE POLICY "Users update own health records" ON public.crop_health_records
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own health records" ON public.crop_health_records;
CREATE POLICY "Users delete own health records" ON public.crop_health_records
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- weather_data: public read, signed-in users log lookups
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read weather data" ON public.weather_data;
CREATE POLICY "Public read weather data" ON public.weather_data
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated insert weather data" ON public.weather_data;
CREATE POLICY "Authenticated insert weather data" ON public.weather_data
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- ---------------------------------------------------------------------------
-- mandi_prices: public read (writes happen via trusted service code)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read mandi prices" ON public.mandi_prices;
CREATE POLICY "Public read mandi prices" ON public.mandi_prices
  FOR SELECT TO anon, authenticated USING (true);

-- ---------------------------------------------------------------------------
-- farming_recommendations: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own recommendations" ON public.farming_recommendations;
CREATE POLICY "Users select own recommendations" ON public.farming_recommendations
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own recommendations" ON public.farming_recommendations;
CREATE POLICY "Users insert own recommendations" ON public.farming_recommendations
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own recommendations" ON public.farming_recommendations;
CREATE POLICY "Users update own recommendations" ON public.farming_recommendations
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own recommendations" ON public.farming_recommendations;
CREATE POLICY "Users delete own recommendations" ON public.farming_recommendations
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- crop_scans: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own crop scans" ON public.crop_scans;
CREATE POLICY "Users select own crop scans" ON public.crop_scans
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own crop scans" ON public.crop_scans;
CREATE POLICY "Users insert own crop scans" ON public.crop_scans
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own crop scans" ON public.crop_scans;
CREATE POLICY "Users update own crop scans" ON public.crop_scans
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own crop scans" ON public.crop_scans;
CREATE POLICY "Users delete own crop scans" ON public.crop_scans
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- notifications: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own notifications" ON public.notifications;
CREATE POLICY "Users select own notifications" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own notifications" ON public.notifications;
CREATE POLICY "Users insert own notifications" ON public.notifications
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;
CREATE POLICY "Users delete own notifications" ON public.notifications
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- community_posts: public read, author-scoped writes
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read community posts" ON public.community_posts;
CREATE POLICY "Public read community posts" ON public.community_posts
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated create community posts" ON public.community_posts;
CREATE POLICY "Authenticated create community posts" ON public.community_posts
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Author update community posts" ON public.community_posts;
CREATE POLICY "Author update community posts" ON public.community_posts
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Author delete community posts" ON public.community_posts;
CREATE POLICY "Author delete community posts" ON public.community_posts
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- community_likes: public read, user manages own likes
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read likes" ON public.community_likes;
CREATE POLICY "Public read likes" ON public.community_likes
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Users insert own likes" ON public.community_likes;
CREATE POLICY "Users insert own likes" ON public.community_likes
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own likes" ON public.community_likes;
CREATE POLICY "Users update own likes" ON public.community_likes
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own likes" ON public.community_likes;
CREATE POLICY "Users delete own likes" ON public.community_likes
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- community_comments: public read, author-scoped writes
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Public read comments" ON public.community_comments;
CREATE POLICY "Public read comments" ON public.community_comments
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated create comments" ON public.community_comments;
CREATE POLICY "Authenticated create comments" ON public.community_comments
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Author delete comments" ON public.community_comments;
CREATE POLICY "Author delete comments" ON public.community_comments
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- chat_history: private per user (per-verb policies)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users select own chat history" ON public.chat_history;
CREATE POLICY "Users select own chat history" ON public.chat_history
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own chat history" ON public.chat_history;
CREATE POLICY "Users insert own chat history" ON public.chat_history
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own chat history" ON public.chat_history;
CREATE POLICY "Users update own chat history" ON public.chat_history
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own chat history" ON public.chat_history;
CREATE POLICY "Users delete own chat history" ON public.chat_history
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- ============================================================================
-- GRANTS — the Data API fails with permission-denied without these
-- ============================================================================
GRANT SELECT, INSERT, UPDATE ON public.users_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crops TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crop_health_records TO authenticated;
GRANT SELECT ON public.weather_data TO anon, authenticated;
GRANT INSERT ON public.weather_data TO authenticated;
GRANT SELECT ON public.mandi_prices TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.farming_recommendations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crop_scans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT ON public.community_posts TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.community_posts TO authenticated;
GRANT SELECT ON public.community_likes TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.community_likes TO authenticated;
GRANT SELECT ON public.community_comments TO anon, authenticated;
GRANT INSERT, DELETE ON public.community_comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_history TO authenticated;

-- Trusted server-side code (uses the service role key) gets full access
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

-- ============================================================================
-- SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('crop-scans', 'crop-scans', false),
       ('community-images', 'community-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users upload own crop scans" ON storage.objects;
CREATE POLICY "Users upload own crop scans" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'crop-scans' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Users view own crop scans" ON storage.objects;
CREATE POLICY "Users view own crop scans" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'crop-scans' AND auth.uid()::text = (storage.foldername(name))[1]);

DROP POLICY IF EXISTS "Public read community images" ON storage.objects;
CREATE POLICY "Public read community images" ON storage.objects
  FOR SELECT TO anon, authenticated USING (bucket_id = 'community-images');

DROP POLICY IF EXISTS "Authenticated upload community images" ON storage.objects;
CREATE POLICY "Authenticated upload community images" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'community-images' AND auth.uid() IS NOT NULL);