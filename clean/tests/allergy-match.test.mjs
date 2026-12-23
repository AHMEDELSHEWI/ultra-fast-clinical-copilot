// A documented allergy raises a CRITICAL flag only when it names the drug. In 2.4.0-beta.1 the
// match was a substring test, and the three-letter synonyms "epi" and "asa" matched inside other
// words: an allergy to cefepime blocked epinephrine, "nasal spray" blocked aspirin.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeStore } from './helpers.mjs';
import { DRUG_BY_ID } from '../src/content/drugs.js';
import { medContext, safetyChecks } from '../src/core/meds.js';

function flags(drugId, useId, allergyText) {
  const s = makeStore();
  s.setFact('patient.age', 30); s.setFact('vitals.weight', 70);
  s.setFact('allergy.status', 'yes'); s.setFact('allergy.status.detail', allergyText);
  const drug = DRUG_BY_ID[drugId];
  return safetyChecks(drug, drug.uses.find((u) => u.id === useId), medContext(s), s);
}
const critical = (f) => f.filter((x) => x.level === 'critical').map((x) => x.text);
const caution = (f) => f.filter((x) => x.level === 'caution').map((x) => x.text);

test('an allergy to another drug never blocks epinephrine', () => {
  for (const other of ['cefepime — anaphylaxis', 'carbamazepine rash', 'benzodiazepines', 'reaction after epidural', 'ibuprofen — epistaxis', 'penicillin']) {
    const f = flags('epinephrine', 'anaphylaxis', other);
    assert.deepEqual(critical(f), [], `"${other}" must not match epinephrine`);
    assert.equal(caution(f).length, 1, `"${other}" should still ask the clinician to confirm`);
  }
});

test('an allergy to another drug never blocks aspirin', () => {
  for (const other of ['fluticasone nasal spray', 'basal insulin', 'sulfasalazine', 'rasagiline']) {
    assert.deepEqual(critical(flags('aspirin', 'acs', other)), [], `"${other}" must not match aspirin`);
  }
});

test('an allergy that names the drug is critical, by name or synonym, in English or Arabic', () => {
  for (const named of ['adrenaline', 'Epinephrine', 'allergic to epi', 'EPI: palpitations', 'أدرينالين', 'حساسية من الأدرينالين']) {
    assert.equal(critical(flags('epinephrine', 'anaphylaxis', named)).length, 1, `"${named}" names epinephrine`);
  }
  for (const named of ['aspirin', 'ASA', 'asa - wheeze', 'Aspirin (urticaria)']) {
    assert.equal(critical(flags('aspirin', 'acs', named)).length, 1, `"${named}" names aspirin`);
  }
  assert.equal(critical(flags('amiodarone', 'vf', 'cordarone')).length, 1);
});
