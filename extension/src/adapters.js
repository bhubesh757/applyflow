(function (globalScope) {
  const ADAPTERS = [
    { id: 'applyflow_demo', name: 'ApplyFlow Demo ATS', applyKind: 'ats_form', match: (u) => /\/demo-ats/.test(u.pathname) },
    { id: 'greenhouse', name: 'Greenhouse', applyKind: 'ats_form', match: (u) => /greenhouse\.io$/i.test(u.hostname) },
    { id: 'lever', name: 'Lever', applyKind: 'ats_form', match: (u) => /lever\.co$/i.test(u.hostname) },
    { id: 'ashby', name: 'Ashby', applyKind: 'ats_form', match: (u) => /ashbyhq\.com$/i.test(u.hostname) },
    { id: 'workday', name: 'Workday', applyKind: 'ats_form', match: (u) => /myworkdayjobs\.com$/i.test(u.hostname) },
    { id: 'linkedin', name: 'LinkedIn Easy Apply', applyKind: 'linkedin_easy_apply', match: (u) => /linkedin\.com$/i.test(u.hostname) },
    { id: 'indeed', name: 'Indeed Quick Apply', applyKind: 'indeed_quick_apply', match: (u) => /indeed\.com$/i.test(u.hostname) },
    { id: 'naukri', name: 'Naukri Inline', applyKind: 'naukri_inline', match: (u) => /naukri\.com$/i.test(u.hostname) },
    { id: 'wellfound', name: 'Wellfound Inline', applyKind: 'wellfound_inline', match: (u) => /wellfound\.com$/i.test(u.hostname) },
    { id: 'foundit', name: 'Foundit Inline', applyKind: 'foundit_inline', match: (u) => /foundit\.in$/i.test(u.hostname) },
    { id: 'glassdoor', name: 'Glassdoor Inline', applyKind: 'glassdoor_inline', match: (u) => /glassdoor\.(com|co\.in)$/i.test(u.hostname) }
  ];

  function detectAdapter(rawUrl) {
    try {
      const u = new URL(rawUrl);
      for (const a of ADAPTERS) {
        if (a.match(u)) {
          return { id: a.id, name: a.name, applyKind: a.applyKind, host: u.hostname };
        }
      }
      return { id: 'generic', name: 'Generic Job Form', applyKind: 'ats_form', host: u.hostname };
    } catch {
      return { id: 'generic', name: 'Generic Job Form', applyKind: 'ats_form', host: 'unknown' };
    }
  }

  function cleanText(str) {
    return String(str || '').replace(/\s+/g, ' ').trim();
  }

  function getFieldLabel(el, doc) {
    if (!el) return '';
    if (el.id) {
      const forLabel = doc.querySelector(`label[for="${CSS.escape ? CSS.escape(el.id) : el.id}"]`);
      if (forLabel) {
        // Strip badge spans inside label if present
        const clone = forLabel.cloneNode(true);
        clone.querySelectorAll('.tag').forEach((n) => n.remove());
        const txt = cleanText(clone.textContent);
        if (txt) return txt;
      }
    }
    const parentLabel = el.closest && el.closest('label');
    if (parentLabel) {
      const txt = cleanText(parentLabel.textContent);
      if (txt) return txt;
    }
    const aria = el.getAttribute && el.getAttribute('aria-label');
    if (aria) return cleanText(aria);

    const labelledBy = el.getAttribute && el.getAttribute('aria-labelledby');
    if (labelledBy && doc.getElementById) {
      const ref = doc.getElementById(labelledBy);
      if (ref) return cleanText(ref.textContent);
    }

    const placeholder = el.getAttribute && el.getAttribute('placeholder');
    if (placeholder) return cleanText(placeholder);

    return cleanText(el.name || el.id || '');
  }

  function isAppChromeUrl(rawUrl) {
    try {
      const u = new URL(rawUrl);
      return (
        (u.hostname === 'localhost' || u.hostname === '127.0.0.1') &&
        !u.pathname.startsWith('/demo-ats')
      );
    } catch {
      return false;
    }
  }

  const api = { ADAPTERS, detectAdapter, getFieldLabel, cleanText, isAppChromeUrl };
  globalScope.ApplyFlowAdapters = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
