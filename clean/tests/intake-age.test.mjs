// The age read from a spoken or typed case decides adult or child: which doses are shown and
// whether adult alert thresholds apply. In 2.4.0-beta.1 an Arabic age in months was read as
// years ("عمره 18 شهر" became 18 years, an adult), and a duration was read as the age
// ("diabetic for 10 years, 55M" became a 10-year-old).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pack, makeStore } from './helpers.mjs';
import { parseIntake } from '../src/core/nlp.js';
import { medContext } from '../src/core/meds.js';

const age = (text) => parseIntake(text, pack).age;

test('an age in months, weeks or days is not read as years', () => {
  assert.equal(age('عمره 18 شهر مع حمى'), 1.5);
  assert.equal(age('طفل عمره 6 أشهر'), 0.5);
  assert.equal(age('طفلة عمرها 9 شهور وعندها قيء'), 0.75);
  assert.equal(age('رضيعة عمرها 3 أسابيع'), 0.06);
  assert.equal(age('رضيع عمره 10 أيام'), 0.03);
  assert.equal(age('18 month old boy with fever'), 1.5);
  assert.equal(age('6-month-old girl, vomiting'), 0.5);
  assert.equal(age('3 weeks old baby'), 0.06);
  assert.equal(age('10 days old, poor feeding'), 0.03);
});

test('an age in years is still read, in every form the app accepted before', () => {
  assert.equal(age('عمرها 3 سنوات'), 3);
  assert.equal(age('عمره 45 سنة ألم في الصدر'), 45);
  assert.equal(age('عمره 18'), 18);
  assert.equal(age('مريض 60 سنة'), 60);
  assert.equal(age('55-year-old male diabetic'), 55);
  assert.equal(age('45 year old man chest pain'), 45);
  assert.equal(age('2 yo girl'), 2);
  assert.equal(age('1.5 years old'), 1.5);
  assert.equal(age('45M chest pain'), 45);
  assert.equal(age('40F with headache'), 40);
  assert.equal(age('58 years, chest pain'), 58);
});

test('a duration is never read as the age', () => {
  assert.equal(age('diabetic for 10 years, 55M with chest pain'), 55);
  assert.equal(age('chest pain, smoker for 20 years, 58 years old'), 58);
  assert.equal(age('MI 3 years ago, 70F dyspnea'), 70);
  assert.equal(age('55M, stent 2 years ago'), 55);
  assert.equal(age('60 year old man, hypertension for 5 years'), 60);
  assert.equal(age('سكري من 10 سنوات عمره 55 سنة ألم في الصدر'), 55);
  assert.equal(age('ضغط منذ 5 سنين، 60 سنة'), 60);
  // No age stated at all: better to ask than to guess.
  assert.equal(age('chest pain for 3 years'), undefined);
  assert.equal(age('headache since 2 years'), undefined);
  assert.equal(age('ألم في الصدر منذ 3 سنوات'), undefined);
  assert.equal(age('18mo male'), undefined);
});

test('a toddler dictated in Arabic is dosed as a child', () => {
  const s = makeStore();
  s.setFact('patient.age', age('عمره 18 شهر مع حمى'));
  assert.equal(medContext(s).child, true);
});
