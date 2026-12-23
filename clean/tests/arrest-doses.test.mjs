// Cardiac arrest drugs, dose by dose. The algorithm the app cites gives adult amiodarone twice
// ("First dose: 300 mg bolus. Second dose: 150 mg."); in 2.4.0-beta.1 resuscitation mode kept
// offering 150 mg for a third, fourth and fifth dose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrestDose, arrestMaxDoses } from '../src/core/meds.js';

const adult = { age: 40, child: false, weight: 70 };
const child = (weight) => ({ age: 8, child: true, weight });

test('adult amiodarone in cardiac arrest: 300 mg, then 150 mg, then no more', () => {
  assert.equal(arrestDose('amiodarone', adult, 1).amount, 300);
  assert.equal(arrestDose('amiodarone', adult, 2).amount, 150);
  for (const n of [3, 4, 5]) {
    const r = arrestDose('amiodarone', adult, n);
    assert.equal(r.ok, false, `dose ${n} must not be offered`);
    assert.equal(r.limitReached, true);
    assert.match(r.reason, /Maximum 2 doses/);
  }
  assert.equal(arrestMaxDoses('amiodarone', false), 2);
});

test('paediatric amiodarone: 5 mg/kg up to three doses, as before', () => {
  assert.equal(arrestDose('amiodarone', child(40), 1).amount, 200);
  assert.equal(arrestDose('amiodarone', child(40), 2).amount, 150);
  assert.equal(arrestDose('amiodarone', child(40), 3).amount, 150);
  assert.equal(arrestDose('amiodarone', child(20), 3).amount, 100);
  assert.equal(arrestDose('amiodarone', child(40), 4).ok, false);
  assert.equal(arrestMaxDoses('amiodarone', true), 3);
});

test('epinephrine repeats without a stated number of doses', () => {
  for (const n of [1, 2, 6, 12]) assert.equal(arrestDose('epinephrine', adult, n).amount, 1);
  assert.equal(arrestDose('epinephrine', child(10), 7).amount, 0.1);
  assert.equal(arrestMaxDoses('epinephrine', false), null);
});

test('adult lidocaine: 1–1.5 mg/kg, then 0.5–0.75 mg/kg', () => {
  assert.match(arrestDose('lidocaine', adult, 1).text, /^70–105 mg/);
  assert.match(arrestDose('lidocaine', adult, 2).text, /^35–52\.5 mg/);
});

test('open decision MED-02: a third adult lidocaine dose is still offered', () => {
  // The cited algorithm lists a first and a second dose; other guidelines allow repeats up to
  // 3 mg/kg in total. Until the consultant decides, behaviour is unchanged and pinned here so
  // that changing it is deliberate (docs/CONSULTANT_DECISIONS.md, MED-02).
  assert.equal(arrestDose('lidocaine', adult, 3).ok, true);
  assert.equal(arrestMaxDoses('lidocaine', false), null);
});

test('without adult or child chosen no arrest dose is shown', () => {
  assert.equal(arrestDose('epinephrine', { age: undefined, child: null, weight: 70 }, 1).ok, false);
});
