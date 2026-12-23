// Offline natural-language intake (English + Arabic). Deterministic pattern extraction — no cloud AI.
// Output is a PROPOSAL: nothing is written to the case until the clinician confirms it.

import { validateVital } from './vitals.js';

const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
const normalise = (t) => String(t ?? '').replace(/[٠-٩]/g, (d) => AR_DIGITS[d]).replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isArabic = (s) => /[؀-ۿ]/.test(s);

/** Is the match at `idx` negated by a nearby preceding word ("no", "denies", "without", "لا", "بدون", "ينفي")? */
function negatedAt(text, idx) {
  const before = text.slice(Math.max(0, idx - 28), idx).toLowerCase();
  return /\b(no|not|denies|denied|without|negative for|non-?)\s*(?:\w+\s*){0,2}$/.test(before) || /(لا يوجد|لا|بدون|ينفي|ليس لديه|ليس)\s*\S*\s*$/.test(before);
}

function find(text, patterns) {
  for (const p of patterns) {
    const re = typeof p === 'string' ? (isArabic(p) ? new RegExp(esc(p)) : new RegExp(`\\b${esc(p)}\\b`, 'i')) : p;
    const m = re.exec(text);
    if (m) return { index: m.index, match: m[0], groups: m };
  }
  return null;
}

const YESNO = [
  ['pmh.diabetes', ['diabetic', 'diabetes', 'dm', 't2dm', 't1dm', 'iddm', 'niddm', 'سكري', 'السكر']],
  ['pmh.hypertension', ['hypertensive', 'hypertension', 'htn', 'ارتفاع ضغط', 'ضغط مرتفع', 'مريض ضغط']],
  ['pmh.hyperlipidaemia', ['hyperlipidaemia', 'hyperlipidemia', 'dyslipidaemia', 'dyslipidemia', 'high cholesterol', 'كوليسترول']],
  ['pmh.cad_known', ['ischaemic heart disease', 'ischemic heart disease', 'ihd', 'cad', 'previous mi', 'prior mi', 'old mi', 'stent', 'pci', 'cabg', 'جلطة قلب سابقة', 'دعامة', 'قسطرة سابقة']],
  ['pmh.heart_failure', ['heart failure', 'chf', 'hfref', 'hfpef', 'فشل قلب', 'ضعف عضلة القلب']],
  ['pmh.chronic_lung_disease', ['copd', 'asthma', 'asthmatic', 'emphysema', 'ild', 'ربو', 'انسداد رئوي']],
  ['pmh.renal_disease', ['ckd', 'chronic kidney disease', 'renal failure', 'dialysis', 'esrd', 'فشل كلوي', 'غسيل كلى']],
  ['pmh.liver_disease', ['cirrhosis', 'chronic liver disease', 'تليف كبد']],
  ['pmh.stroke_tia', ['previous stroke', 'prior stroke', 'old stroke', 'tia', 'سكتة دماغية سابقة', 'جلطة دماغية سابقة']],
  ['pmh.prior_vte', ['previous dvt', 'prior dvt', 'previous pe', 'prior pe', 'history of dvt', 'history of pe']],
  ['pmh.active_cancer', ['active cancer', 'on chemotherapy', 'metastatic', 'سرطان نشط', 'علاج كيماوي']],
  ['meds.anticoagulant', ['warfarin', 'apixaban', 'rivaroxaban', 'dabigatran', 'edoxaban', 'anticoagulant', 'anticoagulated', 'clopidogrel', 'ticagrelor', 'مميع', 'سيولة']],
  ['meds.beta_blocker', ['beta-blocker', 'beta blocker', 'bisoprolol', 'metoprolol', 'atenolol', 'carvedilol', 'propranolol']],
  ['sx.diaphoresis', ['sweating', 'sweaty', 'diaphoretic', 'diaphoresis', 'تعرق', 'عرق']],
  ['sx.nausea', ['nausea', 'nauseated', 'nauseous', 'غثيان']],
  ['sx.syncope', ['syncope', 'fainted', 'passed out', 'collapse', 'collapsed', 'إغماء', 'أغمي']],
  ['sx.fever', ['fever', 'febrile', 'pyrexia', 'حمى', 'سخونة']],
  ['sx.cough', ['cough', 'coughing', 'سعال', 'كحة']],
  ['sx.haemoptysis', ['haemoptysis', 'hemoptysis', 'coughing blood', 'سعال دموي']],
  ['sx.neck_stiffness', ['neck stiffness', 'stiff neck', 'تيبس الرقبة']],
  ['sx.focal_weakness', ['weakness of', 'hemiparesis', 'facial droop', 'slurred speech', 'ضعف في', 'شلل']],
  ['sx.vomiting', ['vomiting', 'vomited', 'vomit', 'emesis', 'قيء', 'استفراغ', 'ترجيع']],
  ['sx.dyspnea', ['shortness of breath', 'short of breath', 'sob', 'breathless', 'dyspnoea', 'dyspnea', 'ضيق تنفس', 'ضيق في التنفس', 'نهجان']],
];
// symptoms that are also complaints: when another complaint is present they become associated symptoms
const COMPLAINT_AS_SYMPTOM = { vomiting: 'sx.vomiting', syncope: 'sx.syncope', fever: 'sx.fever' };

