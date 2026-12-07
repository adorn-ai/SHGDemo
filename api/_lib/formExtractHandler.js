// "Upload a filled paper form" - shared by api/form-extract.js and the
// Vite dev proxy (same dev/prod-parity pattern as the other handlers).
//
// Flow (all files land in the private `uploaded_forms` bucket):
//   1. action "upload-urls": the browser says what it's about to upload
//      (the original PDF + 1-5 page images it rendered itself).
//      We hand back one-time signed upload URLs, so the browser uploads
//      straight to Storage - no public bucket policy, and no file bytes
//      passing through this function (Vercel caps request bodies ~4.5MB).
//   2. action "extract": we download the page images with the service
//      role, send them to a vision model, normalise the result against
//      formSchemas.js and return it to pre-fill the online form. Nothing
//      is written to the database here - the member checks the pre-filled
//      form and submits it the normal way, which stores the row together
//      with uploaded_form_path for lineage.
//
// Storage layout:
//   uploaded_forms/{loan_applications|adult_membership|minor_membership|corporate_membership}/{submissionId}/original.pdf
//   uploaded_forms/.../{submissionId}/page-{n}.jpg

import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { getFormType, buildExtractionPrompt, normalizeExtraction, parseModelJson, fieldLabels, mergeRawExtractions } from './formSchemas.js';

export const UPLOAD_BUCKET = 'uploaded_forms';
const MAX_ORIGINAL_BYTES = 15 * 1024 * 1024;
const MAX_PAGES = 5; // every paper form here is 2-4 pages
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
// Members upload a PDF only; the browser renders its pages to JPEGs itself.
const ORIGINAL_TYPES = { 'application/pdf': 'pdf' };
const SUBMISSION_ID = /^\d{13}-[a-f0-9]{12}$/;

// Groq-hosted Qwen vision model. Chosen because it is what this project's
// keys can actually reach: Mistral OCR / Pixtral both return 402 (no paid
// plan on the Mistral key), and Groq's Llama 4 vision models aren't
// enabled on this account. Override with FORM_EXTRACTION_MODEL if needed.
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'qwen/qwen3.8-27b';
const MODEL_TIMEOUT_MS = 50000;

