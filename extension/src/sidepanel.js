const state = {
  activeTab: null,
  scan: null,
  answers: [],
  provider: ''
};

const $ = (id) => document.getElementById(id);

function showBanner(text) {
  const el = $('status-banner');
  el.textContent = text;
  el.classList.remove('hidden');
}

function apiCall(path, options = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'APPLYFLOW_API', path, options }, (resp) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (!resp?.ok) return reject(new Error(resp?.error || 'Request failed'));
      resolve(resp.data);
    });
  });
}

function sendTabMessage(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (resp) => {
      if (chrome.runtime.lastError) return reject(new Error('Refresh this tab so the content script can attach.'));
      resolve(resp);
    });
  });
}

async function init() {
  const stored = await chrome.storage.local.get(['apiBase', 'authToken']);
  if (stored.apiBase) $('api-base').value = stored.apiBase;
  if (stored.authToken) {
    await connectWithExisting();
  }
}

async function connectWithExisting() {
  try {
    const sess = await apiCall('/api/auth/get-session');
    if (!sess?.user) throw new Error('Token expired or invalid.');
    await apiCall('/jobs/extension-arrival', {
      method: 'POST',
      body: JSON.stringify({ version: '1.0.0' })
    }).catch(() => {});

    const { resumes } = await apiCall('/api/resumes');
    const select = $('resume-select');
    select.innerHTML = '';
    for (const r of resumes || []) {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = `${r.title}${r.isPrimary ? ' (Primary)' : ''}`;
      select.appendChild(opt);
    }

    $('conn-badge').textContent = 'Connected';
    $('conn-badge').className = 'tag tag-success';
    $('pair-view').classList.add('hidden');
    $('work-view').classList.remove('hidden');
    showBanner(`Signed in as ${sess.user.displayName}. Open any job form and click Scan Form.`);
  } catch (err) {
    $('pair-error').textContent = err.message;
    $('pair-error').classList.remove('hidden');
    $('conn-badge').textContent = 'Disconnected';
    $('conn-badge').className = 'tag';
  }
}

$('save-pair-btn').addEventListener('click', async () => {
  $('pair-error').classList.add('hidden');
  const apiBase = $('api-base').value.trim().replace(/\/+$/, '');
  const authToken = $('auth-token').value.trim();
  if (!apiBase || !authToken) {
    $('pair-error').textContent = 'Enter both Server URL and Pairing Token.';
    $('pair-error').classList.remove('hidden');
    return;
  }
  await chrome.storage.local.set({ apiBase, authToken });
  await connectWithExisting();
});

$('disconnect-btn').addEventListener('click', async () => {
  await chrome.storage.local.remove(['authToken']);
  $('work-view').classList.add('hidden');
  $('pair-view').classList.remove('hidden');
  $('conn-badge').textContent = 'Disconnected';
  $('conn-badge').className = 'tag';
});

$('scan-btn').addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active browser tab found.');
    state.activeTab = tab;
    const scan = await sendTabMessage(tab.id, { type: 'APPLYFLOW_SCAN_FORM' });
    state.scan = scan;
    state.answers = [];

    $('adapter-name').textContent = scan.adapter?.name || 'Job Form';
    $('page-title').textContent = scan.jobTitle || tab.title || '';
    $('fields-card').classList.remove('hidden');
    $('fields-summary').textContent = `${scan.fields.length} form fields detected`;
    $('ai-fill-btn').disabled = scan.fields.length === 0;
    $('apply-page-btn').disabled = true;
    $('mark-submitted-btn').disabled = true;

    const list = $('fields-list');
    list.innerHTML = '';
    for (const f of scan.fields) {
      const div = document.createElement('div');
      div.className = 'field-item';
      div.innerHTML = `<div class="row-between"><strong>${escapeHtml(f.label || f.name || f.id)}</strong><span class="tag">${escapeHtml(f.type)}</span></div>`;
      list.appendChild(div);
    }
    showBanner(`Detected ${scan.fields.length} fields on ${scan.adapter?.name}. Click "AI Draft" to generate answers.`);
  } catch (err) {
    showBanner(err.message);
  }
});