const UNIT = { min: 'min', mins: 'min', minute: 'min', minutes: 'min', m: 'min', hour: 'hour', hours: 'hour', hr: 'hour', hrs: 'hour', h: 'hour', day: 'day', days: 'day', d: 'day', week: 'week', weeks: 'week', wk: 'week', wks: 'week',
  'دقيقة': 'min', 'دقائق': 'min', 'ساعة': 'hour', 'ساعات': 'hour', 'يوم': 'day', 'أيام': 'day', 'ايام': 'day', 'أسبوع': 'week', 'اسبوع': 'week', 'أسابيع': 'week' };

// ---------- age ----------
const AGE_UNIT_YEARS = { month: 1 / 12, week: 1 / 52, day: 1 / 365 };
const smallAge = (n, unit) => Math.max(0.01, Math.round(n * AGE_UNIT_YEARS[unit] * 100) / 100);
const ageInRange = (a) => (a >= 0 && a <= 120 ? a : undefined);
const AR_MONTH = '(?:شهراً|شهرا|شهر|أشهر|اشهر|شهور)';
const AR_WEEK = '(?:أسبوعاً|أسبوعا|اسبوعا|أسبوع|اسبوع|أسابيع|اسابيع)';
const AR_DAY = '(?:يوماً|يوما|يوم|أيام|ايام)';
const AR_YEAR = '(?:سنوات|سنين|سنة|سنه|عاماً|عاما|عام|أعوام|اعوام)';
const AR_AGE = 'عمره?ا?';
const AR_YOUNG = '(?:طفلة|طفل|رضيعة|رضيع|مولودة|مولود)';
const AR_SMALL_AGE = [['month', AR_MONTH], ['week', AR_WEEK], ['day', AR_DAY]]
  .map(([unit, word]) => [unit, new RegExp(`(?:${AR_AGE}|${AR_YOUNG})\\s*(?:${AR_AGE}\\s*)?(\\d{1,3})\\s*${word}`)]);
const AR_STATED_YEARS = new RegExp(`${AR_AGE}\\s*(\\d{1,3}(?:\\.\\d)?)(?!\\s*(?:${AR_MONTH}|${AR_WEEK}|${AR_DAY}))`);
const BARE_YEARS = [/(\d{1,3}(?:\.\d)?)\s*-?\s*(?:years?|yrs?|y)\b/gi, new RegExp(`(\\d{1,3})\\s*${AR_YEAR}`, 'g')];
const DURATION_BEFORE = /\b(for|since|x|past|last|over|after|during|within|in|of|every)\s*(the\s*|about\s*|around\s*|nearly\s*|almost\s*|more than\s*)?$/;
const DURATION_BEFORE_AR = /(منذ|من|لمدة|مدة|قبل|خلال|آخر|اخر)\s*(حوالي\s*|تقريبا\s*)?$/;
const DURATION_AFTER = /^\s*(ago|history|hx|duration|of|back|earlier|before|prior|now)\b/;
const DURATION_AFTER_AR = /^\s*(مضت|الماضية|فاتت)/;

