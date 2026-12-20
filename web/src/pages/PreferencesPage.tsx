import { useEffect, useState, FormEvent } from 'react';
import { api, autoApplyPreferencesCache, savedAnswersCache } from '../lib/api';
import type { AiCapabilities, Preferences, SavedAnswer, StandIn } from '../lib/types';

export function PreferencesPage() {
  const [tab, setTab] = useState<'profile' | 'answers' | 'standins'>(
    window.location.hash === '#answers' ? 'answers' : 'profile'
  );
  const [prefs, setPrefs] = useState<Preferences | null>(null);
  const [ai, setAi] = useState<AiCapabilities | null>(null);
  const [answers, setAnswers] = useState<SavedAnswer[]>([]);
  const [standIns, setStandIns] = useState<StandIn[]>([]);
  const [newQ, setNewQ] = useState('');
  const [newA, setNewA] = useState('');
  const [forgotten, setForgotten] = useState<StandIn | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadAll(force = false) {
    try {
      const [pRes, aRes, sRes] = await Promise.all([
        autoApplyPreferencesCache.get(force),
        savedAnswersCache.get(force),
        api.getStandIns()
      ]);
      setPrefs(pRes.preferences);
      setAi(pRes.ai);
      setAnswers(aRes.answers);
      setStandIns(sRes.standIns);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load preferences.');
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleSavePrefs(e: FormEvent) {
    e.preventDefault();
    if (!prefs) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await api.patchPreferences(prefs);
      setPrefs(res.preferences);
      setAi(res.ai);
      autoApplyPreferencesCache.invalidate();
      setNotice('Preferences saved and synced to your auto-apply facts.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddAnswer(e: FormEvent) {
    e.preventDefault();
    if (!newQ.trim() || !newA.trim()) return;
    await api.createSavedAnswer({ question: newQ.trim(), value: newA.trim(), confirmed: true });
    setNewQ('');
    setNewA('');
    savedAnswersCache.invalidate();
    await loadAll(true);
    setNotice('Answer saved to memory.');
  }

  async function handleConfirmAnswer(id: string) {
    await api.confirmSavedAnswer(id);
    savedAnswersCache.invalidate();
    await loadAll(true);
  }

  async function handleDeleteAnswer(id: string) {
    await api.deleteSavedAnswer(id);
    savedAnswersCache.invalidate();
    await loadAll(true);
  }

  async function handlePromoteStandIn(id: string) {
    await api.promoteStandIn(id);
    savedAnswersCache.invalidate();
    await loadAll(true);
    setNotice('Promoted to your confirmed remembered answers.');
  }

  async function handleForgetStandIn(item: StandIn) {
    setForgotten(item);
    await api.deleteStandIn(item.id);
    await loadAll(true);
  }

  async function handleUndoForget() {
    if (!forgotten) return;
    await api.createSavedAnswer({ question: forgotten.question, value: forgotten.answer, category: 'restored', confirmed: true });
    setForgotten(null);
    savedAnswersCache.invalidate();
    await loadAll(true);
  }

  function setField<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    setPrefs((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">Preferences &amp; Answer Memory</h1>
          <p className="page-subtitle">
            Every field here feeds both the AI answer generator and the Chrome extension form filler.
          </p>
        </div>
      </div>

      {notice && <div className="banner banner-success">{notice}</div>}
      {error && <div className="banner banner-danger">{error}</div>}
      {forgotten && (
        <div className="banner banner-warning row-between">
          <span>Removed suggestion for “{forgotten.question}”.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleUndoForget()}>
            Undo (save as answer)
          </button>
        </div>
      )}

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'profile'} className={`tab-btn${tab === 'profile' ? ' active' : ''}`} onClick={() => setTab('profile')}>
          Profile &amp; AI Settings
        </button>
        <button type="button" role="tab" aria-selected={tab === 'answers'} className={`tab-btn${tab === 'answers' ? ' active' : ''}`} onClick={() => setTab('answers')}>
          Remembered Answers ({answers.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'standins'} className={`tab-btn${tab === 'standins' ? ' active' : ''}`} onClick={() => setTab('standins')}>
          Closest on Other Sites ({standIns.length})
        </button>
      </div>

      {tab === 'profile' && prefs && (
        <form onSubmit={handleSavePrefs} className="stack-lg">
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">Contact &amp; Links</h2>
            </div>
            <div className="sheet-body grid-2">
              <div className="field"><label className="field-label" htmlFor="p-name">Full name</label><input id="p-name" className="input" value={prefs.fullName} onChange={(e) => setField('fullName', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-email">Email</label><input id="p-email" className="input" type="email" value={prefs.email} onChange={(e) => setField('email', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-phone">Phone</label><input id="p-phone" className="input" value={prefs.phone} onChange={(e) => setField('phone', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-city">Current city</label><input id="p-city" className="input" value={prefs.currentCity} onChange={(e) => setField('currentCity', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-country">Country</label><input id="p-country" className="input" value={prefs.country} onChange={(e) => setField('country', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-li">LinkedIn URL</label><input id="p-li" className="input" value={prefs.linkedinUrl} onChange={(e) => setField('linkedinUrl', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-gh">GitHub URL</label><input id="p-gh" className="input" value={prefs.githubUrl} onChange={(e) => setField('githubUrl', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-pf">Portfolio URL</label><input id="p-pf" className="input" value={prefs.portfolioUrl} onChange={(e) => setField('portfolioUrl', e.target.value)} /></div>
            </div>
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">Experience, Education &amp; Availability</h2>
            </div>
            <div className="sheet-body grid-2">
              <div className="field"><label className="field-label" htmlFor="p-role">Current role</label><input id="p-role" className="input" value={prefs.currentRole} onChange={(e) => setField('currentRole', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-comp">Current company</label><input id="p-comp" className="input" value={prefs.currentCompany} onChange={(e) => setField('currentCompany', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-yoe">Years of experience</label><input id="p-yoe" className="input" value={prefs.yearsOfExperience} onChange={(e) => setField('yearsOfExperience', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-edu">Highest education</label><input id="p-edu" className="input" value={prefs.highestEducation} onChange={(e) => setField('highestEducation', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-uni">University / College</label><input id="p-uni" className="input" value={prefs.university} onChange={(e) => setField('university', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-gy">Graduation year</label><input id="p-gy" className="input" value={prefs.graduationYear} onChange={(e) => setField('graduationYear', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-auth">Work authorization</label><input id="p-auth" className="input" value={prefs.workAuthorization} onChange={(e) => setField('workAuthorization', e.target.value)} /></div>
              <div className="field">
                <label className="field-label" htmlFor="p-sp">Requires visa sponsorship?</label>
                <select id="p-sp" className="select" value={prefs.requiresSponsorship} onChange={(e) => setField('requiresSponsorship', e.target.value)}>
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
              <div className="field"><label className="field-label" htmlFor="p-notice">Notice period</label><input id="p-notice" className="input" value={prefs.noticePeriod} onChange={(e) => setField('noticePeriod', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-cctc">Current CTC</label><input id="p-cctc" className="input" value={prefs.currentCtc} onChange={(e) => setField('currentCtc', e.target.value)} /></div>
              <div className="field"><label className="field-label" htmlFor="p-ectc">Expected CTC</label><input id="p-ectc" className="input" value={prefs.expectedCtc} onChange={(e) => setField('expectedCtc', e.target.value)} /></div>
              <div className="field">
                <label className="field-label" htmlFor="p-wt">Preferred work type</label>
                <select id="p-wt" className="select" value={prefs.preferredWorkType} onChange={(e) => setField('preferredWorkType', e.target.value)}>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                  <option value="On-site">On-site</option>
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="p-reloc">Willing to relocate?</label>
                <select id="p-reloc" className="select" value={prefs.willingToRelocate} onChange={(e) => setField('willingToRelocate', e.target.value)}>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                  <option value="Open to discussion">Open to discussion</option>
                </select>
              </div>
            </div>
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">AI Answer Engine &amp; Safety Gate</h2>
              <span className="tag tag-info">Active: {ai?.activeDefault || 'local'}</span>
            </div>
            <div className="sheet-body stack-md">
              <div className="field" style={{ maxWidth: 340 }}>
                <label className="field-label" htmlFor="p-ai">AI Provider</label>
                <select id="p-ai" className="select" value={prefs.aiProvider} onChange={(e) => setField('aiProvider', e.target.value as Preferences['aiProvider'])}>
                  <option value="auto">Auto (use configured LLM key, else local grounded)</option>
                  <option value="local">Local résumé-grounded engine only (no external API)</option>
                  <option value="gemini">Google Gemini {ai?.configuredProviders.gemini ? '✓' : '(set GEMINI_API_KEY)'}</option>
                  <option value="openai">OpenAI {ai?.configuredProviders.openai ? '✓' : '(set OPENAI_API_KEY)'}</option>
                  <option value="anthropic">Anthropic Claude {ai?.configuredProviders.anthropic ? '✓' : '(set ANTHROPIC_API_KEY)'}</option>
                </select>
              </div>

              <label className="checkbox-row">
                <input type="checkbox" checked={prefs.reviewBeforeSubmit} onChange={(e) => setField('reviewBeforeSubmit', e.target.checked)} />
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>Pause for human review before submit (Recommended)</div>
                  <div className="field-hint">Flags AI-drafted open-ended answers and file uploads as “Needs review” instead of submitting automatically.</div>
                </div>
              </label>

              <div>
                <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
                  {saving ? 'Saving…' : 'Save preferences'}
                </button>
              </div>
            </div>
          </section>
        </form>
      )}

      {tab === 'answers' && (
        <div className="stack-lg">
          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">Add a remembered answer</h2>
            </div>
            <div className="sheet-body">
              <form onSubmit={handleAddAnswer} className="stack-md">
                <div className="field">
                  <label htmlFor="new-q" className="field-label">Question</label>
                  <input id="new-q" className="input" value={newQ} onChange={(e) => setNewQ(e.target.value)} placeholder="e.g. What is your notice period?" required />
                </div>
                <div className="field">
                  <label htmlFor="new-a" className="field-label">Your answer</label>
                  <textarea id="new-a" className="textarea" style={{ minHeight: 80 }} value={newA} onChange={(e) => setNewA(e.target.value)} placeholder="e.g. 30 days (negotiable to 15 days)" required />
                </div>
                <div>
                  <button type="submit" className="btn btn-primary">Save answer</button>
                </div>
              </form>
            </div>
          </section>

          <section className="sheet">
            <div className="sheet-header">
              <h2 className="sheet-title">Saved answers</h2>
              <span className="tag">{answers.length}</span>
            </div>
            <div className="sheet-body stack-md">
              {answers.length === 0 ? (
                <p className="field-hint">No remembered answers saved yet.</p>
              ) : (
                answers.map((ans) => (
                  <div key={ans.id} className="memory-row">
                    <div className="row-between">
                      <div className="memory-question">{ans.question}</div>
                      <div className="row">
                        <span className={`tag${ans.confirmed ? ' tag-success' : ' tag-warning'}`}>
                          {ans.confirmed ? 'Confirmed' : 'Needs confirm'}
                        </span>
                        {!ans.confirmed && (
                          <button type="button" className="btn btn-emerald btn-sm" onClick={() => void handleConfirmAnswer(ans.id)}>
                            Confirm
                          </button>
                        )}
                        <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleDeleteAnswer(ans.id)}>
                          Delete
                        </button>
                      </div>
                    </div>
                    <div className="memory-value">{ans.value}</div>
                    <div className="field-hint" style={{ marginTop: 6 }}>Used {ans.uses} times · {ans.category}</div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'standins' && (
        <section className="sheet">
          <div className="sheet-header">
            <h2 className="sheet-title">Closest answers from other sites</h2>
            <span className="tag">{standIns.length}</span>
          </div>
          <div className="sheet-body stack-md">
            <p className="field-hint" style={{ margin: 0 }}>
              When a job board asks a new question without an exact saved answer, ApplyFlow keeps the closest similar answer used on another site. Promote it to make it permanent, or forget it.
            </p>
            {standIns.length === 0 ? (
              <p className="field-hint">No cross-site suggestions waiting for review.</p>
            ) : (
              standIns.map((s) => (
                <div key={s.id} className="memory-row">
                  <div className="row-between">
                    <div className="memory-question">{s.question}</div>
                    <span className="tag">{s.site}</span>
                  </div>
                  <div className="memory-value">{s.answer}</div>
                  <div className="row-between" style={{ marginTop: 10 }}>
                    <span className="field-hint">Used {s.uses} time(s) · suggested by {s.chosenBy === 'you' ? 'you' : 'ApplyFlow'}</span>
                    <div className="row">
                      <button type="button" className="btn btn-emerald btn-sm" onClick={() => void handlePromoteStandIn(s.id)}>
                        This is my answer
                      </button>
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => void handleForgetStandIn(s)}>
                        Forget
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
