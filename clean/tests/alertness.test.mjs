// "Is the patient alert?" decides three things. Each test names the finding it closes
// (docs/VERIFICATION.md) and the source wording it follows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from './helpers.mjs';
import { evaluateById } from '../src/core/workup.js';
import { deriveAlerts } from '../src/core/alerts.js';

const set = (s, obj) => { for (const [k, v] of Object.entries(obj)) if (v !== undefined) s.setFact(k, v); return s; };
const adult = (extra = {}) => set(makeStore(), { 'patient.age': 55, 'patient.sex': 'male', ...extra });
const gcs = (e, v, m) => ({ 'gcs.e': e, 'gcs.v': v, 'gcs.m': m });

// Every NEWS2 parameter in its 0-point band except consciousness.
const news2Normal = { 'vitals.rr': 16, 'vitals.spo2': 98, 'pmh.chronic_lung_disease': 'no', 'vitals.o2device': 'room_air', 'vitals.sbp': 120, 'vitals.hr': 80, 'vitals.temp': 37 };
const news2 = (extra) => evaluateById(adult({ ...news2Normal, ...extra }), 'news2');
const consciousnessPoints = (r) => r.components.find((c) => c.label === 'Consciousness').points;

test('NEWS2: not alert when either the GCS or the ACVPU record says so (F2)', () => {
  // NEWS2 chart: "Alert" scores 0; C, V, P and U all score 3.
  let r = news2({ ...gcs(2, 2, 5), 'exam.acvpu': 'A' }); // GCS 9, but ACVPU was ticked "Alert"
  assert.equal(consciousnessPoints(r), 3, 'a GCS of 9 is not alert whatever ACVPU says');
  assert.equal(r.total, 3); assert.match(r.result.label, /single parameter scores 3/);
  r = news2({ ...gcs(4, 5, 6), 'exam.acvpu': 'C' }); // ACVPU says new confusion
  assert.equal(consciousnessPoints(r), 3, 'new confusion scores 3 even if a GCS of 15 was entered');
  for (const level of ['C', 'V', 'P', 'U']) assert.equal(consciousnessPoints(news2({ 'exam.acvpu': level })), 3, level);
});

test('NEWS2 and qSOFA: new confusion recorded in the neurological examination counts (F3)', () => {
  assert.equal(consciousnessPoints(news2({ 'exam.new_confusion': 'yes' })), 3);
  assert.equal(consciousnessPoints(news2({ 'exam.new_confusion': 'yes', 'exam.acvpu': 'A' })), 3);
  const q = evaluateById(adult({ 'vitals.rr': 16, 'vitals.sbp': 120, 'exam.new_confusion': 'yes' }), 'qsofa');
  assert.equal(q.total, 1);
});

test('qSOFA: any GCS below 15 is altered mentation, even with ACVPU "Alert" (F2)', () => {
  // Sepsis-3: "a Glasgow Coma Score < 15".
  const q = evaluateById(adult({ 'vitals.rr': 16, 'vitals.sbp': 120, ...gcs(4, 4, 6), 'exam.acvpu': 'A' }), 'qsofa');
  assert.equal(q.total, 1);
});

test('an alert patient still scores 0, and nothing recorded still asks', () => {
  assert.equal(consciousnessPoints(news2({ 'exam.acvpu': 'A' })), 0);
  assert.equal(consciousnessPoints(news2(gcs(4, 5, 6))), 0);
  assert.equal(consciousnessPoints(news2({ ...gcs(4, 5, 6), 'exam.acvpu': 'A', 'exam.new_confusion': 'no' })), 0);
  const r = news2({});
  assert.equal(r.complete, false); assert.deepEqual(r.missing, ['exam.acvpu']);
});

const sahNegative = { 'patient.age': 30, 'hx.headache.peak_1h': 'yes', 'sx.focal_weakness': 'no', 'sx.neck_stiffness': 'no', 'sx.neck_pain': 'no', 'hx.headache.witnessed_loc': 'no',
  'hx.headache.exertion': 'no', 'hx.headache.thunderclap': 'no', 'exam.limited_neck_flexion': 'no' };
const sah = (extra) => evaluateById(adult({ ...sahNegative, ...extra }), 'ottawa_sah');

test('Ottawa SAH Rule never returns "negative" for a patient who is not alert (NAV-01)', () => {
  // Perry 2013: the rule was studied in alert patients with normal neurological examination findings.
  for (const drowsy of [gcs(3, 4, 6), { 'exam.acvpu': 'V' }, { 'exam.acvpu': 'C' }, { ...gcs(3, 4, 6), 'exam.acvpu': 'A' }]) {
    const r = sah(drowsy);
    assert.equal(r.applicable, false, JSON.stringify(drowsy));
    assert.equal(r.complete, false);
    assert.match(r.reason, /not alert/);
  }
});

test('Ottawa SAH Rule asks about alertness before it can be negative, and works as before once alert', () => {
  let r = sah({});
  assert.equal(r.complete, false); assert.deepEqual(r.missing, ['exam.acvpu']);
  r = sah({ 'exam.acvpu': 'A' });
  assert.equal(r.complete, true); assert.equal(r.result.label, 'negative');
  r = sah(gcs(4, 5, 6));
  assert.equal(r.complete, true); assert.equal(r.result.label, 'negative');
  r = sah({ 'exam.acvpu': 'A', 'patient.age': 45 });
  assert.match(r.result.label, /positive/);
});

const headInjury = { 'patient.age': 30, 'hx.altered_mental_status.head_injury': 'yes', 'meds.anticoagulant': 'no', 'exam.gcs_below15_2h': 'no', 'exam.skull_fracture_open': 'no',
  'exam.basal_skull_signs': 'no', 'sx.vomiting_2plus': 'no', 'hx.amnesia_30min': 'no', 'hx.dangerous_mechanism': 'no' };

test('Canadian CT Head Rule never clears a patient whose recorded GCS is below 15 (NAV-06)', () => {
  // Stiell 2001: failure to reach a GCS of 15 within 2 hours is a high-risk factor.
  for (const g of [gcs(4, 4, 6), gcs(3, 4, 6)]) {
    const r = evaluateById(adult({ ...headInjury, ...g }), 'ct_head');
    assert.equal(r.complete, true);
    assert.doesNotMatch(r.result.label, /not required/);
    assert.match(r.result.label, /GCS/);
    assert.notEqual(r.result.level, 'ok');
  }
  const cleared = evaluateById(adult({ ...headInjury, ...gcs(4, 5, 6) }), 'ct_head');
  assert.equal(cleared.result.label, 'CT not required by the rule');
});

test('low MAP is judged on the calculated value, not the rounded one (NAV-16)', () => {
  const ids = (sbp, dbp) => deriveAlerts({ 'patient.age': 55, 'vitals.sbp': sbp, 'vitals.dbp': dbp }).map((a) => a.id);
  assert.ok(ids(94, 50).includes('low-map'), '94/50 is a MAP of 64.7');
  assert.ok(ids(92, 51).includes('low-map'), '92/51 is a MAP of 64.7');
  assert.ok(ids(91, 51).includes('low-map'), '91/51 is a MAP of 64.3');
  assert.ok(!ids(95, 50).includes('low-map'), '95/50 is a MAP of exactly 65');
  const text = deriveAlerts({ 'patient.age': 55, 'vitals.sbp': 94, 'vitals.dbp': 50 }).find((a) => a.id === 'low-map').text;
  assert.match(text, /64\.7 mmHg \(below 65\)/, 'the text must not read "65 mmHg (below 65)"');
});