function fail(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function folderFor(formType, submissionId) {
  return `${getFormType(formType).folder}/${submissionId}`;
}

async function createUploadUrls({ formType, originalType, originalSize, pageCount }) {
  getFormType(formType);
  const ext = ORIGINAL_TYPES[originalType];
  if (!ext) throw fail('Please upload your completed form as a PDF.', 400);
  if (!(originalSize > 0) || originalSize > MAX_ORIGINAL_BYTES) {
    throw fail('The file must be smaller than 15MB.', 400);
  }
  const pages = Number(pageCount);
  if (!Number.isInteger(pages) || pages < 1) throw fail('The document has no readable pages.', 400);
  if (pages > MAX_PAGES) {
    throw fail(`Please upload only the application form itself (at most ${MAX_PAGES} pages).`, 400);
  }

  const submissionId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const folder = folderFor(formType, submissionId);
  const bucket = getSupabaseAdmin().storage.from(UPLOAD_BUCKET);

  const sign = async (path) => {
    const { data, error } = await bucket.createSignedUploadUrl(path);
    if (error) {
      console.error('Failed to create signed upload URL:', error);
      throw fail('Could not prepare the upload. Please try again.', 500);
    }
    return { path: data.path, token: data.token };
  };

  const original = await sign(`${folder}/original.${ext}`);
  const pageUrls = [];
  for (let i = 1; i <= pages; i++) pageUrls.push(await sign(`${folder}/page-${i}.jpg`));

  return { submissionId, bucket: UPLOAD_BUCKET, original, pages: pageUrls };
}

async function loadPageImages(formType, submissionId) {
  const folder = folderFor(formType, submissionId);
  const bucket = getSupabaseAdmin().storage.from(UPLOAD_BUCKET);

  const { data: listing, error } = await bucket.list(folder, { limit: 20 });
  if (error) {
    console.error('Failed to list uploaded form files:', error);
    throw fail('Could not read the uploaded form. Please try again.', 500);
  }
  const files = listing || [];
  const original = files.find((x) => x.name.startsWith('original.'));
  const pages = files
    .filter((x) => /^page-\d+\.jpg$/.test(x.name))
    .sort((a, b) => parseInt(a.name.slice(5), 10) - parseInt(b.name.slice(5), 10))
    .slice(0, MAX_PAGES);
  if (!original || pages.length === 0) throw fail('The upload did not complete. Please upload the form again.', 400);

  const images = [];
  for (const page of pages) {
    const { data: blob, error: dlError } = await bucket.download(`${folder}/${page.name}`);
    if (dlError) {
      console.error('Failed to download page image:', dlError);
      throw fail('Could not read the uploaded form. Please try again.', 500);
    }
    const buf = Buffer.from(await blob.arrayBuffer());
    if (buf.length > MAX_PAGE_BYTES) throw fail('One of the pages is too large. Please upload a smaller scan.', 400);
    images.push(`data:image/jpeg;base64,${buf.toString('base64')}`);
  }

  return { images, originalPath: `${folder}/${original.name}` };
}

// Groq's free tier allows this model 3 images per request and ~7,000
// input tokens per minute for the whole account (one page is ~1,100-1,500
// tokens). Longer forms are therefore read in batches of pages, and a
// rate-limit answer that says "try again in a few seconds" is waited out
// once rather than failed immediately.
const IMAGES_PER_REQUEST = Number(process.env.FORM_EXTRACTION_IMAGES_PER_REQUEST) || 3;
const MAX_RATE_LIMIT_WAIT_MS = 25000;
// Groq's free tier also caps this model at 1,000 OUTPUT tokens per minute
// and rejects any request whose max_completion_tokens is above that, so
// the default stays under it. Raise FORM_EXTRACTION_MAX_TOKENS (e.g. 3000)
// on a paid tier.
const MAX_OUTPUT_TOKENS = Number(process.env.FORM_EXTRACTION_MAX_TOKENS) || 950;

function retryDelayMs(res, json) {
  const header = Number(res.headers.get('retry-after'));
  if (header > 0) return header * 1000;
  const m = String(json?.error?.message || '').match(/try again in ([\d.]+)s/i);
  return m ? Math.ceil(Number(m[1]) * 1000) : 0;
}

async function callVisionModel(prompt, images, apiKey, { allowRetry = true } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MODEL_TIMEOUT_MS);
  let res;
  let json;
  try {
    res = await fetch(GROQ_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.FORM_EXTRACTION_MODEL || DEFAULT_MODEL,
        temperature: 0,
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        reasoning_effort: 'none',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: prompt }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))],
          },
        ],
      }),
    });
    json = await res.json().catch(() => ({}));
  } catch (error) {
    if (error.name === 'AbortError') throw fail('Reading the form took too long. Please try again.', 504);
    throw error;
  } finally {
    clearTimeout(timer);
  }

  if (res.ok) {
    if (json.choices?.[0]?.finish_reason === 'length') {
      console.error('Form extraction output was cut off at max_completion_tokens =', MAX_OUTPUT_TOKENS);
    }
    return json.choices?.[0]?.message?.content || '';
  }

  console.error('Form extraction model error:', res.status, JSON.stringify(json).slice(0, 500));
  if (res.status === 429) {
    const wait = retryDelayMs(res, json);
    if (allowRetry && wait > 0 && wait <= MAX_RATE_LIMIT_WAIT_MS) {
      await new Promise((r) => setTimeout(r, wait + 500));
      return callVisionModel(prompt, images, apiKey, { allowRetry: false });
    }
    throw fail('The form reader is busy right now. Please wait a minute and try again.', 503);
  }
  throw fail('We could not read the form automatically. Please fill in the online form instead.', 502);
}