/**
 * Age in years from free text, or undefined when the text does not state one.
 * The age decides adult or child (doses, alert thresholds), so a wrong reading is worse than none:
 *  - months, weeks and days are converted, never read as years ("عمره 18 شهر" is 1.5, not 18);
 *  - wording that states an age wins ("55-year-old", "45M", "aged 60", "عمره 45");
 *  - a bare "N years" counts only when it is not a duration ("for 10 years", "3 years ago", "منذ 5 سنوات").
 */
export function parseAge(text) {
  let m = /(\d{1,3})\s*-?\s*(month|week|day)s?\s*-?\s*old\b/i.exec(text);
  if (m) return smallAge(Number(m[1]), m[2].toLowerCase());
  for (const [unit, re] of AR_SMALL_AGE) { m = re.exec(text); if (m) return smallAge(Number(m[1]), unit); }

  m = /(\d{1,3}(?:\.\d)?)\s*-?\s*(?:years?|yrs?|y)\s*-?\s*old\b/i.exec(text) || /(\d{1,3}(?:\.\d)?)\s*(?:years?|yrs?)\s+of\s+age\b/i.exec(text)
    || /(\d{1,3}(?:\.\d)?)\s*(?:years?|yrs?|y)\/o\b/i.exec(text) || /\b(\d{1,3})\s*(?:yo|y\/o)\b/i.exec(text) || /\baged?\s*:?\s*(\d{1,3})\b/i.exec(text)
    || /\b(\d{1,3})\s?[MF]\b/.exec(text) || AR_STATED_YEARS.exec(text);
  if (m) return ageInRange(Number(m[1]));

  for (const re of BARE_YEARS) {
    for (const hit of text.matchAll(re)) {
      const before = text.slice(Math.max(0, hit.index - 20), hit.index).toLowerCase();
      const after = text.slice(hit.index + hit[0].length, hit.index + hit[0].length + 12).toLowerCase();
      const duration = DURATION_BEFORE.test(before) || DURATION_BEFORE_AR.test(before) || DURATION_AFTER.test(after) || DURATION_AFTER_AR.test(after);
      if (!duration) return ageInRange(Number(hit[1]));
    }
  }
  return undefined;
}

/**
 * @returns {{ age?:number, sex?:'male'|'female', complaints:string[], facts:Record<string, any>, rejected:{key:string, value:any, message:string}[] }}
 */
