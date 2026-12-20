const DEFAULT_API_BASE = 'http://localhost:4100';

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

async function getSettings() {
  const data = await chrome.storage.local.get(['apiBase', 'authToken']);
  return {
    apiBase: (data.apiBase || DEFAULT_API_BASE).replace(/\/+$/, ''),
    authToken: data.authToken || ''
  };
}

async function apiFetch(path, options = {}) {
  const { apiBase, authToken } = await getSettings();
  const headers = {
    'Content-Type': 'application/json',
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(`${apiBase}${path}`, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
  return json;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'APPLYFLOW_OPEN_FOR_JOB') {
    chrome.storage.local.set({ pendingJob: msg.payload }).catch(() => {});
    if (sender.tab?.windowId && chrome.sidePanel?.open) {
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(() => {});
    }
    sendResponse({ ok: true });
    return true;
  }

  if (msg?.type === 'APPLYFLOW_API') {
    apiFetch(msg.path, msg.options)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  return false;
});
