import { supabase } from './supabaseClient';

// Browser side of the "upload a filled paper form" feature. The browser:
//   1. renders each page of the uploaded PDF to an image with PDF.js, and
//      reads any values typed into a fillable PDF's form fields,
//   2. asks the server for one-time signed upload URLs and uploads the
//      original file + page images straight to the private
//      `uploaded_forms` bucket,
//   3. asks the server to read the pages and return field values.
// See api/_lib/formExtractHandler.js for the server half.

export type UploadFormType = 'loan' | 'adult' | 'minor' | 'corporate';

export interface ExtractedGuarantor {
  membershipNo: string;
  name: string;
  phone: string;
  idNumber: string;
  groupName: string;
  amountOffered: string;
  amountOfferedWords: string;
}

export interface ExtractedSignatory {
  role: string;
  name: string;
  contact: string;
}

export interface FormExtractionResult {
  fields: Record<string, string>;
  lists: {
    loanProducts?: string[];
    guarantors?: ExtractedGuarantor[];
    signatories?: ExtractedSignatory[];
  };
  uncertainFields: string[];
  filledCount: number;
  labels: Record<string, string>;
  /** "uploaded_forms/<folder>/<submissionId>/original.<ext>" - saved with the application for lineage. */
  uploadedFormPath: string;
}

export type UploadStage = 'preparing' | 'uploading' | 'reading';

const BUCKET = 'uploaded_forms';
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MAX_FORM_PAGES = 5;
// PDF only: one file holds every page of a multi-page form, and a fillable
// PDF's typed values can be read exactly rather than from the image.
export const ACCEPTED_UPLOAD_TYPES = ['application/pdf'];
const PAGE_WIDTH_PX = 1400; // enough for handwriting, small enough for the model's per-request limits
const JPEG_QUALITY = 0.82;

interface FormFieldValue {
  page: number;
  name: string;
  value: string;
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare the page image.'))), 'image/jpeg', JPEG_QUALITY);
  });
}

function whiteCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser could not prepare the document. Please try another browser.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

async function pdfToPages(file: File): Promise<{ pages: Blob[]; formFields: FormFieldValue[] }> {
  // Loaded on demand: PDF.js is large and only needed when someone uploads.
  const pdfjs = await import('pdfjs-dist');
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  } catch (error) {
    const name = (error as { name?: string })?.name;
    if (name === 'PasswordException') throw new Error('This PDF is password-protected. Please upload a copy without a password.');
    throw new Error('This PDF could not be opened. Please check the file and try again.');
  }

  if (doc.numPages > MAX_FORM_PAGES) {
    throw new Error(`This PDF has ${doc.numPages} pages. Please upload only the application form itself (at most ${MAX_FORM_PAGES} pages).`);
  }

  const pages: Blob[] = [];
  const formFields: FormFieldValue[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: PAGE_WIDTH_PX / page.getViewport({ scale: 1 }).width });
    const { canvas, ctx } = whiteCanvas(viewport.width, viewport.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    pages.push(await canvasToJpeg(canvas));

    // Values typed into a fillable PDF (the downloadable loan form is one).
    const annotations = (await page.getAnnotations()) as Array<Record<string, unknown>>;
    for (const a of annotations) {
      if (a.subtype !== 'Widget' || !a.fieldName) continue;
      let value = '';
      if (a.checkBox || a.radioButton) {
        const on = a.radioButton ? a.buttonValue : a.exportValue;
        value = a.fieldValue && a.fieldValue !== 'Off' && (on === undefined || a.fieldValue === on) ? 'checked' : '';
      } else if (Array.isArray(a.fieldValue)) {
        value = a.fieldValue.join(', ');
      } else if (typeof a.fieldValue === 'string') {
        value = a.fieldValue.trim();
      }
      if (value) formFields.push({ page: n, name: String(a.fieldName), value });
    }
    page.cleanup();
  }
  await doc.destroy();
  return { pages, formFields };
}

async function postFormExtract<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/form-extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Something went wrong. Please try again.');
  return json as T;
}

/**
 * Uploads a filled paper form and returns the values read from it.
 * Nothing is saved to the database here - the caller pre-fills its
 * online form, and the member reviews and submits as usual.
 */
export async function uploadAndExtractForm(
  formType: UploadFormType,
  file: File,
  onStage: (stage: UploadStage) => void = () => {}
): Promise<FormExtractionResult> {
  const isPdf = file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name));
  if (!isPdf) {
    throw new Error('Please upload your completed form as a PDF. If you have photos of the pages, use a phone scanning app to save them as one PDF.');
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('The file must be smaller than 15MB.');

  onStage('preparing');
  const { pages, formFields } = await pdfToPages(file);

  onStage('uploading');
  const urls = await postFormExtract<{
    submissionId: string;
    original: { path: string; token: string };
    pages: Array<{ path: string; token: string }>;
  }>({ action: 'upload-urls', formType, originalType: 'application/pdf', originalSize: file.size, pageCount: pages.length });

  const bucket = supabase.storage.from(BUCKET);
  const upload = async (target: { path: string; token: string }, body: Blob, contentType: string) => {
    const { error } = await bucket.uploadToSignedUrl(target.path, target.token, body, { contentType });
    if (error) throw new Error(`Upload failed: ${error.message}`);
  };
  await upload(urls.original, file, 'application/pdf');
  await Promise.all(urls.pages.map((target, i) => upload(target, pages[i], 'image/jpeg')));

  onStage('reading');
  return postFormExtract<FormExtractionResult>({ action: 'extract', formType, submissionId: urls.submissionId, formFields });
}

/** Only the non-empty values, so pre-filling never blanks out something the member already typed. */
export function nonEmptyFields(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== '' && v !== undefined && v !== null));
}
