import { getCachedMandiPrices } from '../db.ts';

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
  reason?: 'missing_api_key' | 'upstream_unavailable' | 'no_records';
  messageEn: string;
  messageHi: string;
  records: MandiPriceRecord[];
}

// Official Open Government Data (OGD) Platform India Agmarknet dataset resource ID
const AGMARKNET_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';

export async function fetchLiveMandiPrices(params: {
  crop?: string;
  state?: string;
  district?: string;
}): Promise<MandiResponse> {
  const apiKey = (process.env.DATA_GOV_IN_API_KEY || '').trim();
  const crop = params.crop?.trim() || '';
  const state = params.state?.trim() || '';
  const district = params.district?.trim() || '';

  if (!apiKey) {
    const cached = (await getCachedMandiPrices(crop, state)) as Array<Record<string, unknown>>;
    return {
      available: false,
      reason: 'missing_api_key',
      messageEn:
        'Live Mandi price API is not configured (DATA_GOV_IN_API_KEY is missing in server secrets). We never show simulated or fake mandi prices.',
      messageHi:
        'लाइव मंडी भाव API कॉन्फ़िगर नहीं है (सर्वर में DATA_GOV_IN_API_KEY सेट नहीं है)। हम कभी भी नकली या अनुमानित मंडी भाव नहीं दिखाते।',
      records: cached.map((r) => ({
        commodity: String(r.commodity || ''),
        variety: String(r.variety || ''),
        state: String(r.state || ''),
        district: String(r.district || ''),
        marketName: String(r.market_name || ''),
        minPrice: r.min_price !== null ? Number(r.min_price) : null,
        maxPrice: r.max_price !== null ? Number(r.max_price) : null,
        modalPrice: r.modal_price !== null ? Number(r.modal_price) : null,
        unit: String(r.unit || 'INR/Quintal'),
        arrivalDate: String(r.arrival_date || ''),
        source: String(r.source || 'cached'),
      })),
    };
  }

  try {
    const query = new URLSearchParams({
      'api-key': apiKey,
      format: 'json',
      limit: '25',
    });
    if (crop) query.set('filters[commodity]', crop);
    if (state) query.set('filters[state]', state);
    if (district) query.set('filters[district]', district);

    const url = `https://api.data.gov.in/resource/${AGMARKNET_RESOURCE_ID}?${query.toString()}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(9000) });

    if (!resp.ok) {
      throw new Error(`Agmarknet API responded with status ${resp.status}`);
    }

    const payload = (await resp.json()) as {
      records?: Array<{
        commodity?: string;
        variety?: string;
        state?: string;
        district?: string;
        market?: string;
        min_price?: string | number;
        max_price?: string | number;
        modal_price?: string | number;
        arrival_date?: string;
      }>;
    };

    const rows = payload.records || [];
    if (rows.length === 0) {
      return {
        available: true,
        reason: 'no_records',
        messageEn: 'No live Agmarknet mandi arrivals matched your selected crop/state filter today.',
        messageHi: 'आज चुनी गई फसल या राज्य के लिए Agmarknet पर कोई लाइव मंडी भाव उपलब्ध नहीं मिला।',
        records: [],
      };
    }

    const mapped: MandiPriceRecord[] = rows.map((r) => ({
      commodity: r.commodity || crop || 'Unknown',
      variety: r.variety || 'Standard',
      state: r.state || state || '',
      district: r.district || district || '',
      marketName: r.market || 'APMC Mandi',
      minPrice: r.min_price !== undefined ? Number(r.min_price) : null,
      maxPrice: r.max_price !== undefined ? Number(r.max_price) : null,
      modalPrice: r.modal_price !== undefined ? Number(r.modal_price) : null,
      unit: 'INR/Quintal',
      arrivalDate: r.arrival_date || new Date().toISOString().slice(0, 10),
      source: 'Agmarknet (data.gov.in)',
    }));

    return {
      available: true,
      messageEn: `Live prices loaded from Agmarknet (${mapped.length} markets).`,
      messageHi: `Agmarknet से लाइव मंडी भाव लोड किए गए (${mapped.length} मंडियां)।`,
      records: mapped,
    };
  } catch (err) {
    return {
      available: false,
      reason: 'upstream_unavailable',
      messageEn: `Live Agmarknet Mandi API is currently unavailable (${
        err instanceof Error ? err.message : 'network error'
      }). Please check official eNAM / Agmarknet portals.`,
      messageHi: 'लाइव Agmarknet मंडी API अभी उपलब्ध नहीं है। कृपया आधिकारिक eNAM / Agmarknet पोर्टल देखें।',
      records: [],
    };
  }
}
