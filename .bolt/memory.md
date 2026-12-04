# Project memory

## Product intent & audience

- **KisanVani Agriculture Advisor** — agriculture advisory website for Indian farmers.
- Pre-existing app with login/registration, mandi (market) rate display, and a weather section; user imports it from their GitHub repo and asks for targeted fixes, not rewrites.
- Weather is a core feature: live conditions, 7-day forecast, location chosen by the farmer.

## Brand personality & voice

- Farmer-friendly, practical; supports bilingual output (English + Hindi advisories confirmed in code).
- UI explicitly states that only real (non-dummy) weather data is shown — treat live-data integrity as a product promise.

## Visual design & UX direction

- Weather section has a green "current conditions" panel with stat tiles; forecast rendered as day cards.
- Location selection supported via place-name search, PIN code, GPS, and voice input.
- Error handling pattern: error banners with an explicit **Retry** button that re-fetches using the last-used location; loading states expected on fetches.

## Decisions, constraints & rationale

- Open-Meteo is the sole weather source (no dummy/fallback data). The user's exact API URL is authoritative; request uses its full parameter set: daily (weather_code, uv_index_max, temp max/min, precipitation_probability_max, wind_speed_10m_max), hourly (temp, humidity, apparent temp, rain, wind, soil_moisture_0_to_1cm, evapotranspiration), current (precipitation, temp, humidity), timezone=auto, past_days=5.
- Server proxies Open-Meteo via `server/services/weather.ts` (geocoding + fetch + payload shaping); frontend consumes a shared weather type in `src/types/agri.ts` and renders in `src/components/WeatherSection.tsx`.
- With `past_days=5`, "today's" UV/forecast lookups must be indexed by date, not last array element (API returns ~12 days).
- Current rain readings come from the matching hour, not always the first hourly entry.
- Small retry on transient network failures exists server-side; UI retry re-fetches with last location.
- Constraint: preserve existing UI, auth, and mandi-rate functionality; minimal, surgical changes only.
- Tech stack: Vite + React; Express backend. Note: a pinned esbuild version once conflicted with Vite 8 — pin was removed; watch for stale pins if install fails again.

## Open questions & assumptions

- Assumed the user's sample coordinates in the API URL are just defaults; real requests use geocoded farmer-selected locations (verified with Nashik, Maharashtra).
- Weather data flows through a small Express API layer — deployment/hosting expectations for the server side are unconfirmed.
- Whether richer fields (soil moisture, evapotranspiration) should eventually feed into crop advisories is unexplored.
- Other (non-weather) pages were not audited; further feature work may require a structure review first.