import {
  EnrichedInvestigationCase,
  PublicItemReport,
  ReportType,
  SystemCapabilities,
} from './types';

const DEFAULT_PROD_API_BASE = 'https://re-found-server.vercel.app';
const envApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();

export const API_BASE_URL = (
  envApiBase || (import.meta.env.PROD ? DEFAULT_PROD_API_BASE : '')
).replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

export function resolveAssetUrl(url: string | null): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/i.test(url)) {
    return url;
  }
  return apiUrl(url);
}

function buildHeaders(geminiKey?: string, isJson = true): HeadersInit {
  const headers: Record<string, string> = {};
  if (isJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (geminiKey && geminiKey.trim()) {
    headers['x-gemini-api-key'] = geminiKey.trim();
  }
  return headers;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function fetchCapabilities(geminiKey?: string): Promise<SystemCapabilities> {
  const res = await fetch(apiUrl('/api/health'), {
    headers: buildHeaders(geminiKey, false),
  });
  const data = await handleJson<{ capabilities: SystemCapabilities }>(res);
  return data.capabilities;
}

export async function fetchReports(): Promise<PublicItemReport[]> {
  const res = await fetch(apiUrl('/api/reports'));
  const data = await handleJson<{ reports: PublicItemReport[] }>(res);
  return data.reports;
}

export async function fetchCases(): Promise<EnrichedInvestigationCase[]> {
  const res = await fetch(apiUrl('/api/cases'));
  const data = await handleJson<{ cases: EnrichedInvestigationCase[] }>(res);
  return data.cases;
}

export interface CreateReportPayload {
  type: ReportType;
  title: string;
  description: string;
  locationName: string;
  locationZone: string;
  eventTimestamp: string;
  reporterAlias: string;
  contactEmail: string;
  secretDetail: string;
  secretHintQuestion: string;
  imageFile?: File | null;
}

export async function submitReport(
  payload: CreateReportPayload,
  geminiKey?: string,
): Promise<{ report: PublicItemReport; cases: EnrichedInvestigationCase[] }> {
  const form = new FormData();
  form.append('type', payload.type);
  form.append('title', payload.title);
  form.append('description', payload.description);
  form.append('locationName', payload.locationName);
  form.append('locationZone', payload.locationZone);
  form.append('eventTimestamp', payload.eventTimestamp);
  form.append('reporterAlias', payload.reporterAlias);
  form.append('contactEmail', payload.contactEmail);
  form.append('secretDetail', payload.secretDetail);
  form.append('secretHintQuestion', payload.secretHintQuestion);
  if (payload.imageFile) {
    form.append('image', payload.imageFile);
  }

  const res = await fetch(apiUrl('/api/reports'), {
    method: 'POST',
    headers: buildHeaders(geminiKey, false),
    body: form,
  });
  return handleJson(res);
}

export async function runFullInvestigation(
  geminiKey?: string,
): Promise<{ investigatedCount: number; cases: EnrichedInvestigationCase[] }> {
  const res = await fetch(apiUrl('/api/cases/investigate'), {
    method: 'POST',
    headers: buildHeaders(geminiKey, true),
    body: JSON.stringify({}),
  });
  return handleJson(res);
}

export async function issueBlindChallenge(
  caseId: string,
  geminiKey?: string,
): Promise<EnrichedInvestigationCase> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}/challenge`), {
    method: 'POST',
    headers: buildHeaders(geminiKey, true),
    body: JSON.stringify({}),
  });
  const data = await handleJson<{ case: EnrichedInvestigationCase }>(res);
  return data.case;
}

export async function verifyOwnership(
  caseId: string,
  claimantName: string,
  claimantResponse: string,
  geminiKey?: string,
): Promise<{ case: EnrichedInvestigationCase; verified: boolean }> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}/verify`), {
    method: 'POST',
    headers: buildHeaders(geminiKey, true),
    body: JSON.stringify({ claimantName, claimantResponse }),
  });
  return handleJson(res);
}

export async function confirmRecovery(
  caseId: string,
  actor: 'OWNER' | 'FINDER' | 'BOTH' = 'BOTH',
): Promise<EnrichedInvestigationCase> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}/recover`), {
    method: 'POST',
    headers: buildHeaders(undefined, true),
    body: JSON.stringify({ actor }),
  });
  const data = await handleJson<{ case: EnrichedInvestigationCase }>(res);
  return data.case;
}

export async function resetDemoData(): Promise<void> {
  const res = await fetch(apiUrl('/api/demo/reset'), { method: 'POST' });
  await handleJson(res);
}
