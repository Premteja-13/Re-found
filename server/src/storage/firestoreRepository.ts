import { Firestore } from '@google-cloud/firestore';
import { InvestigationCase, ItemReport } from '../types.js';
import { StorageRepository } from './repository.js';

interface SeedPayload {
  reports: ItemReport[];
  cases: InvestigationCase[];
}

export class FirestoreRepository implements StorageRepository {
  public readonly backendName = 'FIRESTORE' as const;
  private readonly db: Firestore;
  private readonly reportsCollection: string;
  private readonly casesCollection: string;
  private readonly seedProvider: () => Promise<SeedPayload>;

  constructor(
    projectId: string,
    prefix: string,
    seedProvider: () => Promise<SeedPayload>,
    credentialsJson?: string,
  ) {
    let credentials: Record<string, unknown> | undefined;
    if (credentialsJson) {
      try {
        credentials = JSON.parse(credentialsJson) as Record<string, unknown>;
      } catch {
        console.warn('[RE:FOUND AI] Invalid GOOGLE_APPLICATION_CREDENTIALS_JSON; falling back to ADC.');
      }
    }

    this.db = new Firestore({
      ...(projectId ? { projectId } : {}),
      ...(credentials ? { credentials } : {}),
    });
    this.reportsCollection = `${prefix}_reports`;
    this.casesCollection = `${prefix}_cases`;
    this.seedProvider = seedProvider;
  }

  async init(): Promise<void> {
    const snap = await this.db.collection(this.reportsCollection).limit(1).get();
    if (snap.empty) {
      await this.resetToSeed();
    }
  }

  async resetToSeed(): Promise<void> {
    const seed = await this.seedProvider();
    const batch = this.db.batch();
    for (const report of seed.reports) {
      batch.set(this.db.collection(this.reportsCollection).doc(report.id), report);
    }
    for (const itemCase of seed.cases) {
      batch.set(this.db.collection(this.casesCollection).doc(itemCase.id), itemCase);
    }
    await batch.commit();
  }

  async listReports(): Promise<ItemReport[]> {
    const snap = await this.db
      .collection(this.reportsCollection)
      .orderBy('reportedAt', 'desc')
      .get();
    return snap.docs.map((doc) => doc.data() as ItemReport);
  }

  async getReportById(id: string): Promise<ItemReport | null> {
    const doc = await this.db.collection(this.reportsCollection).doc(id).get();
    return doc.exists ? (doc.data() as ItemReport) : null;
  }

  async saveReport(report: ItemReport): Promise<ItemReport> {
    await this.db.collection(this.reportsCollection).doc(report.id).set(report);
    return report;
  }

  async listCases(): Promise<InvestigationCase[]> {
    const snap = await this.db
      .collection(this.casesCollection)
      .orderBy('overallScore', 'desc')
      .get();
    return snap.docs.map((doc) => doc.data() as InvestigationCase);
  }

  async getCaseById(id: string): Promise<InvestigationCase | null> {
    const doc = await this.db.collection(this.casesCollection).doc(id).get();
    return doc.exists ? (doc.data() as InvestigationCase) : null;
  }

  async findCaseByPair(lostReportId: string, foundReportId: string): Promise<InvestigationCase | null> {
    const snap = await this.db
      .collection(this.casesCollection)
      .where('lostReportId', '==', lostReportId)
      .where('foundReportId', '==', foundReportId)
      .limit(1)
      .get();
    if (snap.empty) {
      return null;
    }
    return snap.docs[0].data() as InvestigationCase;
  }

  async saveCase(investigationCase: InvestigationCase): Promise<InvestigationCase> {
    await this.db
      .collection(this.casesCollection)
      .doc(investigationCase.id)
      .set(investigationCase);
    return investigationCase;
  }
}
