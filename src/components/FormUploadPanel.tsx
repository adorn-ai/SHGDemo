import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle, FileUp, Loader2, ScanLine } from 'lucide-react';
import { Button } from './ui/button';
import { toast } from 'sonner@2.0.3';
import {
  uploadAndExtractForm,
  ACCEPTED_UPLOAD_TYPES,
  MAX_FORM_PAGES,
  type FormExtractionResult,
  type UploadFormType,
  type UploadStage,
} from '../lib/formUpload';

const STAGE_TEXT: Record<UploadStage, string> = {
  preparing: 'Preparing your pages...',
  uploading: 'Uploading your form...',
  reading: 'Reading your form - this can take up to a minute...',
};

/**
 * "Already filled in a paper form? Upload it" - sits at the top of each
 * application form. On success it hands the extracted values to the page
 * (onExtracted), which pre-fills its fields; the member then checks
 * everything and submits through the normal review-and-confirm flow.
 */
export function FormUploadPanel({
  formType,
  formName,
  onExtracted,
  extraNote,
}: {
  formType: UploadFormType;
  /** e.g. "Loan Application Form" - used in the instructions. */
  formName: string;
  onExtracted: (result: FormExtractionResult) => void;
  /** Form-specific reminder shown after a successful upload (e.g. guarantor emails). */
  extraNote?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<UploadStage | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ fileName: string; filled: number; uncertain: string[] } | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    try {
      const extracted = await uploadAndExtractForm(formType, file, setStage);
      if (extracted.filledCount === 0) {
        setError(
          "We couldn't read any details from this file. Please check it is the completed form, clearly scanned, and try again - or fill in the form below."
        );
        return;
      }
      onExtracted(extracted);
      setResult({
        fileName: file.name,
        filled: extracted.filledCount,
        uncertain: extracted.uncertainFields.map((k) => extracted.labels[k] || k),
      });
      toast.success(`We filled in ${extracted.filledCount} details from your form. Please check them before submitting.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setStage(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const busy = stage !== null;

  return (
    <div className="border border-[#6B9E4D] bg-[#F3F0E8] p-5 sm:p-6 font-sans">
      <div className="flex items-start gap-3">
        <ScanLine className="text-[#237A17] shrink-0 mt-1" size={24} strokeWidth={1.5} />
        <div className="flex-1 min-w-0">
          <h2 className="text-xl text-[#16210E]">Already filled in a paper form? Upload it</h2>
          <p className="text-base lg:text-lg text-gray-700 mt-1">
            Upload your completed {formName} and we will fill in this online form for you. You will then check every
            detail and correct anything before you submit.
          </p>

          <details className="mt-3 group">
            <summary className="cursor-pointer text-base lg:text-lg text-[#16210E] underline underline-offset-4">
              How to scan your form for the best results
            </summary>
            <ul className="mt-3 space-y-1.5 text-base text-gray-700 list-disc pl-5">
              <li>
                <strong>Upload a PDF.</strong> Scan all pages of the form, in order, into one PDF using a scanner or a
                phone scanning app (for example Adobe Scan, Microsoft Lens, the scan option in Google Drive, or Notes on
                iPhone). Photos and other file types are not accepted.
              </li>
              <li>Fill the form in clearly in dark ink, in CAPITAL LETTERS if you can.</li>
              <li>Each page should be upright, flat, in focus and fully in view, in good light, with no shadows or glare.</li>
              <li>
                Upload only the application form itself (at most {MAX_FORM_PAGES} pages, under 15MB). Supporting documents
                such as ID copies and photos are still uploaded separately further down this page.
              </li>
              <li>If you typed into our downloadable PDF on a computer, upload that saved PDF directly.</li>
            </ul>
          </details>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept={[...ACCEPTED_UPLOAD_TYPES, '.pdf'].join(',')}
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <Button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="bg-[#16210E] hover:bg-[#237A17] rounded-none"
            >
              {busy ? <Loader2 className="mr-2 animate-spin" size={16} /> : <FileUp className="mr-2" size={16} />}
              {result ? 'Upload a different PDF' : 'Upload completed form (PDF)'}
            </Button>
            <span className="text-base text-gray-500">PDF only, up to {MAX_FORM_PAGES} pages and 15MB</span>
          </div>

          {busy && <p className="mt-3 text-base text-[#237A17]" aria-live="polite">{STAGE_TEXT[stage]}</p>}

          {error && (
            <p className="mt-3 text-base text-red-600 flex items-start gap-2" role="alert">
              <AlertCircle size={18} className="shrink-0 mt-0.5" /> {error}
            </p>
          )}

          {result && (
            <div className="mt-4 border-l-4 border-[#237A17] bg-white p-4 text-base text-gray-700 space-y-1.5" aria-live="polite">
              <p className="flex items-start gap-2 text-[#16210E]">
                <CheckCircle size={18} className="text-[#237A17] shrink-0 mt-0.5" />
                We filled in {result.filled} details from <span className="break-all">{result.fileName}</span>.
              </p>
              <p>
                Handwriting can be misread, so please <strong>check every field below</strong> and fill in anything that
                is missing before you submit.
              </p>
              {result.uncertain.length > 0 && (
                <p>
                  <strong>Please check these carefully:</strong> {result.uncertain.join(', ')}.
                </p>
              )}
              {extraNote && <p>{extraNote}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