export function parseIntake(raw, pack) {
  const text = normalise(raw);
  const low = text.toLowerCase();
  const out = { complaints: [], facts: {}, rejected: [] };
  if (!text) return out;

  // ---- age
  const age = parseAge(text);
  if (age !== undefined) out.age = age;

  // ---- sex
  const mf = /\b\d{1,3}\s?([MF])\b/.exec(text);
  if (mf) out.sex = mf[1].toLowerCase() === 'm' ? 'male' : 'female';
  else if (/\b(female|woman|lady|girl)\b/i.test(text) || /(أنثى|امرأة|سيدة|فتاة|بنت|مريضة)/.test(text)) out.sex = 'female';
  else if (/\b(male|man|gentleman|boy)\b/i.test(text) || /(ذكر|رجل|شاب)/.test(text)) out.sex = 'male';

  // ---- complaints from pack synonyms
  for (const c of pack.complaints) {
    const hit = find(text, c.synonyms.filter((s) => s.length > 2 || isArabic(s)));
    if (hit && !negatedAt(text, hit.index)) out.complaints.push({ key: c.key, at: hit.index });
  }
  out.complaints.sort((a, b) => a.at - b.at);
  let complaints = out.complaints.map((x) => x.key);
  if (complaints.length > 1) {
    const primary = complaints[0];
    complaints = complaints.filter((k) => k === primary || !COMPLAINT_AS_SYMPTOM[k]);
  }
  out.complaints = complaints;

  // ---- yes/no facts with negation
  for (const [key, pats] of YESNO) {
    const hit = find(text, pats);
    if (hit) out.facts[key] = negatedAt(text, hit.index) ? 'no' : 'yes';
  }
  const SYMPTOM_OF = { ...COMPLAINT_AS_SYMPTOM, dyspnea: 'sx.dyspnea' };
  for (const k of complaints) { const sx = SYMPTOM_OF[k]; if (sx) delete out.facts[sx]; }
  if (/\b(ex-?smoker|former smoker|quit smoking)\b/i.test(text) || /مدخن سابق/.test(text)) out.facts['social.smoking'] = 'ex';
  else if (/\b(non-?smoker|never smoked|does not smoke)\b/i.test(text) || /(غير مدخن|لا يدخن)/.test(text)) out.facts['social.smoking'] = 'never';
  else if (/\b(smoker|smokes|smoking)\b/i.test(text) || /(مدخن|يدخن)/.test(text)) out.facts['social.smoking'] = 'current';
  if (/\b(nkda|no known (drug )?allerg(y|ies))\b/i.test(text) || /لا توجد حساسية/.test(text)) out.facts['allergy.status'] = 'none';
  const allergic = /\ballergic to ([a-z ]{3,30}?)(?:[,.;]|\band\b|$)/i.exec(text) || /حساسية من ([؀-ۿ ]{2,30})/.exec(text);
  if (allergic && !out.facts['allergy.status']) { out.facts['allergy.status'] = 'yes'; out.facts['allergy.status.detail'] = allergic[1].trim(); }
  if (/\bnot pregnant\b/i.test(text) || /غير حامل/.test(text)) out.facts['preg.status'] = 'no';
  else if (/\bpregnant\b/i.test(text) || /حامل/.test(text)) out.facts['preg.status'] = 'yes';

  // ---- primary complaint details
  const primary = complaints[0];
  const qFor = (role) => pack.questions.find((q) => q.role === role && q.fact.startsWith(`hx.${primary}.`));
  if (primary) {
    const dur = /(?:for|since|x|over the (?:last|past))\s*(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|h|days?|d|weeks?|wks?)\b/i.exec(text)
      || /(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|days?|weeks?)\s*(?:ago|duration|history)/i.exec(text)
      || /منذ\s*(\d+)\s*(دقيقة|دقائق|ساعة|ساعات|يوم|أيام|ايام|أسبوع|اسبوع|أسابيع)/.exec(text);
    const twoAr = /منذ\s*(ساعتين|يومين|أسبوعين)/.exec(text);
    const qd = qFor('duration');
    if (qd && dur) { const u = UNIT[dur[2].toLowerCase()] ?? UNIT[dur[2]]; if (u) out.facts[qd.fact] = { n: Number(dur[1]), unit: u }; }
    else if (qd && twoAr) out.facts[qd.fact] = { n: 2, unit: { 'ساعتين': 'hour', 'يومين': 'day', 'أسبوعين': 'week' }[twoAr[1]] };
    const pain = /\b(\d{1,2})\s*\/\s*10\b/.exec(text);
    const qp = qFor('score');
    if (qp && pain && Number(pain[1]) <= 10) out.facts[qp.fact] = Number(pain[1]);
    for (const role of ['character', 'location', 'radiation', 'onset']) {
      const q = qFor(role);
      if (!q?.options) continue;
      const WORDS = { crushing: ['crushing', 'heavy', 'ساحق', 'ثقل'], pressure: ['pressure', 'tight', 'tightness', 'squeezing', 'ضغط'], sharp: ['sharp', 'stabbing', 'حاد'], pleuritic: ['pleuritic', 'worse on breathing', 'worse with inspiration'], burning: ['burning', 'حرقان'],
        central: ['central', 'retrosternal', 'منتصف الصدر'], epigastric: ['epigastric', 'فم المعدة'], left_arm: ['left arm', 'الذراع الأيسر', 'الكتف الأيسر'], right_arm: ['right arm', 'الذراع الأيمن'], both_arms: ['both arms', 'الذراعين', 'الذراعان'], shoulder: ['shoulder', 'shoulders', 'الكتف', 'الكتفين'], jaw: ['jaw', 'الفك'], back: ['to the back', 'into the back', 'radiating to back', 'الظهر'],
        sudden: ['sudden', 'abrupt', 'مفاجئ'], gradual: ['gradual', 'تدريجي'] };
      for (const o of q.options) {
        const words = WORDS[o.v];
        if (!words) continue;
        const hit = find(text, words);
        if (hit && !negatedAt(text, hit.index)) { out.facts[q.fact] = o.v; break; }
      }
    }
  }

  // ---- vital signs written in the text
  const bp = /\b(?:bp|blood pressure|الضغط)\s*:?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i.exec(text);
  if (bp) { out.facts['vitals.sbp'] = Number(bp[1]); out.facts['vitals.dbp'] = Number(bp[2]); }
  const num = (re, key) => { const m = re.exec(text); if (m) out.facts[key] = Number(m[1]); };
  num(/\b(?:hr|pulse|heart rate|النبض)\s*:?\s*(\d{2,3})\b/i, 'vitals.hr');
  num(/\b(?:rr|resp(?:iratory)? rate)\s*:?\s*(\d{1,2})\b/i, 'vitals.rr');
  num(/\b(?:spo2|sats?|saturation|o2 sat)\s*:?\s*(\d{2,3})\s*%?/i, 'vitals.spo2');
  num(/\b(?:temp|temperature)\s*:?\s*(\d{2}(?:\.\d)?)\s*(?:°?c)?\b/i, 'vitals.temp');
  // A bare "T" is a temperature only when it is not the T of troponin T ("troponin T 45 ng/L", "TnT 40").
  if (out.facts['vitals.temp'] === undefined) num(/(?<!\b(?:troponin|trop|tn|hs|ctn)[\s-]*)(?<![a-z])t\s*:?\s*(\d{2}(?:\.\d)?)\s*(?:°?c)?\b(?!\s*(?:ng|pg|ug|µg|mcg))/i, 'vitals.temp');
  const gcs = /\bE\s*([1-4])\s*V\s*([1-5])\s*M\s*([1-6])\b/i.exec(text);
  if (gcs) { out.facts['gcs.e'] = Number(gcs[1]); out.facts['gcs.v'] = Number(gcs[2]); out.facts['gcs.m'] = Number(gcs[3]); }
  // The same plausibility limits as typed entry. A value outside them is not stored; it is listed in
  // `rejected` so the clinician sees it was heard and can enter the real value. A blood pressure is
  // kept or dropped as a pair.
  for (const [key, value] of Object.entries(out.facts)) {
    if (!key.startsWith('vitals.')) continue;
    const check = validateVital(key.slice('vitals.'.length), value);
    if (!check.ok) out.rejected.push({ key, value, message: check.message });
  }
  const bad = new Set(out.rejected.map((r) => r.key));
  for (const [a, b] of [['vitals.sbp', 'vitals.dbp'], ['vitals.dbp', 'vitals.sbp']]) {
    if (bad.has(a) && !bad.has(b) && out.facts[b] !== undefined) { out.rejected.push({ key: b, value: out.facts[b], message: 'Dropped with the other blood pressure value.' }); bad.add(b); }
  }
  for (const key of bad) delete out.facts[key];
  void low;
  return out;
}
