import type { HistoryStatus } from '../lib/types';

const STATUS_META: Record<HistoryStatus, { label: string; className: string }> = {
  pending: { label: 'Pending', className: 'tag' },
  extracting: { label: 'Extracting…', className: 'tag tag-info' },
  tailoring: { label: 'Tailoring…', className: 'tag tag-info' },
  filling: { label: 'Filling…', className: 'tag tag-info' },
  submitting: { label: 'Submitting…', className: 'tag tag-info' },
  submitted: { label: 'Submitted', className: 'tag tag-success' },
  declared: { label: 'Submitted · self-reported', className: 'tag tag-success' },
  failed: { label: 'Failed', className: 'tag tag-danger' },
  needs_review: { label: 'Needs review', className: 'tag tag-warning' }
};

export function StatusTag({ status }: { status: HistoryStatus }) {
  const meta = STATUS_META[status] || { label: status.replace(/_/g, ' '), className: 'tag' };
  return <span className={meta.className}>{meta.label}</span>;
}

export function ApplyKindLabel(kind: string): string {
  const map: Record<string, string> = {
    ats_form: 'ATS Form',
    linkedin_easy_apply: 'LinkedIn Easy Apply',
    indeed_quick_apply: 'Indeed Quick Apply',
    naukri_inline: 'Naukri Inline',
    wellfound_inline: 'Wellfound Inline',
    foundit_inline: 'Foundit Inline',
    glassdoor_inline: 'Glassdoor Inline',
    external: 'External',
    email: 'Email'
  };
  return map[kind] || kind.replace(/_/g, ' ');
}
