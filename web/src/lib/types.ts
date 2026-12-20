export type HistoryStatus =
  | 'pending'
  | 'extracting'
  | 'tailoring'
  | 'filling'
  | 'submitting'
  | 'submitted'
  | 'declared'
  | 'failed'
  | 'needs_review';

export interface User {
  id: string;
  email: string;
  displayName: string;
  isDemo?: boolean;
}

export interface ParsedResume {
  summary?: string;
  skills?: string[];
  experience?: Array<{
    company: string;
    title: string;
    duration: string;
    location: string;
    highlights: string[];
  }>;
  education?: Array<{
    school: string;
    degree: string;
    year: string;
  }>;
  projects?: Array<{
    name: string;
    description: string;
  }>;
  contact?: {
    name?: string;
    email?: string;
    phone?: string;
    linkedinUrl?: string;
    githubUrl?: string;
  };
  matchedJobSkills?: string[];
  missingJobSkills?: string[];
}

export interface Resume {
  id: string;
  title: string;
  isPrimary: boolean;
  tailoredFrom: string | null;
  targetJobId: string | null;
  targetRole: string | null;
  rawText: string;
  parsed: ParsedResume;
  fileName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Preferences {
  fullName: string;
  email: string;
  phone: string;
  currentCity: string;
  country: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  currentRole: string;
  currentCompany: string;
  yearsOfExperience: string;
  highestEducation: string;
  degreeMajor: string;
  university: string;
  graduationYear: string;
  workAuthorization: string;
  requiresSponsorship: string;
  noticePeriod: string;
  earliestStartDate: string;
  currentCtc: string;
  expectedCtc: string;
  salaryCurrency: string;
  preferredWorkType: string;
  willingToRelocate: string;
  reviewBeforeSubmit: boolean;
  autoFillOnOpen: boolean;
  aiProvider: 'auto' | 'local' | 'gemini' | 'openai' | 'anthropic';
  updatedAt?: string;
}

export interface AiCapabilities {
  configuredProviders: {
    gemini: boolean;
    openai: boolean;
    anthropic: boolean;
    local: boolean;
  };
  activeDefault: string;
}

export interface SavedAnswer {
  id: string;
  question: string;
  value: string;
  category: string;
  confirmed: boolean;
  uses: number;
  lastUsedAt: string | null;
  updatedAt: string;
}

export interface StandIn {
  id: string;
  question: string;
  row: string;
  answer: string;
  site: string;
  chosenBy: 'you' | 'us';
  uses: number;
  lastUsedAt: string;
}

export interface AutoApplyHistoryItem {
  id: string;
  jobId: string | null;
  resumeId: string | null;
  jobTitle: string;
  company: string;
  site: string;
  applyUrl: string;
  applyKind: string;
  status: HistoryStatus;
  fieldsTotal: number;
  fieldsFilled: number;
  needsReviewCount: number;
  durationMs: number | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExtensionState {
  installed: boolean;
  version: string | null;
  lastSeenAt: string | null;
  lastArrivalAt: string | null;
}

export interface Job {
  id: string;
  title: string;
  companyName: string;
  locations: string;
  isRemote: boolean;
  isHybrid: boolean;
  seniority: string;
  roleFamily: string;
  applyKind: string;
  autofillTier: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: string;
  description: string;
  skills: string[];
  applyUrl: string;
  postedAt: string;
  saved: boolean;
}

export interface AiFillField {
  id: string;
  name?: string;
  label?: string;
  placeholder?: string;
  ariaLabel?: string;
  type?: string;
  required?: boolean;
  options?: string[];
}

export interface AiFillAnswer {
  id: string;
  label: string;
  value: string;
  confidence: number;
  source: string;
  needsReview: boolean;
  rationale: string;
}
