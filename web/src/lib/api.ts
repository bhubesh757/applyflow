import type {
  AiCapabilities,
  AiFillAnswer,
  AiFillField,
  AutoApplyHistoryItem,
  ExtensionState,
  HistoryStatus,
  Job,
  Preferences,
  Resume,
  SavedAnswer,
  StandIn,
  User
} from './types';

const API_BASE = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE || '').replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'applyflow:auth-token';

export function setAuthToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getApiBase(): string {
  return API_BASE || window.location.origin;
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {})
    },
    ...init
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

// TTL Cache matching our REA design (60s history/answers, 5m preferences)
function createCache<T>(fetcher: () => Promise<T>, ttlMs: number) {
  let value: T | null = null;
  let fetchedAt = 0;
  return {
    async get(force = false): Promise<T> {
      if (!force && value !== null && Date.now() - fetchedAt < ttlMs) return value;
      const next = await fetcher();
      value = next;
      fetchedAt = Date.now();
      return next;
    },
    invalidate() {
      value = null;
      fetchedAt = 0;
    }
  };
}

export const api = {
  // Auth
  getSession: () => req<{ session: { id: string } | null; user: User | null }>('/api/auth/get-session'),
  getProviders: () => req<{ email: boolean; demo: boolean; ai: AiCapabilities }>('/api/auth/enabled-providers'),
  register: async (body: { email: string; password: string; displayName: string }) => {
    const res = await req<{ user: User; token: string }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  login: async (body: { email: string; password: string }) => {
    const res = await req<{ user: User; token: string }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  demoLogin: async () => {
    const res = await req<{ user: User; token: string }>('/api/auth/demo', { method: 'POST' });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  issueExtensionToken: () =>
    req<{ token: string; expiresAt: string; user: User }>('/api/auth/extension-token', { method: 'POST' }),
  logout: async () => {
    const res = await req<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
    return res;
  },

  // Résumés
  listResumes: () => req<{ resumes: Resume[] }>('/api/resumes'),
  createResume: (body: { title: string; rawText: string; fileName?: string; targetRole?: string; setPrimary?: boolean }) =>
    req<{ resume: Resume }>('/api/resumes', { method: 'POST', body: JSON.stringify(body) }),
  updateResume: (id: string, body: Partial<Pick<Resume, 'title' | 'rawText' | 'isPrimary' | 'targetRole'>>) =>
    req<{ resume: Resume }>(`/api/resumes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  tailorResume: (id: string, jobId: string) =>
    req<{ resume: Resume }>(`/api/resumes/${encodeURIComponent(id)}/tailor`, { method: 'POST', body: JSON.stringify({ jobId }) }),
  deleteResume: (id: string) => req<{ ok: boolean }>(`/api/resumes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Auto-Apply
  getHistory: () => req<{ history: AutoApplyHistoryItem[] }>('/api/auto-apply/history'),
  addHistory: (body: {
    jobId?: string | null;
    resumeId?: string | null;
    jobTitle: string;
    company: string;
    site: string;
    applyUrl: string;
    applyKind?: string;
    status: HistoryStatus;
    fieldsTotal?: number;
    fieldsFilled?: number;
    needsReviewCount?: number;
    durationMs?: number;
    note?: string;
  }) => req<{ id: string }>('/api/auto-apply/history', { method: 'POST', body: JSON.stringify(body) }),
  updateHistory: (id: string, body: { status?: HistoryStatus; note?: string }) =>
    req<{ ok: boolean }>(`/api/auto-apply/history/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),

  getPreferences: () => req<{ preferences: Preferences; ai: AiCapabilities }>('/api/auto-apply/preferences'),
  patchPreferences: (body: Partial<Preferences>) =>
    req<{ preferences: Preferences; ai: AiCapabilities }>('/api/auto-apply/preferences', {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),

  getSavedAnswers: () => req<{ answers: SavedAnswer[] }>('/api/auto-apply/saved-answers/all'),
  createSavedAnswer: (body: { question: string; value: string; category?: string; confirmed?: boolean }) =>
    req<{ id: string }>('/api/auto-apply/saved-answers', { method: 'POST', body: JSON.stringify(body) }),
  patchSavedAnswer: (id: string, value: string) =>
    req<{ ok: boolean }>(`/api/auto-apply/saved-answers/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ value })
    }),
  confirmSavedAnswer: (id: string) =>
    req<{ ok: boolean }>(`/api/auto-apply/saved-answers/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  deleteSavedAnswer: (id: string) =>
    req<{ ok: boolean }>(`/api/auto-apply/saved-answers/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getStandIns: () => req<{ standIns: StandIn[] }>('/api/auto-apply/stand-ins'),
  promoteStandIn: (id: string) =>
    req<{ ok: boolean; savedAnswerId: string }>(`/api/auto-apply/stand-ins/${encodeURIComponent(id)}/promote`, { method: 'POST' }),
  deleteStandIn: (id: string) =>
    req<{ ok: boolean }>(`/api/auto-apply/stand-ins/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  aiFill: (body: {
    resumeId?: string | null;
    jobContext?: { jobId?: string; jobTitle?: string; company?: string; site?: string; url?: string; description?: string };
    fields: AiFillField[];
  }) =>
    req<{ provider: string; answers: AiFillAnswer[]; stats: { total: number; filled: number; needsReview: number } }>(
      '/api/auto-apply/ai-fill',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  // Jobs & Extension handoff
  listJobs: (params?: { search?: string; applyKind?: string }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.applyKind) sp.set('applyKind', params.applyKind);
    const q = sp.toString();
    return req<{ jobs: Job[] }>(`/jobs${q ? `?${q}` : ''}`);
  },
  getJob: (id: string) => req<{ job: Job }>(`/jobs/${encodeURIComponent(id)}`),
  saveJob: (id: string) => req<{ ok: boolean }>(`/jobs/${encodeURIComponent(id)}/save`, { method: 'POST' }),
  unsaveJob: (id: string) => req<{ ok: boolean }>(`/jobs/${encodeURIComponent(id)}/save`, { method: 'DELETE' }),
  getExtensionState: () => req<ExtensionState>('/jobs/extension-state'),
  reportExtensionArrival: (version?: string) =>
    req<{ ok: boolean }>('/jobs/extension-arrival', { method: 'POST', body: JSON.stringify({ version }) }),
  setPendingApply: (body: { jobId: string; resumeId?: string | null; jobTitle?: string; company?: string; applyUrl?: string }) =>
    req<{ ok: boolean }>('/jobs/pending-apply', { method: 'POST', keepalive: true, body: JSON.stringify(body) })
};

export const autoApplyHistoryCache = createCache(() => api.getHistory(), 60_000);
export const autoApplyPreferencesCache = createCache(() => api.getPreferences(), 5 * 60_000);
export const savedAnswersCache = createCache(() => api.getSavedAnswers(), 60_000);

export function clearAutoApplyCaches() {
  autoApplyHistoryCache.invalidate();
  autoApplyPreferencesCache.invalidate();
  savedAnswersCache.invalidate();
}
