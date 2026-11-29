import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWeatherFarmingAdvisory,
  isSafeImageUrl,
  isValidEmail,
  mapWmoWeatherCode,
  safeJsonParse,
  searchCropKnowledge,
  searchDiseaseKnowledge,
  validatePasswordStrength,
  validatePositiveAcres,
  validateSoilPh,
} from './agriLogic';

test('email and password validation rejects invalid input and accepts valid input', () => {
  assert.equal(isValidEmail('farmer@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail(''), false);

  assert.equal(validatePasswordStrength('12345').valid, false);
  assert.equal(validatePasswordStrength('kisan123').valid, true);
});

test('soil pH and acres validation enforce agronomic bounds', () => {
  assert.equal(validateSoilPh(''), null);
  assert.equal(validateSoilPh(null), null);
  assert.equal(validateSoilPh(6.84), 6.8);
  assert.throws(() => validateSoilPh(1.5));
  assert.throws(() => validateSoilPh(12));

  assert.equal(validatePositiveAcres('2.5'), 2.5);
  assert.throws(() => validatePositiveAcres(0));
  assert.throws(() => validatePositiveAcres(-3));
});

test('isSafeImageUrl blocks javascript: and data: XSS URLs while allowing safe URLs', () => {
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeImageUrl('/api/uploads/community-images/photo.jpg'), true);
  assert.equal(isSafeImageUrl('https://example.supabase.co/storage/v1/object/public/img.png'), true);
});

test('weather WMO mapper and farming advisory engine generate accurate tips', () => {
  const rain = mapWmoWeatherCode(63);
  assert.equal(rain.icon, 'rain');
  assert.equal(rain.labelEn, 'Rain / Showers');

  const tipsHi = buildWeatherFarmingAdvisory(
    { tempC: 28, humidityPct: 85, windSpeedKmh: 22, rainProbPct: 75 },
    'hi'
  );
  assert.ok(tipsHi.some((t) => t.includes('बारिश')));
  assert.ok(tipsHi.some((t) => t.includes('हवा')));
  assert.ok(tipsHi.some((t) => t.includes('फफूंद')));

  const tipsEn = buildWeatherFarmingAdvisory(
    { tempC: 36, humidityPct: 35, windSpeedKmh: 8, rainProbPct: 10 },
    'en'
  );
  assert.ok(tipsEn.some((t) => t.includes('High daytime heat')));
});

test('bilingual crop and disease knowledge search finds Hindi and English entries', () => {
  assert.ok(searchCropKnowledge('गेहूं').some((c) => c.id === 'wheat'));
  assert.ok(searchCropKnowledge('onion').some((c) => c.id === 'onion'));
  assert.ok(searchDiseaseKnowledge('रतुआ').some((d) => d.id === 'yellow-rust'));
  assert.ok(searchDiseaseKnowledge('blight').some((d) => d.id === 'late-blight'));
});

test('safeJsonParse strips markdown fences and falls back cleanly', () => {
  const parsed = safeJsonParse<{ ok: boolean }>('```json\n{"ok":true}\n```', { ok: false });
  assert.equal(parsed.ok, true);
  const bad = safeJsonParse<{ ok: boolean }>('not json', { ok: false });
  assert.equal(bad.ok, false);
});
