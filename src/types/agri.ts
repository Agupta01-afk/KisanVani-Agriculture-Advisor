export type Language = 'hi' | 'en';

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

export interface LiveWeatherPayload {
  locationName: string;
  region: string;
  latitude: number;
  longitude: number;
  current: {
    tempC: number;
    apparentTempC: number;
    humidityPct: number;
    windSpeedKmh: number;
    rainProbabilityPct: number;
    precipitationMm: number;
    uvIndexMaxToday: number | null;
    soilMoisturePct: number | null;
    conditionCode: number;
    conditionLabelEn: string;
    conditionLabelHi: string;
    icon: string;
  };
  forecast: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    rainProbabilityPct: number;
    precipitationMm: number;
    windMaxKmh: number;
    uvIndexMax: number | null;
    conditionCode: number;
    conditionLabelEn: string;
    conditionLabelHi: string;
    icon: string;
  }>;
  advisoriesHi: string[];
  advisoriesEn: string[];
  fetchedAt: string;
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

export interface MandiPriceRecord {
  commodity: string;
  variety: string;
  state: string;
  district: string;
  marketName: string;
  minPrice: number | null;
  maxPrice: number | null;
  modalPrice: number | null;
  unit: string;
  arrivalDate: string;
  source: string;
}

export interface MandiResponse {
  available: boolean;
  reason?: string;
  messageEn: string;
  messageHi: string;
  records: MandiPriceRecord[];
}

export interface CropRecord {
  id: string;
  crop_name: string;
  variety: string;
  season: string;
  soil_type: string;
  area_acres: number;
  growth_stage: string;
  soil_moisture_pct: number | null;
  sowing_date: string | null;
  status: string;
  notes: string;
  created_at: string;
}

export interface HealthRecord {
  id: string;
  crop_id: string;
  crop_name?: string;
  health_status: 'healthy' | 'attention' | 'critical';
  soil_moisture_pct: number | null;
  observations: string;
  symptoms: string;
  action_taken: string;
  recorded_at: string;
}

export interface CropScanRecord {
  id: string;
  crop_name: string;
  image_url: string;
  detected_disease: string;
  confidence_level: string;
  is_uncertain: boolean;
  symptoms: string[];
  severity: string;
  treatment: string;
  prevention: string;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  action_url: string;
  created_at: string;
}

export interface CommunityPost {
  id: string;
  user_id: string;
  author_name: string;
  author_location: string;
  title: string;
  content: string;
  crop_tag: string;
  image_url: string;
  likes_count: number;
  comments_count: number;
  liked_by_me?: boolean;
  created_at: string;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  user_id: string;
  author_name: string;
  content: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  message: string;
  input_mode?: 'text' | 'voice';
  created_at?: string;
}
