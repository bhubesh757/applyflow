import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, autoApplyHistoryCache } from '../lib/api';
import { isExtensionBridgePresent } from '../lib/bridge';
import { FillDemo } from '../components/FillDemo';
import { ApplyKindLabel, StatusTag } from '../components/StatusTag';
import type { AutoApplyHistoryItem, ExtensionState, Resume } from '../lib/types';

export function AutoApplyPage() {
  const [history, setHistory] = useState<AutoApplyHistoryItem[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [extState, setExtState] = useState<ExtensionState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pairingToken, setPairingToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const bridgeHere = isExtensionBridgePresent();

  async function loadAll(force = false) {
    setError('');
    setLoading(true);
    try {
      const [histRes, resRes, extRes] = await Promise.all([
        autoApplyHistoryCache.get(force),
        api.listResumes(),
        api.getExtensionState()
      ]);
      setHistory(histRes.history);
      setResumes(resRes.resumes);
      setExtState(extRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load auto-apply workspace.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleGenerateToken() {
    const res = await api.issueExtensionToken();
    setPairingToken(res.token);
    setCopied(false);
  }

  async function copyToken() {
    if (!pairingToken) return;
    await navigator.clipboard.writeText(pairingToken);
    setCopied(true);
  }

  async function markStatus(id: string, status: 'submitted' | 'declared') {
    await api.updateHistory(id, { status });
    await loadAll(true);
  }

  const extDone = bridgeHere || Boolean(extState?.installed);
  const baseResumes = resumes.filter((r) => !r.tailoredFrom);
  const resumeDone = baseResumes.length > 0;
  const applyDone = history.length > 0;

  const questSteps = [
    {
      id: 'extension',
      title: 'Chrome extension',
      done: extDone,
      desc: extDone
        ? bridgeHere
          ? 'Active in this browser tab. Ready to scan and fill forms.'
          : `Paired${extState?.version ? ` (v${extState.version})` : ''}. Open any job page to start.`
        : 'Load extension/dist as an unpacked extension in chrome://extensions, then pair it below.'
    },
    {
      id: 'resume',
      title: 'A résumé on file',
      done: resumeDone,
      desc: resumeDone
        ? `${baseResumes.length} master ${baseResumes.length === 1 ? 'résumé' : 'résumés'} ready for matching and AI drafting.`
        : 'Import or paste your résumé so ApplyFlow can parse skills, experience, and contact info.'
    },
    {
      id: 'apply',
      title: 'Your first application',
      done: applyDone,
      desc: applyDone
        ? `${history.length} ${history.length === 1 ? 'application' : 'applications'} recorded in your ledger.`
        : 'Test the live Demo ATS form or open any job posting with the Chrome side panel.'
    }
  ];

  const firstPendingIdx = questSteps.findIndex((s) => !s.done);
  const doneCount = questSteps.filter((s) => s.done).length;
  const reviewCount = history.filter((h) => h.status === 'needs_review').length;
  const submittedCount = history.filter((h) => h.status === 'submitted' || h.status === 'declared').length;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Auto Apply</h1>
          <p className="page-subtitle">
            Manage your Chrome side panel companion, résumé memory, and every job application you fill with AI.
          </p>
        </div>
        <div className="row">
          <Link to="/demo-ats" className="btn btn-primary" id="launch-demo-ats-btn">
            Test Live Demo ATS
          </Link>
          <Link to="/preferences" className="btn btn-secondary">
            Answer Memory
          </Link>
        </div>
      </div>

      {error && <div className="banner banner-danger">{error}</div>}

      {/* Metrics Strip */}
      <div className="grid-3">
        <div className="metric-card">
          <div className="metric-value">{history.length}</div>
          <div className="metric-label">Total tracked runs</div>
        </div>
        <div className="metric-card">
          <div className="metric-value">{submittedCount}</div>
          <div className="metric-label">Submitted applications</div>
        </div>
        <div className="metric-card">
          <div className="metric-value" style={{ color: reviewCount > 0 ? 'var(--amber-ink)' : 'var(--forest)' }}>
            {reviewCount}
          </div>
          <div className="metric-label">Paused for your review</div>
        </div>
      </div>

      {/* Main split: Interactive Demo + Setup Quest */}
      <div className="split-grid">
        <section className="sheet" aria-labelledby="demo-heading">
          <div className="sheet-header">
            <h2 id="demo-heading" className="sheet-title">How ApplyFlow fills a job form</h2>
            <span className="tag tag-success">Human-in-the-loop</span>
          </div>
          <div className="sheet-body stack-md">
            <FillDemo />
            <div className="row-between">
              <span className="field-hint">
                Works on Greenhouse, Lever, Ashby, Workday, LinkedIn Easy Apply, Indeed, Naukri, Wellfound, Foundit, and generic forms.
              </span>
              <Link to="/demo-ats" className="btn btn-secondary btn-sm">Open interactive form →</Link>
            </div>
          </div>
        </section>

        <aside className="sheet" aria-labelledby="setup-heading" id="setup-quest">
          <div className="sheet-header">
            <h2 id="setup-heading" className="sheet-title">Your setup</h2>
            <span className={`tag${doneCount === 3 ? ' tag-success' : ''}`}>
              {doneCount} of {questSteps.length} done
            </span>
          </div>
          <ol className="quest-list">
            {questSteps.map((step, i) => {
              const isNext = i === firstPendingIdx;
              return (
                <li key={step.id} className={`quest-item${isNext ? ' next' : ''}`}>
                  <span className={`quest-badge${step.done ? ' done' : isNext ? ' next' : ''}`} aria-hidden="true">
                    {step.done ? '✓' : i + 1}
                  </span>
                  <div>
                    <div className="quest-item-title">{step.title}</div>
                    <p className="quest-item-desc">{step.desc}</p>
                    {isNext && step.id === 'resume' && (
                      <div style={{ marginTop: 10 }}>
                        <Link to="/resumes" className="btn btn-primary btn-sm">Import a résumé</Link>
                      </div>
                    )}
                    {isNext && step.id === 'apply' && (
                      <div style={{ marginTop: 10 }}>
                        <Link to="/demo-ats" className="btn btn-primary btn-sm">Try Demo ATS</Link>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border)', background: 'var(--surface-soft)' }}>
            <div className="stack-sm">
              <strong style={{ fontSize: 13.5 }}>Pair Chrome Extension</strong>
              <p className="field-hint" style={{ margin: 0 }}>
                Generate a personal extension token and paste it into the ApplyFlow side panel settings (or open <span className="mono">chrome://extensions</span> → Load unpacked → <span className="mono">extension/dist</span>).
              </p>
              <div className="row">
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleGenerateToken} id="generate-ext-token-btn">
                  {pairingToken ? 'Regenerate token' : 'Generate pairing token'}
                </button>
                {pairingToken && (
                  <button type="button" className="btn btn-emerald btn-sm" onClick={copyToken}>
                    {copied ? 'Copied!' : 'Copy token'}
                  </button>
                )}
              </div>
              {pairingToken && (
                <code className="mono" style={{ display: 'block', padding: '8px 10px', background: '#fff', border: '1px solid var(--border)', borderRadius: 6, wordBreak: 'break-all' }}>
                  {pairingToken}
                </code>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Application History Ledger */}
      <section className="sheet" aria-labelledby="ledger-heading" id="apply-ledger">
        <div className="sheet-header">
          <div className="row">
            <h2 id="ledger-heading" className="sheet-title">Recent auto applications</h2>
            <span className="tag">{history.length}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadAll(true)}>
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="sheet-body field-hint">Loading application history…</div>
        ) : history.length === 0 ? (
          <div className="sheet-body stack-sm" style={{ textAlign: 'center', padding: '42px 24px' }}>
            <strong style={{ fontSize: 16 }}>No applications yet</strong>
            <p className="field-hint" style={{ margin: '0 auto', maxWidth: 420 }}>
              Run the AI autofiller on the built-in Demo ATS form or open any job posting in Chrome with the ApplyFlow extension.
            </p>
            <div style={{ marginTop: 8 }}>
              <Link to="/demo-ats" className="btn btn-primary btn-sm">Launch Demo ATS</Link>
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Role &amp; Company</th>
                  <th>Source</th>
                  <th>Fields Filled</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {history.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{item.jobTitle}</div>
                      <div className="field-hint">{item.company}</div>
                      {item.note && (
                        <div style={{ fontSize: 12.5, color: 'var(--ink-body)', marginTop: 4 }}>{item.note}</div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: 13.5 }}>{item.site}</div>
                      <div className="field-hint">{ApplyKindLabel(item.applyKind)}</div>
                    </td>
                    <td className="mono">
                      {item.fieldsFilled} / {item.fieldsTotal}
                      {item.needsReviewCount > 0 && (
                        <div style={{ fontSize: 11.5, color: 'var(--amber-ink)' }}>
                          {item.needsReviewCount} to review
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusTag status={item.status} />
                    </td>
                    <td>
                      <div className="row">
                        {item.status === 'needs_review' && (
                          <button
                            type="button"
                            className="btn btn-emerald btn-sm"
                            onClick={() => void markStatus(item.id, 'submitted')}
                          >
                            Mark submitted
                          </button>
                        )}
                        <Link
                          to={item.applyUrl.startsWith('/') ? item.applyUrl : '/demo-ats'}
                          className="btn btn-secondary btn-sm"
                        >
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
