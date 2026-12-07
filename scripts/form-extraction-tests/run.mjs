// Tests for the "upload a filled paper form" feature.
//
//   node --experimental-detect-module scripts/form-extraction-tests/run.mjs
//       Unit tests only (no network): normalisation, JSON parsing, prompt.
//   node --experimental-detect-module scripts/form-extraction-tests/run.mjs --live <fixturesDir>
//       Also sends every fixture (from make_fixtures.py) to the vision model
//       and scores the result field-by-field against its .truth.json.
//   node --experimental-detect-module scripts/form-extraction-tests/run.mjs --live <fixturesDir> --storage
//       Same, but through the real pipeline: signed upload of the original
//       PDF + page images to the uploaded_forms bucket, then extraction by
//       submission id - exactly what the browser does. Test files are
//       deleted from the bucket afterwards.
//
// Reads GROQ_API_KEY / Supabase settings from .env.local.

import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const line of fs.existsSync(path.join(ROOT, '.env.local')) ? fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/) : []) {
  const i = line.indexOf('=');
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
}

const schemas = await import('../../api/_lib/formSchemas.js');
const { normalizeDate, normalizePhone, normalizeAmount, normalizeEnum, normalizeEmail, normalizeInt, normalizeExtraction, parseModelJson, buildExtractionPrompt, mergeRawExtractions, FORM_TYPES } = schemas;

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL ${name}\n       ${e.message.split('\n').join('\n       ')}`);
  }
}

// --------------------------------------------------------------- unit
console.log('\nUnit tests');
test('dates: day-first, ISO, words, two-digit years, invalid', () => {
  assert.equal(normalizeDate('12/03/1990'), '1990-03-12');
  assert.equal(normalizeDate('1-8-2015'), '2015-08-01');
  assert.equal(normalizeDate('1990-03-12'), '1990-03-12');
  assert.equal(normalizeDate('12th March 1990'), '1990-03-12');
  assert.equal(normalizeDate('March 12, 1990'), '1990-03-12');
  assert.equal(normalizeDate('21.08.15'), '2015-08-21');
  assert.equal(normalizeDate('05/02/86'), '1986-02-05');
  assert.equal(normalizeDate('31/02/1990'), '');
  assert.equal(normalizeDate('sometime in 1990'), '');
});
test('phones: spaces, +254, missing leading zero', () => {
  assert.equal(normalizePhone('0712 345 678'), '0712345678');
  assert.equal(normalizePhone('+254 712 345678'), '0712345678');
  assert.equal(normalizePhone('254712345678'), '0712345678');
  assert.equal(normalizePhone('712345678'), '0712345678');
  assert.equal(normalizePhone('0110-123-456'), '0110123456');
});
test('amounts: Kshs, commas, /=, words rejected', () => {
  assert.equal(normalizeAmount('Kshs. 300,000/='), '300000');
  assert.equal(normalizeAmount('KES 18 000'), '18000');
  assert.equal(normalizeAmount(85000), '85000');
  assert.equal(normalizeAmount('three hundred'), '');
});
test('enums: case, synonyms, income bands, unknown', () => {
  assert.equal(normalizeEnum('married', ['Married', 'Single', 'Widow', 'Others']), 'Married');
  assert.equal(normalizeEnum('Widowed', ['Married', 'Single', 'Widow', 'Others']), 'Widow');
  assert.equal(normalizeEnum('F', ['Male', 'Female']), 'Female');
  assert.equal(normalizeEnum('Mrs.', ['Mr', 'Mrs', 'Miss']), 'Mrs');
  assert.equal(normalizeEnum('non catholic', ['Catholic', 'Non-Catholic']), 'Non-Catholic');
  assert.equal(normalizeEnum('Kshs. 50,000 - 150,000', ['0-50000', '50000-150000', '150000-250000', '250000+']), '50000-150000');
  assert.equal(normalizeEnum('Above Kshs. 250,000', ['0-50000', '50000-150000', '150000-250000', '250000+']), '250000+');
  assert.equal(normalizeEnum('business loan', FORM_TYPES.loan.lists.loanProducts.options), 'Business Loan');
  assert.equal(normalizeEnum('Divorced', ['Married', 'Single', 'Widow', 'Others']), '');
});
test('email + int', () => {
  assert.equal(normalizeEmail(' Grace.W @Example.com '), 'grace.w@example.com');
  assert.equal(normalizeEmail('not an email'), '');
  assert.equal(normalizeInt('24 months'), '24');
});
test('normalizeExtraction: drops unknown keys, cleans values, keeps lists, filters uncertain', () => {
  const out = normalizeExtraction('loan', {
    fullName: '  Peter   Kamau ', dateOfBirth: '14/04/1986', phoneNumber: '+254722481930', amountRequested: 'Kshs 300,000',
    maritalStatus: 'married', hackerField: 'x', loanProducts: ['business loan', 'Business Loan', 'Car Loan'],
    guarantors: [{ name: 'John', phone: '0721 334 455', amountOffered: '120,000', evil: 1 }, {}, 'junk'],
    uncertainFields: ['dateOfBirth', 'guarantors[0].phone', 'nope'],
  });
  assert.equal(out.fields.fullName, 'Peter Kamau');
  assert.equal(out.fields.dateOfBirth, '1986-04-14');
  assert.equal(out.fields.phoneNumber, '0722481930');
  assert.equal(out.fields.amountRequested, '300000');
  assert.equal(out.fields.maritalStatus, 'Married');
  assert.equal('hackerField' in out.fields, false);
  assert.deepEqual(out.lists.loanProducts, ['Business Loan']);
  assert.equal(out.lists.guarantors.length, 1);
  assert.equal(out.lists.guarantors[0].phone, '0721334455');
  assert.equal('evil' in out.lists.guarantors[0], false);
  assert.deepEqual(out.uncertainFields, ['dateOfBirth', 'guarantors']);
});
test('normalizeExtraction: corporate signatories always come back as the 4 fixed roles', () => {
  const out = normalizeExtraction('corporate', { signatories: [{ role: 'treasurer', name: 'Joseph', contact: '0700 998 877' }] });
  assert.deepEqual(out.lists.signatories.map((s) => s.role), ['Chairperson', 'Secretary', 'Treasurer', 'Parish Priest']);
  assert.equal(out.lists.signatories[2].contact, '0700998877');
  assert.equal(out.lists.signatories[0].name, '');
});
test('normalizeExtraction: garbage input never throws', () => {
  for (const t of Object.keys(FORM_TYPES)) {
    normalizeExtraction(t, null);
    normalizeExtraction(t, 'text');
    normalizeExtraction(t, { fullName: { nested: true }, guarantors: 'x', signatories: [null] });
  }
});
test('parseModelJson: fenced, think tags, trailing text, garbage', () => {
  assert.deepEqual(parseModelJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseModelJson('<think>hmm {"no":1}</think>{"a":2}'), { a: 2 });
  assert.deepEqual(parseModelJson('Here you go: {"a":3} hope that helps'), { a: 3 });
  assert.equal(parseModelJson('no json here'), null);
});
test('mergeRawExtractions: first non-empty wins, lists union/concat, signatories per role', () => {
  const m = mergeRawExtractions([
    { fullName: 'Peter', town: '', loanProducts: ['Business Loan'], guarantors: [{ name: 'A' }], signatories: [{ role: 'Chairperson', name: 'X', contact: '' }], uncertainFields: ['town'] },
    { fullName: 'IGNORED', town: 'Nairobi', loanProducts: ['Business Loan', 'Church Loan'], guarantors: [{ name: 'B' }], signatories: [{ role: 'chairperson', name: 'Y', contact: '0700' }], uncertainFields: ['fullName'] },
    null,
  ]);
  assert.equal(m.fullName, 'Peter');
  assert.equal(m.town, 'Nairobi');
  assert.deepEqual(m.loanProducts, ['Business Loan', 'Church Loan']);
  assert.deepEqual(m.guarantors.map((g) => g.name), ['A', 'B']);
  assert.equal(m.signatories.length, 1);
  assert.equal(m.signatories[0].name, 'X');
  assert.equal(m.signatories[0].contact, '0700');
  assert.deepEqual(m.uncertainFields, ['town', 'fullName']);
});
test('prompt lists every field key for every form', () => {
  for (const [t, def] of Object.entries(FORM_TYPES)) {
    const prompt = buildExtractionPrompt(t);
    for (const f of def.fields) assert.ok(prompt.includes(`"${f.key}"`), `${t}: ${f.key} missing`);
    for (const k of Object.keys(def.lists)) assert.ok(prompt.includes(`"${k}"`), `${t}: ${k} missing`);
  }
});

console.log('\nUpload rules');
{
  const { handleFormExtract } = await import('../../api/_lib/formExtractHandler.js');
  const tryUrls = (body) => handleFormExtract({ action: 'upload-urls', formType: 'adult', originalSize: 1000, pageCount: 2, ...body }, {}).then(() => 'accepted', (e) => e.message);
  for (const type of ['image/jpeg', 'image/png', 'image/heic', 'application/msword', undefined]) {
    const msg = await tryUrls({ originalType: type });
    test(`rejects ${type ?? 'missing type'} - PDF only`, () => assert.match(msg, /as a PDF/));
  }
  const big = await tryUrls({ originalType: 'application/pdf', originalSize: 16 * 1024 * 1024 });
  test('rejects PDFs over 15MB (message)', () => assert.match(big, /15MB/));
  const long = await tryUrls({ originalType: 'application/pdf', pageCount: 6 });
  test('rejects PDFs over 5 pages', () => assert.match(long, /at most 5 pages/));
  const unknown = await tryUrls({ originalType: 'application/pdf', formType: 'bogus' });
  test('rejects unknown form types', () => assert.match(unknown, /Unknown form type/));
}

// --------------------------------------------------------------- live
const liveIdx = process.argv.indexOf('--live');
const useStorage = process.argv.includes('--storage');
const MIN_ACCURACY = 0.9;

function same(a, b) {
  const n = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9@.]/g, '');
  return n(a) === n(b);
}

function score(formType, truth, got) {
  const def = FORM_TYPES[formType];
  const rows = [];
  for (const f of def.fields) {
    const want = truth[f.key] ?? '';
    rows.push({ key: f.key, want, got: got.fields[f.key], ok: same(want, got.fields[f.key]) });
  }
  for (const [key, list] of Object.entries(def.lists)) {
    const want = truth[key] ?? [];
    const have = got.lists[key] ?? [];
    if (list.options) {
      rows.push({ key, want: want.join(', '), got: have.join(', '), ok: same([...want].sort().join(), [...have].sort().join()) });
    } else if (list.fixedRoles) {
      for (const w of want) {
        const h = have.find((x) => x.role === w.role) || {};
        for (const sub of list.fields) rows.push({ key: `${key}.${w.role}.${sub.key}`, want: w[sub.key], got: h[sub.key], ok: same(w[sub.key], h[sub.key]) });
      }
    } else {
      want.forEach((w, i) => {
        const h = have[i] || {};
        for (const sub of list.fields) rows.push({ key: `${key}[${i}].${sub.key}`, want: w[sub.key] ?? '', got: h[sub.key], ok: same(w[sub.key] ?? '', h[sub.key]) });
      });
      if (have.length > want.length) rows.push({ key: `${key} (extra rows)`, want: want.length, got: have.length, ok: false });
    }
  }
  return rows;
}

async function viaStorage(formType, dir, truth, name) {
  const { handleFormExtract, UPLOAD_BUCKET } = await import('../../api/_lib/formExtractHandler.js');
  const { getSupabaseAdmin } = await import('../../api/_lib/supabaseAdmin.js');
  const original = fs.readFileSync(path.join(dir, `${name}.pdf`));
  const urls = await handleFormExtract(
    { action: 'upload-urls', formType, originalType: 'application/pdf', originalSize: original.length, pageCount: truth.pages.length },
    { groqApiKey: process.env.GROQ_API_KEY }
  );
  // Upload with the PUBLIC anon key, as the browser does - proves the
  // signed URLs work without any storage policy on the bucket.
  const put = async (target, body, type) => {
    const url = `${process.env.VITE_SUPABASE_URL}/storage/v1/object/upload/sign/${UPLOAD_BUCKET}/${target.path}?token=${encodeURIComponent(target.token)}`;
    const res = await fetch(url, { method: 'PUT', headers: { apikey: process.env.VITE_SUPABASE_ANON_KEY, 'Content-Type': type }, body });
    if (!res.ok) throw new Error(`upload of ${target.path} failed: ${res.status} ${await res.text()}`);
  };
  await put(urls.original, original, 'application/pdf');
  for (let i = 0; i < truth.pages.length; i++) await put(urls.pages[i], fs.readFileSync(path.join(dir, truth.pages[i])), 'image/jpeg');

  try {
    const result = await handleFormExtract(
      { action: 'extract', formType, submissionId: urls.submissionId, formFields: truth.formFields },
      { groqApiKey: process.env.GROQ_API_KEY }
    );
    const expectedPath = `${UPLOAD_BUCKET}/${FORM_TYPES[formType].folder}/${urls.submissionId}/original.pdf`;
    assert.equal(result.uploadedFormPath, expectedPath, 'uploadedFormPath points at the stored original');
    return result;
  } finally {
    const folder = `${FORM_TYPES[formType].folder}/${urls.submissionId}`;
    const { data } = await getSupabaseAdmin().storage.from(UPLOAD_BUCKET).list(folder);
    await getSupabaseAdmin().storage.from(UPLOAD_BUCKET).remove((data || []).map((f) => `${folder}/${f.name}`));
  }
}

if (liveIdx > 0) {
  const dir = path.resolve(process.argv[liveIdx + 1] || '');
  const { extractFromImages } = await import('../../api/_lib/formExtractHandler.js');
  const fixtures = fs.readdirSync(dir).filter((f) => f.endsWith('.truth.json')).sort();
  console.log(`\nLive extraction (${useStorage ? 'full pipeline via Supabase Storage' : 'model only'}) - ${fixtures.length} fixtures`);
  let totalOk = 0;
  let total = 0;
  // Free-tier Groq allows ~7,000 input tokens/minute for this model; one
  // form is ~3,000-6,000. Pause between fixtures so the test measures
  // extraction quality, not the rate limit.
  const PAUSE_MS = Number(process.env.FIXTURE_PAUSE_MS ?? 62000);
  for (const [n, file] of fixtures.entries()) {
    if (n > 0 && PAUSE_MS) await new Promise((r) => setTimeout(r, PAUSE_MS));
    const name = file.replace('.truth.json', '');
    const formType = name.split('-')[0];
    const truth = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    const t0 = Date.now();
    let got;
    try {
      got = useStorage
        ? await viaStorage(formType, dir, truth, name)
        : await extractFromImages(
            formType,
            truth.pages.map((p) => `data:image/jpeg;base64,${fs.readFileSync(path.join(dir, p)).toString('base64')}`),
            process.env.GROQ_API_KEY,
            truth.formFields
          );
    } catch (e) {
      failures++;
      console.log(`  FAIL ${name}: ${e.message}`);
      continue;
    }
    const rows = score(formType, truth, got);
    const ok = rows.filter((r) => r.ok).length;
    totalOk += ok;
    total += rows.length;
    const acc = ok / rows.length;
    if (acc < MIN_ACCURACY) failures++;
    console.log(`  ${acc >= MIN_ACCURACY ? 'ok  ' : 'FAIL'} ${name.padEnd(12)} ${ok}/${rows.length} fields correct (${(acc * 100).toFixed(0)}%) in ${((Date.now() - t0) / 1000).toFixed(1)}s; flagged uncertain: ${got.uncertainFields.join(', ') || 'none'}`);
    for (const r of rows.filter((x) => !x.ok)) console.log(`         ${r.key}: expected ${JSON.stringify(r.want)}, got ${JSON.stringify(r.got)}`);
  }
  if (total) console.log(`\n  Overall: ${totalOk}/${total} fields (${((totalOk / total) * 100).toFixed(1)}%)`);
}

console.log(failures ? `\n${failures} failure(s)` : '\nAll passed');
process.exit(failures ? 1 : 0);
