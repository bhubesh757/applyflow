import { useEffect, useState, FormEvent } from 'react';
import { api } from '../lib/api';
import type { Resume } from '../lib/types';

export function ResumesPage() {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [rawText, setRawText] = useState('');
  const [setPrimary, setSetPrimary] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await api.listResumes();
      setResumes(data.resumes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load résumés.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await api.createResume({ title, targetRole, rawText, setPrimary });
      setTitle('');
      setTargetRole('');
      setRawText('');
      setMessage('Résumé saved, parsed, and synced to your empty profile fields.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save résumé.');
    } finally {
      setSaving(false);
    }
  }

  async function makePrimary(id: string) {
    await api.updateResume(id, { isPrimary: true });
    await load();
  }

  async function removeResume(id: string) {
    await api.deleteResume(id);
    await load();
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Résumés</h1>
          <p className="page-subtitle">
            Upload or paste your résumé text. ApplyFlow extracts contact info, links, skills, and achievements to power AI form filling.
          </p>
        </div>
      </div>

      {message && <div className="banner banner-success">{message}</div>}
      {error && <div className="banner banner-danger">{error}</div>}

      <div className="split-grid">
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">Saved résumés</h2>
            <span className="tag">{resumes.length}</span>
          </div>
          <div className="sheet-body stack-md">
            {loading ? (
              <p className="field-hint">Loading résumés…</p>
            ) : resumes.length === 0 ? (
              <p className="field-hint">No résumés yet. Add one on the right to get started.</p>
            ) : (
              resumes.map((res) => (
                <div key={res.id} className="memory-row stack-sm">
                  <div className="row-between">
                    <div>
                      <div className="row">
                        <strong style={{ fontSize: 15.5 }}>{res.title}</strong>
                        {res.isPrimary && <span className="tag tag-success">Primary</span>}
                        {res.tailoredFrom && <span className="tag tag-info">Tailored</span>}
                      </div>
                      {res.targetRole && <div className="field-hint">{res.targetRole}</div>}
                    </div>
                    <div className="row">
                      {!res.isPrimary && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void makePrimary(res.id)}>
                          Set primary
                        </button>
                      )}
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => void removeResume(res.id)}>
                        Archive
                      </button>
                    </div>
                  </div>
                  {res.parsed.summary && (
                    <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-body)' }}>{res.parsed.summary}</p>
                  )}
                  {res.parsed.skills && res.parsed.skills.length > 0 && (
                    <div className="row">
                      {res.parsed.skills.slice(0, 12).map((s) => (
                        <span key={s} className="tag">{s}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">Add &amp; parse a résumé</h2>
          </div>
          <div className="sheet-body">
            <form onSubmit={handleCreate} className="stack-md">
              <div className="field">
                <label htmlFor="res-file" className="field-label">Upload .txt / .md file (optional)</label>
                <input
                  id="res-file"
                  type="file"
                  accept=".txt,.md"
                  className="input"
                  onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                />
              </div>

              <div className="field">
                <label htmlFor="res-title" className="field-label">Label</label>
                <input
                  id="res-title"
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Full-Stack Master — 2026"
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="res-role" className="field-label">Target role</label>
                <input
                  id="res-role"
                  className="input"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  placeholder="Senior Software Engineer"
                />
              </div>

              <div className="field">
                <label htmlFor="res-text" className="field-label">Résumé text</label>
                <textarea
                  id="res-text"
                  className="textarea"
                  style={{ minHeight: 200 }}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste your full résumé text here (name, contact, LinkedIn, summary, experience bullets, education, skills)..."
                  required
                />
              </div>

              <label className="checkbox-row">
                <input type="checkbox" checked={setPrimary} onChange={(e) => setSetPrimary(e.target.checked)} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>Set as primary résumé</div>
                  <div className="field-hint">Used by default in the Chrome extension side panel.</div>
                </div>
              </label>

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Parsing & saving…' : 'Save & parse résumé'}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
