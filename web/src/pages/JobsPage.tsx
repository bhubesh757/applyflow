import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { dispatchOpenForJob } from '../lib/bridge';
import { ApplyKindLabel } from '../components/StatusTag';
import type { Job, Resume } from '../lib/types';

function formatSalary(j: Job): string {
  if (!j.salaryMin && !j.salaryMax) return '';
  if (j.salaryCurrency === 'INR') {
    const min = j.salaryMin ? `${Math.round(j.salaryMin / 100000)}` : '';
    const max = j.salaryMax ? `${Math.round(j.salaryMax / 100000)}` : '';
    return `₹${min}–${max} LPA`;
  }
  const min = j.salaryMin ? `$${Math.round(j.salaryMin / 1000)}k` : '';
  const max = j.salaryMax ? `$${Math.round(j.salaryMax / 1000)}k` : '';
  return `${min}–${max}/yr`;
}

export function JobsPage() {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [search, setSearch] = useState('');
  const [applyKind, setApplyKind] = useState('any');
  const [notice, setNotice] = useState('');

  async function load() {
    const [jRes, rRes] = await Promise.all([
      api.listJobs({ search: search || undefined, applyKind: applyKind !== 'any' ? applyKind : undefined }),
      api.listResumes()
    ]);
    setJobs(Array.isArray(jRes.jobs) ? jRes.jobs : []);
    setResumes(Array.isArray(rRes.resumes) ? rRes.resumes : []);
  }

  useEffect(() => {
    void load();
  }, [applyKind]);

  async function handleTailor(job: Job) {
    const primary = resumes.find((r) => r.isPrimary) || resumes[0];
    if (!primary) {
      setNotice('Add a résumé first before tailoring.');
      return;
    }
    await api.tailorResume(primary.id, job.id);
    setNotice(`Created tailored résumé for ${job.companyName} — ${job.title}.`);
  }

  async function handleAutoApply(job: Job) {
    const primary = resumes.find((r) => r.isPrimary) || resumes[0];
    await api.setPendingApply({
      jobId: job.id,
      resumeId: primary?.id || null,
      jobTitle: job.title,
      company: job.companyName,
      applyUrl: job.applyUrl
    });
    const handedOff = dispatchOpenForJob({
      jobId: job.id,
      applyUrl: job.applyUrl,
      jobTitle: job.title,
      company: job.companyName,
      resumeId: primary?.id || null
    });
    if (handedOff) {
      setNotice(`Handed off ${job.companyName} to the ApplyFlow Chrome extension.`);
    }
    navigate(job.applyUrl.startsWith('/') ? job.applyUrl : `/demo-ats?job=${job.id}`);
  }

  async function toggleSave(job: Job) {
    if (job.saved) await api.unsaveJob(job.id);
    else await api.saveJob(job.id);
    await load();
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Jobs</h1>
          <p className="page-subtitle">
            Browse sample postings across supported apply kinds, tailor your résumé, and queue one-click handoff to the Chrome extension.
          </p>
        </div>
      </div>

      {notice && <div className="banner banner-success">{notice}</div>}

      <div className="sheet">
        <div className="sheet-body row">
          <input
            className="input"
            style={{ maxWidth: 320 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search role, company, or skill…"
            onKeyDown={(e) => e.key === 'Enter' && void load()}
          />
          <select className="select" style={{ maxWidth: 220 }} value={applyKind} onChange={(e) => setApplyKind(e.target.value)}>
            <option value="any">All apply types</option>
            <option value="ats_form">ATS Form</option>
            <option value="linkedin_easy_apply">LinkedIn Easy Apply</option>
            <option value="naukri_inline">Naukri Inline</option>
            <option value="wellfound_inline">Wellfound Inline</option>
            <option value="indeed_quick_apply">Indeed Quick Apply</option>
          </select>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>Filter</button>
        </div>
      </div>

      <div className="grid-2">
        {jobs.map((job) => (
          <article key={job.id} className="sheet" style={{ display: 'flex', flexDirection: 'column' }}>
            <div className="sheet-body stack-sm" style={{ flex: 1 }}>
              <div className="row-between">
                <span className={`tag${job.autofillTier === 'full' ? ' tag-success' : ' tag-info'}`}>
                  {job.autofillTier === 'full' ? 'Full Auto-Fill' : 'Assisted Fill'}
                </span>
                <span className="tag">{ApplyKindLabel(job.applyKind)}</span>
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{job.title}</h2>
              <div className="field-hint">
                <strong>{job.companyName}</strong> · {job.locations} {formatSalary(job) ? `· ${formatSalary(job)}` : ''}
              </div>
              <p style={{ margin: '6px 0', fontSize: 13.5, color: 'var(--ink-body)' }}>{job.description}</p>
              <div className="row">
                {job.skills.slice(0, 5).map((s) => (
                  <span key={s} className="tag">{s}</span>
                ))}
              </div>
              <div className="row" style={{ marginTop: 'auto', paddingTop: 12 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleAutoApply(job)}>
                  Auto-Apply →
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleTailor(job)}>
                  Tailor Résumé
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => void toggleSave(job)}>
                  {job.saved ? 'Saved ★' : 'Save'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
