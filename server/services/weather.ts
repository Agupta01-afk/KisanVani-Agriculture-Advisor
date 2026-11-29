import { buildWeatherFarmingAdvisory, mapWmoWeatherCode } from '../agriLogic.ts';
import { logWeatherData } from '../db.ts';

export interface LiveWeatherPayload {
  locationName: string;
  region: string;
  latitude: number;
  longitude: number;
  current: {
    tempC: number;
    humidityPct: number;
    windSpeedKmh: number;
    rainProbabilityPct: number;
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
    conditionCode: number;
    conditionLabelEn: string;
    conditionLabelHi: string;
    icon: string;
  }>;
  advisoriesHi: string[];
  advisoriesEn: string[];
  fetchedAt: string;
}

interface GeoResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}

async function resolveIndianPincode(pincode: string): Promise<GeoResult | null> {
  try {
    const resp = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pincode)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as Array<{
      Status: string;
      PostOffice?: Array<{ Name: string; District: string; State: string }>;
    }>;
    const po = data?.[0]?.PostOffice?.[0];
    if (!po) return null;
    // Geocode district + state via Open-Meteo
    const geo = await geocodePlace(`${po.District}, ${po.State}`);
    if (!geo) return null;
    return {
      ...geo,
      name: `${po.District} (${pincode})`,
      admin1: po.State,
    };
  } catch {
    return null;
  }
}

async function geocodePlace(query: string): Promise<GeoResult | null> {
  const clean = query.trim();
  if (!clean) return null;

  if (/^\d{6}$/.test(clean)) {
    const pinGeo = await resolveIndianPincode(clean);
    if (pinGeo) return pinGeo;
  }

  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    clean
  )}&count=5&language=en&format=json`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!resp.ok) throw new Error('Geocoding service is temporarily unavailable.');
  const json = (await resp.json()) as { results?: GeoResult[] };
  if (!json.results || json.results.length === 0) {
    return null;
  }
  // Prefer Indian locations if query matches
  const indiaMatch = json.results.find((r) => r.country === 'India');
  return indiaMatch || json.results[0];
}

export async function fetchLiveWeather(params: {
  query?: string;
  lat?: number;
  lon?: number;
  userId?: string | null;
}): Promise<LiveWeatherPayload> {
  let latitude = params.lat;
  let longitude = params.lon;
  let locationName = params.query?.trim() || '';
  let region = '';

  if (latitude === undefined || longitude === undefined || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    if (!locationName) {
      throw new Error('Please enter a village, city, district, or 6-digit Indian PIN code.');
    }
    const geo = await geocodePlace(locationName);
    if (!geo) {
      throw new Error(`Could not find location "${locationName}". Try a nearby district or city name.`);
    }
    latitude = geo.latitude;
    longitude = geo.longitude;
    locationName = geo.name;
    region = [geo.admin1, geo.country].filter(Boolean).join(', ');
  } else {
    locationName = locationName || `${latitude.toFixed(2)}°N, ${longitude.toFixed(2)}°E`;
    region = 'GPS Location';
  }

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m` +
    `&hourly=precipitation_probability` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max` +
    `&timezone=auto&forecast_days=7`;

  const resp = await fetch(forecastUrl, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error('Live weather service (Open-Meteo) is temporarily unreachable.');
  }

  const raw = (await resp.json()) as {
    current: {
      temperature_2m: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    hourly?: { precipitation_probability?: number[] };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_sum: number[];
      precipitation_probability_max: number[];
      wind_speed_10m_max: number[];
    };
  };

  const currentInfo = mapWmoWeatherCode(raw.current.weather_code);
  const rainProbNow = raw.hourly?.precipitation_probability?.[0] ?? raw.daily.precipitation_probability_max?.[0] ?? 0;

  const forecast = raw.daily.time.map((date, idx) => {
    const dayInfo = mapWmoWeatherCode(raw.daily.weather_code[idx] ?? 0);
    return {
      date,
      tempMaxC: Math.round(raw.daily.temperature_2m_max[idx]),
      tempMinC: Math.round(raw.daily.temperature_2m_min[idx]),
      rainProbabilityPct: Math.round(raw.daily.precipitation_probability_max[idx] ?? 0),
      precipitationMm: Math.round((raw.daily.precipitation_sum[idx] ?? 0) * 10) / 10,
      windMaxKmh: Math.round(raw.daily.wind_speed_10m_max[idx] ?? 0),
      conditionCode: dayInfo.code,
      conditionLabelEn: dayInfo.labelEn,
      conditionLabelHi: dayInfo.labelHi,
      icon: dayInfo.icon,
    };
  });

  const advisoriesHi = buildWeatherFarmingAdvisory(
    {
      tempC: raw.current.temperature_2m,
      humidityPct: raw.current.relative_humidity_2m,
      windSpeedKmh: raw.current.wind_speed_10m,
      rainProbPct: rainProbNow,
    },
    'hi'
  );
  const advisoriesEn = buildWeatherFarmingAdvisory(
    {
      tempC: raw.current.temperature_2m,
      humidityPct: raw.current.relative_humidity_2m,
      windSpeedKmh: raw.current.wind_speed_10m,
      rainProbPct: rainProbNow,
    },
    'en'
  );

  const fetchedAt = new Date().toISOString();

  await logWeatherData({
    user_id: params.userId || null,
    location_name: locationName,
    latitude,
    longitude,
    current_temp_c: raw.current.temperature_2m,
    humidity_pct: raw.current.relative_humidity_2m,
    wind_speed_kmh: raw.current.wind_speed_10m,
    rain_probability_pct: rainProbNow,
    condition_code: currentInfo.code,
    condition_label: currentInfo.labelEn,
    forecast_json: forecast,
    farming_advisory: advisoriesEn.join(' | '),
  }).catch(() => {});

  return {
    locationName,
    region,
    latitude,
    longitude,
    current: {
      tempC: Math.round(raw.current.temperature_2m * 10) / 10,
      humidityPct: Math.round(raw.current.relative_humidity_2m),
      windSpeedKmh: Math.round(raw.current.wind_speed_10m * 10) / 10,
      rainProbabilityPct: Math.round(rainProbNow),
      conditionCode: currentInfo.code,
      conditionLabelEn: currentInfo.labelEn,
      conditionLabelHi: currentInfo.labelHi,
      icon: currentInfo.icon,
    },
    forecast,
    advisoriesHi,
    advisoriesEn,
    fetchedAt,
  };
}
