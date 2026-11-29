-- ============================================================================
-- KisanVani / AGRI-ADVISOR — Production Supabase PostgreSQL Schema & RLS
-- Run this script in your Supabase Project SQL Editor (Dashboard -> SQL Editor)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 1. users_profiles
-- ----------------------------------------------------------------------------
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

CREATE TRIGGER trg_users_profiles_updated_at
  BEFORE UPDATE ON public.users_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. crops
-- ----------------------------------------------------------------------------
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

CREATE TRIGGER trg_crops_updated_at
  BEFORE UPDATE ON public.crops
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. crop_health_records
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. weather_data
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 5. mandi_prices
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 6. farming_recommendations
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 7. crop_scans
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 8. notifications
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 9. community_posts & community_likes
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 10. community_comments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post ON public.community_comments(post_id, created_at ASC);

-- ----------------------------------------------------------------------------
-- 11. chat_history
-- ----------------------------------------------------------------------------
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
-- ROW LEVEL SECURITY (RLS) POLICIES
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

-- users_profiles: users can read/insert/update only their own profile
CREATE POLICY "Users read own profile" ON public.users_profiles
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users insert own profile" ON public.users_profiles
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users update own profile" ON public.users_profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- crops: private per user
CREATE POLICY "Users manage own crops" ON public.crops
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- crop_health_records: private per user
CREATE POLICY "Users manage own health records" ON public.crop_health_records
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- weather_data: public read, authenticated write
CREATE POLICY "Public read weather data" ON public.weather_data
  FOR SELECT USING (true);
CREATE POLICY "Authenticated insert weather data" ON public.weather_data
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- mandi_prices: public read, service-role / authenticated insert
CREATE POLICY "Public read mandi prices" ON public.mandi_prices
  FOR SELECT USING (true);

-- farming_recommendations: private per user
CREATE POLICY "Users manage own recommendations" ON public.farming_recommendations
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- crop_scans: private per user
CREATE POLICY "Users manage own crop scans" ON public.crop_scans
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- notifications: private per user
CREATE POLICY "Users manage own notifications" ON public.notifications
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- community_posts: public read, authenticated insert, author update/delete
CREATE POLICY "Public read community posts" ON public.community_posts
  FOR SELECT USING (true);
CREATE POLICY "Authenticated create community posts" ON public.community_posts
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Author update community posts" ON public.community_posts
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Author delete community posts" ON public.community_posts
  FOR DELETE USING (auth.uid() = user_id);

-- community_likes: public read, authenticated user manages own likes
CREATE POLICY "Public read likes" ON public.community_likes
  FOR SELECT USING (true);
CREATE POLICY "Authenticated toggle own likes" ON public.community_likes
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- community_comments: public read, authenticated insert, author delete
CREATE POLICY "Public read comments" ON public.community_comments
  FOR SELECT USING (true);
CREATE POLICY "Authenticated create comments" ON public.community_comments
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Author delete comments" ON public.community_comments
  FOR DELETE USING (auth.uid() = user_id);

-- chat_history: private per user
CREATE POLICY "Users manage own chat history" ON public.chat_history
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- SUPABASE STORAGE BUCKETS & POLICIES
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('crop-scans', 'crop-scans', false),
       ('community-images', 'community-images', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users upload own crop scans" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'crop-scans' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users view own crop scans" ON storage.objects
  FOR SELECT USING (bucket_id = 'crop-scans' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Public read community images" ON storage.objects
  FOR SELECT USING (bucket_id = 'community-images');
CREATE POLICY "Authenticated upload community images" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'community-images' AND auth.uid() IS NOT NULL);
