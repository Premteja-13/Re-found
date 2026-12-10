import fs from 'node:fs/promises';
import path from 'node:path';
import { InvestigationCase, ItemReport } from '../types.js';
import { StorageRepository } from './repository.js';

interface StorePayload {
  reports: ItemReport[];
  cases: InvestigationCase[];
}

export class LocalJsonRepository implements StorageRepository {
  public readonly backendName = 'LOCAL_PERSISTENT_STORE' as const;
  private readonly filePath: string;
  private readonly seedProvider: () => Promise<StorePayload>;
  private cache: StorePayload | null = null;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string, seedProvider: () => Promise<StorePayload>) {
    this.filePath = filePath;
    this.seedProvider = seedProvider;
  }

  async init(): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await fs.readFile(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as StorePayload;
      if (Array.isArray(parsed.reports) && Array.isArray(parsed.cases)) {
        this.cache = parsed;
        return;
      }
    } catch {
      // File missing or corrupt; initialize from seed
    }
    this.cache = await this.seedProvider();
    await this.persist();
  }

  async resetToSeed(): Promise<void> {
    this.cache = await this.seedProvider();
    await this.persist();
  }

  private async ensureLoaded(): Promise<StorePayload> {
    if (!this.cache) {
      await this.init();
    }
    return this.cache!;
  }

  private async persist(): Promise<void> {
    const payload = JSON.stringify(this.cache, null, 2);
    this.writeQueue = this.writeQueue.then(async () => {
      const tempPath = `${this.filePath}.tmp`;
      await fs.writeFile(tempPath, payload, 'utf-8');
      await fs.rename(tempPath, this.filePath);
    });
    await this.writeQueue;
  }

  async listReports(): Promise<ItemReport[]> {
    const data = await this.ensureLoaded();
    return [...data.reports].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));
  }

  async getReportById(id: string): Promise<ItemReport | null> {
    const data = await this.ensureLoaded();
    return data.reports.find((r) => r.id === id) ?? null;
  }

  async saveReport(report: ItemReport): Promise<ItemReport> {
    const data = await this.ensureLoaded();
    const index = data.reports.findIndex((r) => r.id === report.id);
    if (index >= 0) {
      data.reports[index] = report;
    } else {
      data.reports.unshift(report);
    }
    await this.persist();
    return report;
  }

  async listCases(): Promise<InvestigationCase[]> {
    const data = await this.ensureLoaded();
    return [...data.cases].sort((a, b) => b.overallScore - a.overallScore);
  }

  async getCaseById(id: string): Promise<InvestigationCase | null> {
    const data = await this.ensureLoaded();
    return data.cases.find((c) => c.id === id) ?? null;
  }

  async findCaseByPair(lostReportId: string, foundReportId: string): Promise<InvestigationCase | null> {
    const data = await this.ensureLoaded();
    return (
      data.cases.find(
        (c) => c.lostReportId === lostReportId && c.foundReportId === foundReportId,
      ) ?? null
    );
  }

  async saveCase(investigationCase: InvestigationCase): Promise<InvestigationCase> {
    const data = await this.ensureLoaded();
    const index = data.cases.findIndex((c) => c.id === investigationCase.id);
    if (index >= 0) {
      data.cases[index] = investigationCase;
    } else {
      data.cases.unshift(investigationCase);
    }
    await this.persist();
    return investigationCase;
  }
}
