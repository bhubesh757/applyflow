import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/adapters.js';

const { detectAdapter, isAppChromeUrl } = globalThis.ApplyFlowAdapters;

test('detectAdapter matches major ATS and job boards', () => {
  assert.equal(detectAdapter('https://boards.greenhouse.io/acme/jobs/123').id, 'greenhouse');
  assert.equal(detectAdapter('https://jobs.lever.co/acme/abc').id, 'lever');
  assert.equal(detectAdapter('https://jobs.ashbyhq.com/linear/xyz').id, 'ashby');
  assert.equal(detectAdapter('https://acme.wd5.myworkdayjobs.com/careers').id, 'workday');
  assert.equal(detectAdapter('https://www.linkedin.com/jobs/view/123').applyKind, 'linkedin_easy_apply');
  assert.equal(detectAdapter('https://www.naukri.com/job-listings-123').applyKind, 'naukri_inline');
  assert.equal(detectAdapter('https://wellfound.com/jobs/999').applyKind, 'wellfound_inline');
  assert.equal(detectAdapter('https://www.foundit.in/job/123').applyKind, 'foundit_inline');
  assert.equal(detectAdapter('http://localhost:4100/demo-ats?job=1').id, 'applyflow_demo');
  assert.equal(detectAdapter('https://careers.randomstartup.com/apply').id, 'generic');
});

test('isAppChromeUrl excludes Demo ATS so extension scans it', () => {
  assert.equal(isAppChromeUrl('http://localhost:4100/auto-apply'), true);
  assert.equal(isAppChromeUrl('http://localhost:4100/preferences'), true);
  assert.equal(isAppChromeUrl('http://localhost:4100/demo-ats?job=1'), false);
  assert.equal(isAppChromeUrl('https://boards.greenhouse.io/acme/jobs/1'), false);
});
