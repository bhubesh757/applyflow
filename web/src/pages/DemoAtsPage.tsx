import { useEffect, useState, FormEvent } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api, autoApplyHistoryCache } from '../lib/api';
import type { AiFillAnswer, Job } from '../lib/types';

export function DemoAtsPage() {
  const [params] = useSearchParams();
  const jobId = params.get('job') || 'job_demo_razorpay';
  const [job, setJob] = useState<Job | null>(null);
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    city: '',
    linkedin: '',
    github: '',
    years_of_experience: '',
    current_company: '',
    notice_period: '',
    expected_ctc: '',
    work_authorization: '',
    willing_to_relocate: 'Yes',
    why_join: ''
  });
  const [aiMeta, setAiMeta] = useState<{ provider: string; answers: Record<string, AiFillAnswer> } | null>(null);
  const [filling, setFilling] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getJob(jobId).then((r) => setJob(r.job)).catch(() => setJob(null));
  }, [jobId]);

  async function handleSimulateAiFill() {
    setFilling(true);
    setError('');
    const startedAt = Date.now();
    try {
      const fields = [
        { id: 'full_name', name: 'full_name', label: 'Full name', type: 'text', required: true },
        { id: 'email', name: 'email', label: 'Email address', type: 'email', required: true },
        { id: 'phone', name: 'phone', label: 'Phone number', type: 'tel', required: true },
        { id: 'city', name: 'city', label: 'Current city', type: 'text', required: false },
        { id: 'linkedin', name: 'linkedin', label: 'LinkedIn profile URL', type: 'url', required: false },
        { id: 'github', name: 'github', label: 'GitHub URL', type: 'url', required: false },
        { id: 'years_of_experience', name: 'years_of_experience', label: 'Total years of experience', type: 'text', required: true },
        { id: 'current_company', name: 'current_company', label: 'Current company', type: 'text', required: false },
        { id: 'notice_period', name: 'notice_period', label: 'What is your notice period?', type: 'text', required: true },
        { id: 'expected_ctc', name: 'expected_ctc', label: 'Expected CTC (in LPA)', type: 'text', required: false },
        { id: 'work_authorization', name: 'work_authorization', label: 'Work authorization', type: 'text', required: true },
        { id: 'willing_to_relocate', name: 'willing_to_relocate', label: 'Willing to relocate?', type: 'select', options: ['Yes', 'No', 'Open to discussion'] },
        { id: 'why_join', name: 'why_join', label: `Why do you want to join ${job?.companyName || 'this company'}?`, type: 'textarea', required: true }
      ];
      const res = await api.aiFill({
        jobContext: {
          jobId: job?.id,
          jobTitle: job?.title || 'Senior Frontend Engineer',
          company: job?.companyName || 'Razorpay',
          site: 'demo-ats (local)',
          description: job?.description
        },
        fields
      });
      const byId: Record<string, AiFillAnswer> = {};
      const next = { ...form };
      for (const ans of res.answers) {
        byId[ans.id] = ans;
        if (ans.value && ans.id in next) {
          next[ans.id as keyof typeof next] = ans.value;
        }
      }
      setForm(next);
      setAiMeta({ provider: res.provider, answers: byId });

      await api.addHistory({
        jobId: job?.id || jobId,
        jobTitle: job?.title || 'Senior Frontend Engineer',
        company: job?.companyName || 'Razorpay',
        site: 'demo-ats (local)',
        applyUrl: `/demo-ats?job=${job?.id || jobId}`,
        applyKind: 'ats_form',
        status: res.stats.needsReview > 0 ? 'needs_review' : 'filling',
        fieldsTotal: res.stats.total,
        fieldsFilled: res.stats.filled,
        needsReviewCount: res.stats.needsReview,
        durationMs: Date.now() - startedAt,
        note: `AI-filled ${res.stats.filled}/${res.stats.total} fields via ${res.provider}. Review highlighted fields before submitting.`
      });
      autoApplyHistoryCache.invalidate();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI fill failed.');
    } finally {
      setFilling(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    await api.addHistory({
      jobId: job?.id || jobId,
      jobTitle: job?.title || 'Senior Frontend Engineer',
      company: job?.companyName || 'Razorpay',
      site: 'demo-ats (local)',
      applyUrl: `/demo-ats?job=${job?.id || jobId}`,
      applyKind: 'ats_form',
      status: 'submitted',
      fieldsTotal: 13,
      fieldsFilled: Object.values(form).filter((v) => v.trim().length > 0).length,
      needsReviewCount: 0,
      note: 'Reviewed and submitted through Demo ATS.'
    });
    autoApplyHistoryCache.invalidate();
    setSubmitted(true);
  }

  const badgeFor = (id: string) => {
    const a = aiMeta?.answers[id];
    if (!a) return null;
    return (
      <span className={`tag${a.needsReview ? ' tag-warning' : ' tag-success'}`} style={{ marginLeft: 8 }} title={a.rationale}>
        {a.needsReview ? 'Needs review' : 'Verified'} · {Math.round(a.confidence * 100)}%
      </span>
    );
  };

  return (
    <div className="stack-lg">
      <div className="sheet">
        <div className="ats-banner">
          <div>
            <div style={{ fontSize: 12, opacity: 0.8, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Sandbox ATS Form · Safe to Test
            </div>
            <h1 style={{ color: '#fff', fontSize: 22, marginTop: 4 }}>
              {job ? `${job.title} — ${job.companyName}` : 'Senior Frontend Engineer — Razorpay'}
            </h1>
          </div>
          <div className="row">
            <button
              type="button"
              id="ai-autofill-demo-btn"
              className="btn btn-emerald"
              onClick={() => void handleSimulateAiFill()}
              disabled={filling}
            >
              {filling ? 'Filling with AI…' : 'AI Auto-Fill Form'}
            </button>
            <Link to="/auto-apply" className="btn btn-secondary btn-sm">Back to Ledger</Link>
          </div>
        </div>

        <div className="sheet-body">
          {error && <div className="banner banner-danger" style={{ marginBottom: 16 }}>{error}</div>}
          {aiMeta && !submitted && (
            <div className="banner banner-warning" style={{ marginBottom: 18 }}>
              Filled using <strong>{aiMeta.provider}</strong>. Amber-tagged fields need your quick review before pressing Submit. You can also open the <strong>ApplyFlow Chrome Extension Side Panel</strong> on this exact page to test live DOM scanning &amp; filling.
            </div>
          )}

          {submitted ? (
            <div className="banner banner-success stack-sm">
              <strong>Application submitted to sandbox and logged in your Auto-Apply Ledger!</strong>
              <div className="row">
                <Link to="/auto-apply" className="btn btn-primary btn-sm">View in Ledger</Link>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSubmitted(false)}>Test again</button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="stack-md" id="demo-ats-form">
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="full_name" className="field-label">Full name {badgeFor('full_name')}</label>
                  <input id="full_name" name="full_name" className="input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="email" className="field-label">Email address {badgeFor('email')}</label>
                  <input id="email" name="email" type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="phone" className="field-label">Phone number {badgeFor('phone')}</label>
                  <input id="phone" name="phone" type="tel" className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="city" className="field-label">Current city {badgeFor('city')}</label>
                  <input id="city" name="city" className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="linkedin" className="field-label">LinkedIn profile URL {badgeFor('linkedin')}</label>
                  <input id="linkedin" name="linkedin" type="url" className="input" value={form.linkedin} onChange={(e) => setForm({ ...form, linkedin: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="github" className="field-label">GitHub URL {badgeFor('github')}</label>
                  <input id="github" name="github" type="url" className="input" value={form.github} onChange={(e) => setForm({ ...form, github: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="years_of_experience" className="field-label">Total years of experience {badgeFor('years_of_experience')}</label>
                  <input id="years_of_experience" name="years_of_experience" className="input" value={form.years_of_experience} onChange={(e) => setForm({ ...form, years_of_experience: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="current_company" className="field-label">Current company {badgeFor('current_company')}</label>
                  <input id="current_company" name="current_company" className="input" value={form.current_company} onChange={(e) => setForm({ ...form, current_company: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="notice_period" className="field-label">What is your notice period? {badgeFor('notice_period')}</label>
                  <input id="notice_period" name="notice_period" className="input" value={form.notice_period} onChange={(e) => setForm({ ...form, notice_period: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="expected_ctc" className="field-label">Expected CTC (in LPA) {badgeFor('expected_ctc')}</label>
                  <input id="expected_ctc" name="expected_ctc" className="input" value={form.expected_ctc} onChange={(e) => setForm({ ...form, expected_ctc: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="work_authorization" className="field-label">Work authorization {badgeFor('work_authorization')}</label>
                  <input id="work_authorization" name="work_authorization" className="input" value={form.work_authorization} onChange={(e) => setForm({ ...form, work_authorization: e.target.value })} required />
                </div>
                <div className="field">
                  <label htmlFor="willing_to_relocate" className="field-label">Willing to relocate? {badgeFor('willing_to_relocate')}</label>
                  <select id="willing_to_relocate" name="willing_to_relocate" className="select" value={form.willing_to_relocate} onChange={(e) => setForm({ ...form, willing_to_relocate: e.target.value })}>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="Open to discussion">Open to discussion</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="why_join" className="field-label">
                  Why do you want to join {job?.companyName || 'Razorpay'}? {badgeFor('why_join')}
                </label>
                <textarea id="why_join" name="why_join" className="textarea" value={form.why_join} onChange={(e) => setForm({ ...form, why_join: e.target.value })} required />
              </div>

              <div className="field">
                <label htmlFor="resume_upload" className="field-label">Résumé / CV (PDF)</label>
                <input id="resume_upload" name="resume_upload" type="file" accept=".pdf,.doc,.docx,.txt" className="input" />
                <span className="field-hint">Browsers restrict silent file uploads for security — attach your PDF here before final submit.</span>
              </div>

              <div className="row">
                <button type="submit" className="btn btn-primary btn-lg">Submit Application</button>
                <button type="button" className="btn btn-secondary" onClick={() => void handleSimulateAiFill()} disabled={filling}>
                  Re-run AI Fill
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
