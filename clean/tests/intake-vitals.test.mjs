// Vital signs read from a spoken or typed case go through the same plausibility limits as
// typed entry. In 2.4.0-beta.1 they did not: "HR 999" was stored, a Fahrenheit "temp 99" became
// 99 °C, and "troponin T 45 ng/L" became a temperature of 45 °C (finding NAV-21).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pack } from './helpers.mjs';
import { parseIntake } from '../src/core/nlp.js';

const vitals = (text) => Object.fromEntries(Object.entries(parseIntake(text, pack).facts).filter(([k]) => k.startsWith('vitals.')));

test('plausible vital signs in free text are kept', () => {
  assert.deepEqual(vitals('BP 120/80 HR 88 RR 16 SpO2 98% temp 37.2'), { 'vitals.sbp': 120, 'vitals.dbp': 80, 'vitals.hr': 88, 'vitals.rr': 16, 'vitals.spo2': 98, 'vitals.temp': 37.2 });
  assert.deepEqual(vitals('T 38.5'), { 'vitals.temp': 38.5 });
  assert.deepEqual(vitals('temperature 39'), { 'vitals.temp': 39 });
});

test('implausible vital signs in free text are not stored, and the clinician is told', () => {
  const r = parseIntake('BP 400/300, HR 999, RR 99, spo2 150%, temp 99', pack);
  assert.deepEqual(Object.keys(r.facts).filter((k) => k.startsWith('vitals.')), []);
  assert.deepEqual(r.rejected.map((x) => x.key).sort(), ['vitals.dbp', 'vitals.hr', 'vitals.rr', 'vitals.sbp', 'vitals.spo2', 'vitals.temp']);
  assert.match(r.rejected.find((x) => x.key === 'vitals.hr').message, /999 is outside the plausible range/);
  assert.deepEqual(vitals('RR 3, sats 45%'), {});
});

test('a blood pressure is kept or dropped as a pair', () => {
  assert.deepEqual(vitals('BP 400/80'), {});
  assert.deepEqual(parseIntake('BP 400/80', pack).rejected.map((x) => x.key).sort(), ['vitals.dbp', 'vitals.sbp']);
});

test('troponin T is not a temperature', () => {
  assert.deepEqual(vitals('chest pain, troponin T 45 ng/L'), {});
  assert.deepEqual(vitals('hs-troponin T 38'), {});
  assert.deepEqual(vitals('TnT 40'), {});
});

test('nothing rejected means an empty list', () => {
  assert.deepEqual(parseIntake('55M chest pain', pack).rejected, []);
});