$('ai-fill-btn').addEventListener('click', async () => {
  if (!state.scan) return;
  try {
    $('ai-fill-btn').disabled = true;
    $('ai-fill-btn').textContent = 'Drafting…';
    const res = await apiCall('/api/auto-apply/ai-fill', {
      method: 'POST',
      body: JSON.stringify({
        resumeId: $('resume-select').value || null,
        jobContext: {
          jobTitle: state.scan.jobTitle,
          site: state.scan.adapter?.name,
          url: state.scan.url
        },
        fields: state.scan.fields
      })
    });
    state.answers = res.answers || [];
    state.provider = res.provider || 'local';
    $('provider-badge').textContent = state.provider;
    renderDraftAnswers();
    $('apply-page-btn').disabled = false;
    $('mark-submitted-btn').disabled = false;
    showBanner(`Drafted ${res.stats.filled}/${res.stats.total} answers (${res.stats.needsReview} need review).`);
  } catch (err) {
    showBanner(`AI draft failed: ${err.message}`);
  } finally {
    $('ai-fill-btn').disabled = false;
    $('ai-fill-btn').textContent = '2. AI Draft';
  }
});

function renderDraftAnswers() {
  const list = $('fields-list');
  list.innerHTML = '';
  state.answers.forEach((ans, idx) => {
    const div = document.createElement('div');
    div.className = `field-item${ans.needsReview ? ' review' : ''}`;
    div.innerHTML = `
      <div class="row-between" style="margin-bottom:4px">
        <strong>${escapeHtml(ans.label)}</strong>
        <span class="tag ${ans.needsReview ? 'tag-warning' : 'tag-success'}">
          ${ans.needsReview ? 'Review' : 'OK'} · ${Math.round((ans.confidence || 0) * 100)}%
        </span>
      </div>
      <textarea class="textarea" data-idx="${idx}">${escapeHtml(ans.value || '')}</textarea>
      <div class="row-between" style="margin-top:4px">
        <span class="muted small" style="margin:0">${escapeHtml(ans.source)}</span>
        <button type="button" class="btn btn-secondary btn-sm save-ans-btn" data-idx="${idx}">Save Answer</button>
      </div>
    `;
    list.appendChild(div);
  });

  list.querySelectorAll('textarea').forEach((ta) => {
    ta.addEventListener('input', (e) => {
      const i = Number(e.target.dataset.idx);
      state.answers[i].value = e.target.value;
    });
  });

  list.querySelectorAll('.save-ans-btn').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      const i = Number(e.target.dataset.idx);
      const a = state.answers[i];
      if (!a.value.trim()) return;
      await apiCall('/api/auto-apply/saved-answers', {
        method: 'POST',
        body: JSON.stringify({ question: a.label, value: a.value, confirmed: true })
      });
      e.target.textContent = 'Saved ✓';
    });
  });
}

$('apply-page-btn').addEventListener('click', async () => {
  if (!state.activeTab?.id) return;
  try {
    const result = await sendTabMessage(state.activeTab.id, {
      type: 'APPLYFLOW_FILL_FORM',
      answers: state.answers
    });
    const status = result.flagged > 0 ? 'needs_review' : 'filling';
    await apiCall('/api/auto-apply/history', {
      method: 'POST',
      body: JSON.stringify({
        resumeId: $('resume-select').value || null,
        jobTitle: state.scan.jobTitle || 'Job Application',
        company: state.scan.adapter?.host || 'External',
        site: state.scan.adapter?.name || 'Web',
        applyUrl: state.scan.url,
        applyKind: state.scan.adapter?.applyKind || 'ats_form',
        status,
        fieldsTotal: state.answers.length,
        fieldsFilled: result.applied,
        needsReviewCount: result.flagged,
        note: `Extension filled ${result.applied} fields via ${state.provider}. ${result.flagged > 0 ? 'Review amber-highlighted fields before submitting.' : ''}`
      })
    }).catch(() => {});
    showBanner(`Filled ${result.applied} fields on page! ${result.flagged} highlighted for review.`);
  } catch (err) {
    showBanner(err.message);
  }
});

$('mark-submitted-btn').addEventListener('click', async () => {
  if (!state.scan) return;
  await apiCall('/api/auto-apply/history', {
    method: 'POST',
    body: JSON.stringify({
      resumeId: $('resume-select').value || null,
      jobTitle: state.scan.jobTitle || 'Job Application',
      company: state.scan.adapter?.host || 'External',
      site: state.scan.adapter?.name || 'Web',
      applyUrl: state.scan.url,
      applyKind: state.scan.adapter?.applyKind || 'ats_form',
      status: 'declared',
      fieldsTotal: state.answers.length,
      fieldsFilled: state.answers.filter((a) => a.value?.trim()).length,
      needsReviewCount: 0,
      note: 'Marked submitted from Chrome side panel.'
    })
  });
  showBanner('Logged in your ApplyFlow Application Ledger!');
});

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

void init();
