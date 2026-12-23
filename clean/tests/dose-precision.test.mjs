// A weight-based dose is dose-per-kg × weight. What the clinician reads has to be that number.
// Rounding for display may move it by at most 1%; in release 2.4.0-beta.1 it moved the
// epinephrine dose of an infant under 5 kg by up to 43% and printed 0 mg at 0.4 kg.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRUGS } from '../src/content/drugs.js';
import { calcDose } from '../src/core/meds.js';
import { LIMITS } from '../src/core/vitals.js';

const TOLERANCE = 0.01;
const use = (drugId, useId) => DRUGS.find((d) => d.id === drugId).uses.find((u) => u.id === useId);
const contexts = (u) => (u.pop === 'adult' ? [{ age: 40, child: false }] : u.pop === 'paediatric' ? [{ age: 1, child: true }] : [{ age: 1, child: true }, { age: 40, child: false }]);
const clamp = (v, d) => Math.max(typeof d.min === 'number' ? d.min : -Infinity, Math.min(typeof d.max === 'number' ? d.max : Infinity, v));
const off = (shown, exact) => Math.abs(shown - exact) / exact;
// Every weight the app accepts, in steps of 0.1 kg up to 150 kg.
const WEIGHTS = Array.from({ length: Math.round((150 - LIMITS.weight[0]) * 10) + 1 }, (_, i) => Math.round((LIMITS.weight[0] + i / 10) * 10) / 10);

test('a single weight-based dose is never shown rounded by more than 1%', () => {
  const worst = [];
  for (const d of DRUGS) for (const u of d.uses) {
    if (typeof u.dose?.perKg !== 'number') continue;
    for (const c of contexts(u)) for (const w of WEIGHTS) {
      const r = calcDose(u, { ...c, weight: w });
      assert.equal(r.ok, true, `${d.id}/${u.id} at ${w} kg`);
      const exact = clamp(u.dose.perKg * w, u.dose);
      const shown = Number.parseFloat(r.text.replace(/^At least /, ''));
      if (off(shown, exact) > TOLERANCE) worst.push(`${d.id}/${u.id} at ${w} kg: source gives ${exact} ${u.dose.unit}, shown "${r.text.split(',')[0]}"`);
    }
  }
  assert.deepEqual(worst.slice(0, 5), [], `${worst.length} dose(s) shown wrongly; first five listed`);
});

test('a weight-based dose range is never shown rounded by more than 1%', () => {
  const worst = [];
  for (const d of DRUGS) for (const u of d.uses) {
    if (!u.dose?.perKgRange) continue;
    for (const c of contexts(u)) for (const w of WEIGHTS) {
      const r = calcDose(u, { ...c, weight: w });
      assert.equal(r.ok, true, `${d.id}/${u.id} at ${w} kg`);
      const m = /^([\d.]+)–([\d.]+) /.exec(r.text);
      assert.ok(m, `${d.id}/${u.id}: range not found in "${r.text}"`);
      const cap = (v) => (typeof u.dose.max === 'number' ? Math.min(v, u.dose.max) : v);
      const exact = [cap(u.dose.perKgRange[0] * w), cap(u.dose.perKgRange[1] * w)];
      if (off(Number(m[1]), exact[0]) > TOLERANCE || off(Number(m[2]), exact[1]) > TOLERANCE) worst.push(`${d.id}/${u.id} at ${w} kg: source gives ${exact.join('–')} ${u.dose.unit}, shown "${m[0].trim()}"`);
    }
  }
  assert.deepEqual(worst.slice(0, 5), [], `${worst.length} range(s) shown wrongly; first five listed`);
});

test('the arithmetic line shown with the dose is true', () => {
  const wrong = [];
  for (const d of DRUGS) for (const u of d.uses) {
    if (typeof u.dose?.perKg !== 'number') continue;
    for (const c of contexts(u)) for (const w of WEIGHTS) {
      const r = calcDose(u, { ...c, weight: w });
      const m = / = ([\d.]+) /.exec(r.calc);
      assert.ok(m, `${d.id}/${u.id}: no result in "${r.calc}"`);
      if (off(Number(m[1]), u.dose.perKg * w) > TOLERANCE) wrong.push(`${d.id}/${u.id}: "${r.calc}"`);
    }
  }
  assert.deepEqual(wrong.slice(0, 5), [], `${wrong.length} false equation(s); first five listed`);
});

test('epinephrine 0.01 mg/kg for small infants, worked by hand', () => {
  const epi = use('epinephrine', 'arrest_ped');
  // weight (kg) → 0.01 mg/kg × weight, capped at 1 mg
  const byHand = [[0.4, '0.004 mg'], [0.7, '0.007 mg'], [1.6, '0.016 mg'], [2.5, '0.025 mg'], [3.5, '0.035 mg'], [4.6, '0.046 mg'], [10, '0.1 mg'], [25, '0.25 mg'], [99.9, '0.999 mg'], [120, '1 mg']];
  for (const [w, expected] of byHand) {
    const r = calcDose(epi, { age: 1, child: true, weight: w });
    assert.ok(r.text.startsWith(`${expected} `), `${w} kg: expected ${expected}, shown "${r.text.split(',')[0]}"`);
  }
  assert.match(calcDose(epi, { age: 1, child: true, weight: 2.5 }).calc, /0\.01 mg\/kg × 2\.5 kg = 0\.025 mg/);
});

test('no accepted weight is shown a dose of zero', () => {
  for (const d of DRUGS) for (const u of d.uses) {
    if (typeof u.dose?.perKg !== 'number') continue;
    for (const c of contexts(u)) {
      const r = calcDose(u, { ...c, weight: LIMITS.weight[0] });
      assert.ok(Number.parseFloat(r.text.replace(/^At least /, '')) > 0, `${d.id}/${u.id} at ${LIMITS.weight[0]} kg: "${r.text.split(',')[0]}"`);
      assert.ok(r.amount > 0);
    }
  }
});

test('the arithmetic line shows the weight exactly as entered', () => {
  const epi = use('epinephrine', 'arrest_ped');
  for (const w of [3.45, 12.35, 41.15]) {
    assert.ok(calcDose(epi, { age: 1, child: true, weight: w }).calc.includes(`× ${w} kg`), `${w} kg`);
  }
  assert.ok(calcDose(use('lidocaine', 'vf'), { age: 40, child: false, weight: 72.25 }).calc.includes('× 72.25 kg'));
});