// The downloadable loan form is a fillable PDF. When a member types into
// it and uploads that file, the browser reads the typed values out of the
// PDF's form fields and sends them along - exact text, no handwriting to
// decipher. Field names in that PDF are often meaningless ("Text5"), so
// they go to the model as a hint alongside the page images rather than
// through a fixed mapping.
const MAX_FORM_FIELDS = 300;
function sanitizeFormFields(formFields) {
  if (!Array.isArray(formFields)) return [];
  return formFields
    .filter((x) => x && typeof x === 'object' && String(x.value ?? '').trim())
    .slice(0, MAX_FORM_FIELDS)
    .map((x) => ({
      page: Math.max(1, Math.min(MAX_PAGES, parseInt(x.page, 10) || 1)),
      name: String(x.name ?? '').slice(0, 120),
      value: String(x.value).replace(/\s+/g, ' ').trim().slice(0, 300),
    }));
}

function formFieldsHint(formFields) {
  const fields = sanitizeFormFields(formFields);
  if (fields.length === 0) return '';
  return [
    '',
    '',
    'This PDF was filled in on a computer. These are the exact values typed into its form fields (page, internal field name, value).',
    'Field names can be meaningless (e.g. "Text5"), so use the page images to see which printed label each value sits next to; prefer these exact values over reading the images:',
    ...fields.map((x) => `- p${x.page} ${JSON.stringify(x.name)}: ${JSON.stringify(x.value)}`),
  ].join('\n');
}

/**
 * Runs extraction on already-loaded page images (in batches of up to
 * IMAGES_PER_REQUEST pages), merges the batches and normalises the result.
 * Exported separately so the test script can exercise the model +
 * normalisation without Storage.
 */
export async function extractFromImages(formType, images, apiKey, formFields = []) {
  const basePrompt = buildExtractionPrompt(formType);
  const fields = sanitizeFormFields(formFields);
  const raws = [];

  for (let start = 0; start < images.length; start += IMAGES_PER_REQUEST) {
    const batch = images.slice(start, start + IMAGES_PER_REQUEST);
    const first = start + 1;
    const last = start + batch.length;
    const pageNote =
      images.length > batch.length
        ? `\n\nYou are seeing pages ${first}-${last} of a ${images.length}-page form. Fill in only what appears on these pages; use "" / [] for everything else.`
        : '';
    const prompt = basePrompt + pageNote + formFieldsHint(fields.filter((x) => x.page >= first && x.page <= last));
    const text = await callVisionModel(prompt, batch, apiKey);
    const raw = parseModelJson(text);
    if (!raw) {
      console.error('Form extraction returned non-JSON:', String(text).slice(0, 300));
      throw fail('We could not read the form automatically. Please fill in the online form instead.', 502);
    }
    raws.push(raw);
  }

  return { ...normalizeExtraction(formType, mergeRawExtractions(raws)), labels: fieldLabels(formType) };
}

async function extract({ formType, submissionId, formFields }, apiKey) {
  getFormType(formType);
  if (!SUBMISSION_ID.test(String(submissionId || ''))) throw fail('Invalid upload reference.', 400);
  const { images, originalPath } = await loadPageImages(formType, submissionId);
  const result = await extractFromImages(formType, images, apiKey, formFields);
  return { ...result, uploadedFormPath: `${UPLOAD_BUCKET}/${originalPath}` };
}

/**
 * @param {{ action: 'upload-urls' | 'extract'; formType: string; [k: string]: unknown }} body
 * @param {{ groqApiKey: string }} credentials
 */
export async function handleFormExtract(body, { groqApiKey }) {
  const { action } = body || {};
  if (action === 'upload-urls') return createUploadUrls(body);
  if (action === 'extract') {
    if (!groqApiKey) throw fail('The form reader is not configured.', 500);
    return extract(body, groqApiKey);
  }
  throw fail('Invalid action', 400);
}
