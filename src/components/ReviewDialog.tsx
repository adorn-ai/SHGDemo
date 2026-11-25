import { Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

export interface ReviewRow {
  label: string;
  value: string;
}

export interface ReviewSection {
  title: string;
  rows: ReviewRow[];
}

// "dateOfBirth" -> "Date Of Birth"
function humanize(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase());
}

/**
 * Turns a flat form-data object into review rows. Empty values are
 * skipped; booleans become Yes/No; `labels` overrides the auto-generated
 * label for any key; `skip` hides keys (e.g. internal fields).
 */
export function toReviewRows(
  data: Record<string, unknown>,
  labels: Record<string, string> = {},
  skip: string[] = []
): ReviewRow[] {
  return Object.entries(data)
    .filter(([key]) => !skip.includes(key))
    .map(([key, value]) => {
      let text = '';
      if (typeof value === 'boolean') text = value ? 'Yes' : 'No';
      else if (Array.isArray(value)) text = value.join(', ');
      else if (value !== null && value !== undefined) text = String(value).trim();
      return { label: labels[key] || humanize(key), value: text };
    })
    .filter((row) => row.value !== '');
}

export function fileRows(files: Record<string, File | File[] | undefined>, labels: Record<string, string> = {}): ReviewRow[] {
  return Object.entries(files)
    .map(([key, f]) => {
      const names = Array.isArray(f) ? f.map((x) => x.name).join(', ') : f?.name || '';
      return { label: labels[key] || humanize(key), value: names };
    })
    .filter((row) => row.value !== '');
}

export function ReviewDialog({
  open,
  title = 'Review Your Details',
  sections,
  isSubmitting,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title?: string;
  sections: ReviewSection[];
  isSubmitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !isSubmitting) onCancel(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-hidden flex flex-col font-sans">
        <DialogHeader>
          <DialogTitle className="text-[#16210E]">{title}</DialogTitle>
          <DialogDescription>
            Please check that everything below is correct. If you need to change anything, choose "Go Back and Edit".
            Your application is only submitted once you confirm.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto pr-2 space-y-6 flex-1">
          {sections
            .filter((s) => s.rows.length > 0)
            .map((section) => (
              <div key={section.title}>
                <h3 className="text-sm uppercase tracking-[0.1em] text-[#237A17] border-b border-gray-200 pb-1 mb-2">
                  {section.title}
                </h3>
                <dl className="space-y-1.5">
                  {section.rows.map((row, i) => (
                    <div key={`${row.label}-${i}`} className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 text-sm">
                      <dt className="text-gray-500">{row.label}</dt>
                      <dd className="sm:col-span-2 text-[#16210E] break-words">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
        </div>

        <DialogFooter className="gap-2 sm:gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting} className="rounded-none">
            Go Back and Edit
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="bg-[#16210E] hover:bg-[#237A17] rounded-none"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 animate-spin" size={16} /> Submitting...
              </>
            ) : (
              'Confirm & Submit'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
