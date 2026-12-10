import { InvestigationCase, ItemReport, PublicItemReport } from '../types.js';

export function redactSecretDetail(secretDetail: string): string {
  const trimmed = secretDetail.trim();
  if (!trimmed) {
    return 'No protected proof attached';
  }
  const words = trimmed.split(/\s+/);
  if (words.length <= 3) {
    return 'Protected ownership detail sealed (encrypted in vault)';
  }
  return `Sealed proof (${words.length} words) — withheld until blind verification`;
}

export function toPublicReport(report: ItemReport): PublicItemReport {
  return {
    id: report.id,
    type: report.type,
    title: report.title,
    description: report.description,
    locationName: report.locationName,
    locationZone: report.locationZone,
    eventTimestamp: report.eventTimestamp,
    reportedAt: report.reportedAt,
    imageUrl: report.imageUrl,
    status: report.status,
    reporterAlias: report.reporterAlias,
    hasProtectedProof: report.secretDetail.trim().length > 0,
    redactedProofPreview: redactSecretDetail(report.secretDetail),
    secretHintQuestion: report.secretHintQuestion,
    evidence: report.evidence,
  };
}

export interface StorageRepository {
  readonly backendName: 'FIRESTORE' | 'LOCAL_PERSISTENT_STORE';
  init(): Promise<void>;
  listReports(): Promise<ItemReport[]>;
  getReportById(id: string): Promise<ItemReport | null>;
  saveReport(report: ItemReport): Promise<ItemReport>;
  listCases(): Promise<InvestigationCase[]>;
  getCaseById(id: string): Promise<InvestigationCase | null>;
  saveCase(investigationCase: InvestigationCase): Promise<InvestigationCase>;
  findCaseByPair(lostReportId: string, foundReportId: string): Promise<InvestigationCase | null>;
  resetToSeed?(): Promise<void>;
}
