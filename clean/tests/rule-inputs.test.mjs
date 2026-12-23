// A score can only be as right as the question that feeds it. These tests check that what the
// clinician can enter covers what the published criterion says (findings NAV-02 and
// edacs-radiation-options in docs/VERIFICATION.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStore, pack } from './helpers.mjs';
import { evaluateById } from '../src/core/workup.js';
import { FACTS } from '../src/content/facts.js';

const set = (s, obj) => { for (const [k, v] of Object.entries(obj)) if (v !== undefined) s.setFact(k, v); return s; };
const adult = (extra = {}) => set(makeStore(), { 'patient.age': 55, 'patient.sex': 'male', ...extra });

// ---- Ottawa SAH Rule: the criterion is "neck pain or stiffness" (Perry 2013), not stiffness alone.
const sahBase = { 'patient.age': 30, 'exam.acvpu': 'A', 'hx.headache.peak_1h': 'yes', 'sx.focal_weakness': 'no', 'hx.headache.witnessed_loc': 'no',
  'hx.headache.exertion': 'no', 'hx.headache.thunderclap': 'no', 'exam.limited_neck_flexion': 'no' };
const sah = (extra) => evaluateById(adult({ ...sahBase, ...extra }), 'ottawa_sah');

test('Ottawa SAH Rule: neck pain without stiffness is a positive criterion (NAV-02)', () => {
  const r = sah({ 'sx.neck_stiffness': 'no', 'sx.neck_pain': 'yes' });
  assert.equal(r.complete, true);
  assert.match(r.result.label, /positive/);
});

test('Ottawa SAH Rule: neck pain is asked before the rule can be negative', () => {
  let r = sah({ 'sx.neck_stiffness': 'no' });
  assert.equal(r.complete, false);
  assert.deepEqual(r.missing, ['sx.neck_pain']);
  r = sah({ 'sx.neck_stiffness': 'no', 'sx.neck_pain': 'no' });
  assert.equal(r.complete, true); assert.equal(r.result.label, 'negative');
  r = sah({ 'sx.neck_stiffness': 'yes' });
  assert.match(r.result.label, /positive/, 'stiffness alone is still positive, without asking about pain');
});

test('the neck pain question exists in English and Arabic', () => {
  const f = FACTS['sx.neck_pain'];
  assert.ok(f, 'sx.neck_pain is a known fact');
  assert.equal(f.type, 'yesno');
  assert.match(f.prompt.en, /neck pain/i);
  assert.match(f.prompt.ar, /الرقبة/);
});

// ---- EDACS: "Radiates to arm or shoulder +5" (either side).
const radiation = pack.questions.find((q) => q.fact === 'hx.chest_pain.radiation');
const offered = radiation.options.map((o) => o.v);
const edacsRadiation = (v) => evaluateById(adult({ 'hx.chest_pain.radiation': v }), 'edacs').components.find((c) => /^Radiates/.test(c.label));

test('EDACS: pain to the right arm, both arms or a shoulder can be entered (edacs-radiation-options)', () => {
  for (const v of ['left_arm', 'right_arm', 'both_arms', 'shoulder']) assert.ok(offered.includes(v), `the radiation question offers "${v}"`);
  for (const o of radiation.options) {
    assert.ok(o.en && o.ar && o.doc, `option ${o.v} has English, Arabic and documentation wording`);
  }
});

test('EDACS: every arm or shoulder answer scores 5, back and none score 0', () => {
  for (const v of ['left_arm', 'right_arm', 'both_arms', 'shoulder']) assert.equal(edacsRadiation(v).points, 5, v);
  for (const v of ['back', 'none']) assert.equal(edacsRadiation(v).points, 0, v);
});

test('EDACS scores no radiation answer that the question cannot give', () => {
  // In 2.4.0-beta.1 the score listed right_arm, both_arms and neck_shoulder, none of which could be chosen.
  for (const v of offered) assert.ok([0, 5].includes(edacsRadiation(v).points), v);
  const scored = offered.filter((v) => edacsRadiation(v).points === 5).sort();
  assert.deepEqual(scored, ['both_arms', 'jaw', 'left_arm', 'right_arm', 'shoulder']);
});

test('open decision EDACS-JAW: jaw / neck radiation scores 5 although the published item names arm or shoulder only', () => {
  // Pinned as it is today. Change only with the consultant's decision (docs/CONSULTANT_DECISIONS.md).
  assert.equal(edacsRadiation('jaw').points, 5);
});
