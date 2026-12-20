(function () {
  const EXT_VERSION = '1.0.0';
  const EXT_ATTR = 'data-applyflow-ext';
  const EXT_ACK_ATTR = 'data-applyflow-ext-ack';
  const OPEN_FOR_JOB_EVENT = 'applyflow:open-for-job';

  const adapters = globalThis.ApplyFlowAdapters;

  // 1. Mark extension presence for the ApplyFlow web app bridge
  const isLocalHost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  if (isLocalHost) {
    document.documentElement.setAttribute(EXT_ATTR, EXT_VERSION);
    document.documentElement.setAttribute(EXT_ACK_ATTR, '1');

    document.addEventListener(OPEN_FOR_JOB_EVENT, (evt) => {
      try {
        evt.preventDefault();
        const detail = typeof evt.detail === 'string' ? JSON.parse(evt.detail) : evt.detail;
        chrome.runtime.sendMessage({ type: 'APPLYFLOW_OPEN_FOR_JOB', payload: detail }).catch(() => {});
      } catch {
        // Ignore malformed payloads
      }
    });
  }

  function isVisible(el) {
    if (!el || el.disabled) return false;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function scanFields() {
    const adapter = adapters.detectAdapter(window.location.href);
    const elements = Array.from(document.querySelectorAll('input, textarea, select'));
    const fields = [];
    let counter = 0;

    for (const el of elements) {
      if (!isVisible(el)) continue;
      // Avoid scanning ApplyFlow login/settings inputs unless on /demo-ats
      if (adapters.isAppChromeUrl(window.location.href)) continue;

      const tag = el.tagName.toLowerCase();
      const inputType = tag === 'select' ? 'select' : tag === 'textarea' ? 'textarea' : (el.getAttribute('type') || 'text').toLowerCase();
      if (inputType === 'password' || inputType === 'search') continue;

      if (!el.dataset.applyflowFieldId) {
        el.dataset.applyflowFieldId = el.id || el.name || `af_field_${++counter}`;
      }
      const fid = el.dataset.applyflowFieldId;
      const options =
        tag === 'select'
          ? Array.from(el.options).map((o) => adapters.cleanText(o.textContent || o.value)).filter(Boolean)
          : undefined;

      fields.push({
        id: fid,
        name: el.getAttribute('name') || '',
        label: adapters.getFieldLabel(el, document),
        placeholder: el.getAttribute('placeholder') || '',
        ariaLabel: el.getAttribute('aria-label') || '',
        type: inputType,
        required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
        options
      });
    }

    const heading = document.querySelector('h1');
    return {
      adapter,
      pageTitle: document.title,
      jobTitle: heading ? adapters.cleanText(heading.textContent) : document.title,
      url: window.location.href,
      fields
    };
  }

  function setNativeValue(el, value) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'select') {
      const target = String(value).toLowerCase();
      const match = Array.from(el.options).find(
        (o) =>
          o.value.toLowerCase() === target ||
          (o.textContent || '').trim().toLowerCase() === target ||
          (o.textContent || '').trim().toLowerCase().includes(target)
      );
      if (match) {
        el.value = match.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      return false;
    }

    const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  function highlightField(el, needsReview) {
    el.style.outline = needsReview ? '2px solid #d97706' : '2px solid #16a34a';
    el.style.outlineOffset = '1px';
    el.style.backgroundColor = needsReview ? '#fffbeb' : '#f0fdf4';
  }

  function fillFields(answers) {
    let applied = 0;
    let flagged = 0;
    for (const ans of answers || []) {
      const el =
        document.querySelector(`[data-applyflow-field-id="${CSS.escape(ans.id)}"]`) ||
        document.getElementById(ans.id) ||
        document.querySelector(`[name="${CSS.escape(ans.id)}"]`);
      if (!el) continue;
      if (el.type === 'file') {
        highlightField(el, true);
        flagged++;
        continue;
      }
      if (!ans.value || !String(ans.value).trim()) {
        if (ans.needsReview) {
          highlightField(el, true);
          flagged++;
        }
        continue;
      }
      const ok = setNativeValue(el, ans.value);
      if (ok) {
        highlightField(el, Boolean(ans.needsReview));
        applied++;
        if (ans.needsReview) flagged++;
      }
    }
    return { applied, flagged };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'APPLYFLOW_SCAN_FORM') {
      sendResponse(scanFields());
      return true;
    }
    if (msg?.type === 'APPLYFLOW_FILL_FORM') {
      sendResponse(fillFields(msg.answers));
      return true;
    }
    return false;
  });
})();
