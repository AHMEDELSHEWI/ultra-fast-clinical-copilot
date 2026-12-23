// REVIEW.md is what the consultant signs. It has to show every number the app acts on,
// and it has to describe the content as it is now, not as it was at the last regeneration.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { evalCondition } from '../src/core/questions.js';

const committed = fs.readFileSync(new URL('../REVIEW.md', import.meta.url), 'utf8');
const review = () => import('../tools/review.mjs');

test('the checklist shows the thresholds it asks the consultant to sign', () => {
  // Each of these rules fires on a number. The number has to be on the page.
  for (const shown of ['vitals.spo2 < 94', 'score.wells_pe.total > 4', 'score.wells_dvt.total < 2', 'vitals.hr < 50']) {
    assert.ok(committed.includes(shown), `REVIEW.md does not show "${shown}"`);
  }
  assert.doesNotMatch(committed, /[a-z_]+\.[a-z0-9_.]+ \?/, 'a condition is printed as "fact ?" with its threshold missing');
});

test('every operator the engine evaluates is written out in words the consultant can check', async () => {
  const { cond } = await review();
  const cases = [
    [{ fact: 'vitals.hr', lt: 50 }, 'vitals.hr < 50', { 'vitals.hr': 49 }, { 'vitals.hr': 50 }],
    [{ fact: 'score.wells_pe.total', gt: 4 }, 'score.wells_pe.total > 4', { 'score.wells_pe.total': 4.5 }, { 'score.wells_pe.total': 4 }],
    [{ fact: 'score.news2.total', gte: 5 }, 'score.news2.total >= 5', { 'score.news2.total': 5 }, { 'score.news2.total': 4 }],
    [{ fact: 'vitals.sbp', lte: 90 }, 'vitals.sbp <= 90', { 'vitals.sbp': 90 }, { 'vitals.sbp': 91 }],
    [{ fact: 'patient.sex', eq: 'female' }, 'patient.sex = female', { 'patient.sex': 'female' }, { 'patient.sex': 'male' }],
    [{ fact: 'score.perc.label', neq: 'negative' }, 'score.perc.label != negative', { 'score.perc.label': 'positive' }, { 'score.perc.label': 'negative' }],
    [{ fact: 'dx.consider.acs', exists: true }, 'dx.consider.acs is recorded', { 'dx.consider.acs': 'yes' }, {}],
    [{ fact: 'dx.consider.acs', exists: false }, 'dx.consider.acs is not recorded', {}, { 'dx.consider.acs': 'yes' }],
    [{ fact: 'exam.acvpu', in: ['V', 'P', 'U'] }, 'exam.acvpu is one of V, P, U', { 'exam.acvpu': 'P' }, { 'exam.acvpu': 'A' }],
  ];
  for (const [c, text, whenTrue, whenFalse] of cases) {
    assert.equal(cond(c), text);
    // The engine really does evaluate this operator this way, so the words describe the behaviour.
    assert.equal(evalCondition(c, whenTrue), true, `${text} should hold for ${JSON.stringify(whenTrue)}`);
    assert.equal(evalCondition(c, whenFalse), false, `${text} should not hold for ${JSON.stringify(whenFalse)}`);
  }
  assert.equal(cond(undefined), 'always');
  assert.equal(cond({ all: [{ fact: 'a.b', gte: 2 }, { fact: 'c.d', lt: 3 }] }), 'a.b >= 2 AND c.d < 3');
  assert.equal(cond({ any: [{ fact: 'a.b', gte: 2 }, { fact: 'c.d', exists: true }] }), '(a.b >= 2 OR c.d is recorded)');
});

test('a condition the checklist cannot write out stops the build instead of printing "?"', async () => {
  const { cond } = await review();
  assert.throws(() => cond({ fact: 'vitals.hr', between: [40, 50] }), /cannot be written out/);
});

test('REVIEW.md describes the content as it is now', async () => {
  const { renderReview } = await review();
  assert.equal(committed, renderReview(), 'REVIEW.md is out of date: run `npm run review` and commit the result');
});
