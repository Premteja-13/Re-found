export type ReportType = 'LOST' | 'FOUND';

export type CaseStatus =
  | 'OPEN'
  | 'INVESTIGATING'
  | 'LEAD_FOUND'
  | 'VERIFICATION_PENDING'
  | 'VERIFIED_FOR_HANDOFF'
  | 'RECOVERED';

export type InvestigationVerdict =
  | 'STRONG_MATCH'
  | 'PROBABLE_LEAD'
  | 'CONFLICTING_EVIDENCE'
  | 'WEAK_LEAD';

export type EvidencePointStatus = 'MATCH' | 'PARTIAL' | 'CONTRADICTION' | 'UNKNOWN';

export type ContradictionSeverity = 'HIGH' | 'MEDIUM' | 'LOW';
export type ContradictionCertainty = 'CONFIRMED' | 'POTENTIAL';

export interface ContradictionDetail {
  id: string;
  dimension: string;
  severity: ContradictionSeverity;
  certainty: ContradictionCertainty;
  lostFact: string;
  foundFact: string;
  explanation: string;
  resolved?: boolean;
  resolutionNote?: string;
}

export interface ProductTaxonomy {
  brand: string | null;
  productFamily: string | null;
  model: string | null;
}

export interface ExtractedEvidence {
  category: string;
  itemName: string;
  brand: string | null;
  productFamily: string | null;
  model: string | null;
  brandOrModel: string | null;
  primaryColor: string;
  secondaryColors: string[];
  distinguishingMarks: string[];
  condition: string;
  inferredContext: string;
  confidence: number;
  analysisMode: 'GEMINI_VISION' | 'GEMINI_TEXT' | 'DETERMINISTIC_FORENSIC';
  aiSummary: string;
}

export interface ItemReport {
  id: string;
  type: ReportType;
  title: string;
  description: string;
  locationName: string;
  locationZone: string;
  eventTimestamp: string;
  reportedAt: string;
  imageUrl: string | null;
  imageMimeType: string | null;
  status: CaseStatus;
  reporterAlias: string;
  contactEmail: string;
  secretDetail: string;
  secretHintQuestion: string;
  evidence: ExtractedEvidence;
}

export interface PublicItemReport {
  id: string;
  type: ReportType;
  title: string;
  description: string;
  locationName: string;
  locationZone: string;
  eventTimestamp: string;
  reportedAt: string;
  imageUrl: string | null;
  status: CaseStatus;
  reporterAlias: string;
  hasProtectedProof: boolean;
  redactedProofPreview: string;
  secretHintQuestion: string;
  evidence: ExtractedEvidence;
}

export interface EvidenceComparisonPoint {
  dimension:
    | 'Category & Model'
    | 'Color & Visuals'
    | 'Distinguishing Marks'
    | 'Location Proximity'
    | 'Timeline Consistency'
    | 'Semantic Context';
  status: EvidencePointStatus;
  lostValue: string;
  foundValue: string;
  note: string;
}

export interface VerificationState {
  status: 'NOT_STARTED' | 'CHALLENGE_SENT' | 'VERIFIED' | 'FAILED';
  challengeQuestions: string[];
  claimantName?: string;
  claimantResponse?: string;
  aiEvaluationNote?: string;
  confidence?: number;
  verifiedAt?: string;
}

export interface RecoveryPlan {
  handoffCode: string;
  safeLocation: string;
  suggestedWindow: string;
  safetyChecklist: string[];
  confirmedByOwner: boolean;
  confirmedByFinder: boolean;
  completedAt?: string;
}

export interface AuditEntry {
  timestamp: string;
  actor: string;
  action: string;
  detail: string;
}

export interface InvestigationCase {
  id: string;
  lostReportId: string;
  foundReportId: string;
  overallScore: number;
  visualScore: number;
  semanticScore: number;
  spatialScore: number;
  temporalScore: number;
  scoreDisclaimer: string;
  verdict: InvestigationVerdict;
  executiveBrief: string;
  supportingSignals: string[];
  uncertainSignals: string[];
  contradictions: string[];
  contradictionDetails: ContradictionDetail[];
  resolvedContradictions: ContradictionDetail[];
  evidenceMatrix: EvidenceComparisonPoint[];
  recommendedNextStep: string;
  analysisEngine: 'GEMINI_REASONING' | 'DETERMINISTIC_FORENSIC';
  createdAt: string;
  updatedAt: string;
  verification: VerificationState;
  recoveryPlan: RecoveryPlan | null;
  auditTrail: AuditEntry[];
}

export interface EnrichedInvestigationCase extends InvestigationCase {
  lostReport: PublicItemReport;
  foundReport: PublicItemReport;
}

export interface SystemCapabilities {
  geminiConfigured: boolean;
  geminiModel: string;
  storageBackend: 'FIRESTORE' | 'LOCAL_PERSISTENT_STORE';
  modeLabel: string;
}
