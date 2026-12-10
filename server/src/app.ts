import cors from 'cors';
import express, { Request, Response } from 'express';
import fs from 'node:fs/promises';
import multer from 'multer';
import path from 'node:path';
import { z } from 'zod';
import {
  analyzeReportIntake,
  buildRecoveryPlan,
  evaluateOwnershipResponse,
  generateBlindVerificationQuestions,
  investigatePair,
  tokenize,
  verifyGeminiConnection,
} from './ai/detectiveEngine.js';
import { config } from './config.js';
import { StorageRepository, toPublicReport } from './storage/repository.js';
import { ensureSeedVisuals } from './storage/seedData.js';
import { EnrichedInvestigationCase, InvestigationCase, ItemReport } from './types.js';

const createReportSchema = z.object({
  type: z.enum(['LOST', 'FOUND']),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(2000),
  locationName: z.string().trim().min(2).max(160),
  locationZone: z.string().trim().min(2).max(80),
  eventTimestamp: z.string().trim().optional(),
  reporterAlias: z.string().trim().min(2).max(80).default('Anonymous Citizen'),
  contactEmail: z.string().trim().email().default('reporter@refound.local'),
  secretDetail: z.string().trim().max(500).default(''),
  secretHintQuestion: z.string().trim().max(240).default(''),
});

const verifySchema = z.object({
  claimantName: z.string().trim().min(2).max(80),
  claimantResponse: z.string().trim().min(2).max(1000),
});

const recoverSchema = z.object({
  actor: z.enum(['OWNER', 'FINDER', 'BOTH']).default('BOTH'),
});

function getApiKeyFromReq(req: Request): string | undefined {
  const headerVal = req.header('x-gemini-api-key');
  return headerVal && headerVal.trim() ? headerVal.trim() : undefined;
}

function shouldSurfacePair(lost: ItemReport, found: ItemReport, score: number, contradictions: string[]): boolean {
  if (score >= 42) return true;
  if (contradictions.length > 0) {
    // Surface conflicting pairs only when they share category or meaningful keywords (like Laptop vs Laptop decoy)
    const sameCat = lost.evidence.category.toLowerCase() === found.evidence.category.toLowerCase();
    const sharedTokens = tokenize(`${lost.title} ${lost.description}`).filter((t) =>
      tokenize(`${found.title} ${found.description}`).includes(t),
    );
    return sameCat || sharedTokens.length >= 2;
  }
  return false;
}

async function enrichCases(
  cases: InvestigationCase[],
  repo: StorageRepository,
): Promise<EnrichedInvestigationCase[]> {
  const reports = await repo.listReports();
  const reportMap = new Map(reports.map((r) => [r.id, r]));
  const enriched: EnrichedInvestigationCase[] = [];

  for (const itemCase of cases) {
    const lost = reportMap.get(itemCase.lostReportId);
    const found = reportMap.get(itemCase.foundReportId);
    if (lost && found) {
      enriched.push({
        ...itemCase,
        lostReport: toPublicReport(lost),
        foundReport: toPublicReport(found),
      });
    }
  }
  return enriched;
}

export async function createApp(repo: StorageRepository) {
  await fs.mkdir(config.uploadsDir, { recursive: true });
  await ensureSeedVisuals();
  await repo.init();

  const app = express();
  const configuredOrigins = config.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowAllOrigins = configuredOrigins.includes('*');

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowAllOrigins) {
          callback(null, true);
          return;
        }
        if (
          configuredOrigins.includes(origin) ||
          origin === 'https://re-found-ai.vercel.app' ||
          /^https:\/\/re-found[a-z0-9-]*\.vercel\.app$/i.test(origin) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
          callback(null, true);
          return;
        }
        callback(new Error(`CORS blocked origin: ${origin}`));
      },
      allowedHeaders: ['Content-Type', 'x-gemini-api-key'],
      methods: ['GET', 'POST', 'OPTIONS'],
    }),
  );
  app.use(express.json({ limit: '4mb' }));
  app.use('/uploads', express.static(config.uploadsDir));
  if (config.bundledUploadsDir !== config.uploadsDir) {
    app.use('/uploads', express.static(config.bundledUploadsDir));
  }

  const storage = config.isVercel
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, config.uploadsDir),
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname) || '.png';
          cb(null, `evidence-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
        },
      });

  const upload = multer({
    storage,
    limits: { fileSize: 4 * 1024 * 1024 },
  });

  app.get('/api/health', (req: Request, res: Response) => {
    const hasKey = Boolean(getApiKeyFromReq(req) || config.geminiApiKey);
    const applicationMode = hasKey ? 'LIVE_GEMINI' : 'DETERMINISTIC_FALLBACK';
    res.json({
      ok: true,
      status: 'healthy',
      service: 'RE:FOUND AI',
      geminiConfigured: hasKey,
      storageMode: repo.backendName,
      applicationMode,
      envFileFound: config.envFileFound,
      capabilities: {
        geminiConfigured: hasKey,
        geminiModel: config.geminiModel,
        storageBackend: repo.backendName,
        modeLabel: hasKey
          ? `Live Gemini Multimodal (${config.geminiModel})`
          : 'Deterministic Forensic Engine (Zero-Config Demo Mode)',
      },
    });
  });

  app.post('/api/ai/verify', async (req: Request, res: Response) => {
    const result = await verifyGeminiConnection(getApiKeyFromReq(req));
    res.status(result.connected ? 200 : 200).json(result);
  });

  app.get('/api/reports', async (req: Request, res: Response) => {
    const typeFilter = req.query.type;
    const reports = await repo.listReports();
    const filtered =
      typeFilter === 'LOST' || typeFilter === 'FOUND'
        ? reports.filter((r) => r.type === typeFilter)
        : reports;
    res.json({ reports: filtered.map(toPublicReport) });
  });

  app.post('/api/reports', upload.single('image'), async (req: Request, res: Response) => {
    const parsed = createReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report payload', details: parsed.error.flatten() });
      return;
    }

    const payload = parsed.data;
    const apiKeyOverride = getApiKeyFromReq(req);
    const nowIso = new Date().toISOString();
    const eventTimestamp = payload.eventTimestamp
      ? new Date(payload.eventTimestamp).toISOString()
      : nowIso;

    const imageMimeType = req.file ? req.file.mimetype : null;
    const imagePath = req.file && req.file.path ? req.file.path : null;
    const imageBuffer = req.file && req.file.buffer ? req.file.buffer : null;

    let imageUrl: string | null = null;
    if (req.file) {
      if (req.file.filename) {
        imageUrl = `/uploads/${req.file.filename}`;
      } else if (imageBuffer && imageMimeType) {
        // Serverless stateless fallback: inline data URL so uploaded evidence renders across instances
        imageUrl = `data:${imageMimeType};base64,${imageBuffer.toString('base64')}`;
      }
    }

    const evidence = await analyzeReportIntake({
      type: payload.type,
      title: payload.title,
      description: payload.description,
      locationName: payload.locationName,
      locationZone: payload.locationZone,
      eventTimestamp,
      imagePath,
      imageBuffer,
      imageMimeType,
      apiKeyOverride,
    });

    const id = `${payload.type}-${Math.floor(1000 + Math.random() * 9000)}`;
    const newReport: ItemReport = {
      id,
      type: payload.type,
      title: payload.title,
      description: payload.description,
      locationName: payload.locationName,
      locationZone: payload.locationZone,
      eventTimestamp,
      reportedAt: nowIso,
      imageUrl,
      imageMimeType,
      status: 'INVESTIGATING',
      reporterAlias: payload.reporterAlias,
      contactEmail: payload.contactEmail,
      secretDetail: payload.secretDetail,
      secretHintQuestion:
        payload.secretHintQuestion ||
        `Describe a private detail or unique hidden mark inside or on this ${evidence.category.toLowerCase()}.`,
      evidence,
    };

    await repo.saveReport(newReport);

    // Automatically run Detective Agent against opposite-type reports
    const allReports = await repo.listReports();
    const counterparts = allReports.filter((r) => r.type !== newReport.type && r.status !== 'RECOVERED');
    const createdOrUpdatedCases: InvestigationCase[] = [];
    let bestVerdictLead = false;

    for (const counterpart of counterparts) {
      const lost = newReport.type === 'LOST' ? newReport : counterpart;
      const found = newReport.type === 'FOUND' ? newReport : counterpart;
      const result = await investigatePair(lost, found, apiKeyOverride);

      if (!shouldSurfacePair(lost, found, result.overallScore, result.contradictions)) {
        continue;
      }

      if (result.verdict === 'STRONG_MATCH' || result.verdict === 'PROBABLE_LEAD') {
        bestVerdictLead = true;
      }

      const existing = await repo.findCaseByPair(lost.id, found.id);
      const caseId = existing?.id || `CASE-${Math.floor(100 + Math.random() * 899)}-${Date.now().toString().slice(-3)}`;
      const caseRecord: InvestigationCase = {
        id: caseId,
        lostReportId: lost.id,
        foundReportId: found.id,
        ...result,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
        verification: existing?.verification || {
          status: 'NOT_STARTED',
          challengeQuestions: [],
        },
        recoveryPlan: existing?.recoveryPlan || null,
        auditTrail: [
          ...(existing?.auditTrail || []),
          {
            timestamp: nowIso,
            actor: 'RE:FOUND AI Detective',
            action: 'AUTO_INVESTIGATION',
            detail: `Triggered by new ${newReport.type} report ${newReport.id}: ${result.verdict} (${result.overallScore}/100 alignment).`,
          },
        ],
      };
      await repo.saveCase(caseRecord);
      createdOrUpdatedCases.push(caseRecord);
    }

    if (bestVerdictLead) {
      newReport.status = 'LEAD_FOUND';
      await repo.saveReport(newReport);
    }

    const enrichedCases = await enrichCases(createdOrUpdatedCases, repo);
    res.status(201).json({
      report: toPublicReport(newReport),
      cases: enrichedCases,
    });
  });

  app.get('/api/cases', async (_req: Request, res: Response) => {
    const cases = await repo.listCases();
    const enriched = await enrichCases(cases, repo);
    res.json({ cases: enriched });
  });

  app.post('/api/cases/investigate', async (req: Request, res: Response) => {
    const apiKeyOverride = getApiKeyFromReq(req);
    const { lostReportId, foundReportId } = (req.body || {}) as {
      lostReportId?: string;
      foundReportId?: string;
    };

    const reports = await repo.listReports();
    const lostReports = reports.filter(
      (r) => r.type === 'LOST' && (!lostReportId || r.id === lostReportId),
    );
    const foundReports = reports.filter(
      (r) => r.type === 'FOUND' && (!foundReportId || r.id === foundReportId),
    );

    const nowIso = new Date().toISOString();
    const updated: InvestigationCase[] = [];

    for (const lost of lostReports) {
      for (const found of foundReports) {
        const result = await investigatePair(lost, found, apiKeyOverride);
        const existing = await repo.findCaseByPair(lost.id, found.id);
        const explicitPair = Boolean(lostReportId && foundReportId);
        if (!explicitPair && !existing && !shouldSurfacePair(lost, found, result.overallScore, result.contradictions)) {
          continue;
        }

        const caseRecord: InvestigationCase = {
          id: existing?.id || `CASE-${Math.floor(100 + Math.random() * 899)}`,
          lostReportId: lost.id,
          foundReportId: found.id,
          ...result,
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
          verification: existing?.verification || { status: 'NOT_STARTED', challengeQuestions: [] },
          recoveryPlan: existing?.recoveryPlan || null,
          auditTrail: [
            ...(existing?.auditTrail || []),
            {
              timestamp: nowIso,
              actor: 'RE:FOUND AI Detective',
              action: 'REINVESTIGATED',
              detail: `Re-evaluated using ${result.analysisEngine}: ${result.verdict} (${result.overallScore}/100 alignment).`,
            },
          ],
        };
        await repo.saveCase(caseRecord);
        updated.push(caseRecord);
      }
    }

    const allCases = await repo.listCases();
    const enriched = await enrichCases(allCases, repo);
    res.json({ investigatedCount: updated.length, cases: enriched });
  });

  app.post('/api/cases/:id/challenge', async (req: Request, res: Response) => {
    const itemCase = await repo.getCaseById(String(req.params.id));
    if (!itemCase) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }

    const lost = await repo.getReportById(itemCase.lostReportId);
    const found = await repo.getReportById(itemCase.foundReportId);
    if (!lost || !found) {
      res.status(404).json({ error: 'Underlying reports not found' });
      return;
    }

    const apiKeyOverride = getApiKeyFromReq(req);
    const questions = await generateBlindVerificationQuestions(lost, found, apiKeyOverride);
    const nowIso = new Date().toISOString();

    itemCase.verification = {
      ...itemCase.verification,
      status: 'CHALLENGE_SENT',
      challengeQuestions: questions,
    };
    itemCase.updatedAt = nowIso;
    itemCase.auditTrail.push({
      timestamp: nowIso,
      actor: 'Privacy Vault Guard',
      action: 'BLIND_CHALLENGE_ISSUED',
      detail: `Generated ${questions.length} non-leaking ownership verification question(s).`,
    });

    lost.status = 'VERIFICATION_PENDING';
    found.status = 'VERIFICATION_PENDING';
    await repo.saveReport(lost);
    await repo.saveReport(found);
    await repo.saveCase(itemCase);

    const [enriched] = await enrichCases([itemCase], repo);
    res.json({ case: enriched });
  });

  app.post('/api/cases/:id/verify', async (req: Request, res: Response) => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification payload', details: parsed.error.flatten() });
      return;
    }

    const itemCase = await repo.getCaseById(String(req.params.id));
    if (!itemCase) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }

    const lost = await repo.getReportById(itemCase.lostReportId);
    const found = await repo.getReportById(itemCase.foundReportId);
    if (!lost || !found) {
      res.status(404).json({ error: 'Underlying reports not found' });
      return;
    }

    const apiKeyOverride = getApiKeyFromReq(req);
    const questions =
      itemCase.verification.challengeQuestions.length > 0
        ? itemCase.verification.challengeQuestions
        : await generateBlindVerificationQuestions(lost, found, apiKeyOverride);

    const evaluation = await evaluateOwnershipResponse(
      lost,
      found,
      questions,
      parsed.data.claimantResponse,
      apiKeyOverride,
    );

    const nowIso = new Date().toISOString();
    itemCase.verification = {
      status: evaluation.verified ? 'VERIFIED' : 'FAILED',
      challengeQuestions: questions,
      claimantName: parsed.data.claimantName,
      claimantResponse: parsed.data.claimantResponse,
      aiEvaluationNote: evaluation.evaluationNote,
      confidence: evaluation.confidence,
      verifiedAt: evaluation.verified ? nowIso : undefined,
    };
    itemCase.updatedAt = nowIso;

    if (evaluation.verified) {
      itemCase.recoveryPlan = itemCase.recoveryPlan || buildRecoveryPlan(lost, found);
      lost.status = 'VERIFIED_FOR_HANDOFF';
      found.status = 'VERIFIED_FOR_HANDOFF';
      itemCase.auditTrail.push({
        timestamp: nowIso,
        actor: 'Blind Verification Judge',
        action: 'OWNERSHIP_VERIFIED',
        detail: `${parsed.data.claimantName} verified (${evaluation.confidence}%). Safe handoff plan unlocked.`,
      });
    } else {
      itemCase.auditTrail.push({
        timestamp: nowIso,
        actor: 'Blind Verification Judge',
        action: 'VERIFICATION_FAILED',
        detail: `${parsed.data.claimantName} failed proof challenge (${evaluation.confidence}%). Contact details remain sealed.`,
      });
    }

    await repo.saveReport(lost);
    await repo.saveReport(found);
    await repo.saveCase(itemCase);

    const [enriched] = await enrichCases([itemCase], repo);
    res.json({ case: enriched, verified: evaluation.verified });
  });

  app.post('/api/cases/:id/recover', async (req: Request, res: Response) => {
    const parsed = recoverSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid recovery payload' });
      return;
    }

    const itemCase = await repo.getCaseById(String(req.params.id));
    if (!itemCase) {
      res.status(404).json({ error: 'Case not found' });
      return;
    }
    if (itemCase.verification.status !== 'VERIFIED' || !itemCase.recoveryPlan) {
      res.status(400).json({ error: 'Ownership must be verified before confirming handoff' });
      return;
    }

    const lost = await repo.getReportById(itemCase.lostReportId);
    const found = await repo.getReportById(itemCase.foundReportId);
    if (!lost || !found) {
      res.status(404).json({ error: 'Underlying reports not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    const { actor } = parsed.data;
    if (actor === 'OWNER' || actor === 'BOTH') {
      itemCase.recoveryPlan.confirmedByOwner = true;
    }
    if (actor === 'FINDER' || actor === 'BOTH') {
      itemCase.recoveryPlan.confirmedByFinder = true;
    }

    const fullyRecovered =
      itemCase.recoveryPlan.confirmedByOwner && itemCase.recoveryPlan.confirmedByFinder;

    if (fullyRecovered) {
      itemCase.recoveryPlan.completedAt = nowIso;
      lost.status = 'RECOVERED';
      found.status = 'RECOVERED';
      itemCase.auditTrail.push({
        timestamp: nowIso,
        actor: 'Recovery Coordinator',
        action: 'ITEM_RECOVERED',
        detail: `Handoff ${itemCase.recoveryPlan.handoffCode} confirmed at ${itemCase.recoveryPlan.safeLocation}.`,
      });
    } else {
      itemCase.auditTrail.push({
        timestamp: nowIso,
        actor: 'Recovery Coordinator',
        action: 'HANDOFF_PARTIAL_CONFIRM',
        detail: `${actor} confirmed safe handoff; awaiting counterparty confirmation.`,
      });
    }

    itemCase.updatedAt = nowIso;
    await repo.saveReport(lost);
    await repo.saveReport(found);
    await repo.saveCase(itemCase);

    const [enriched] = await enrichCases([itemCase], repo);
    res.json({ case: enriched });
  });

  app.post('/api/demo/reset', async (_req: Request, res: Response) => {
    if (repo.resetToSeed) {
      await repo.resetToSeed();
    }
    const cases = await repo.listCases();
    const reports = await repo.listReports();
    res.json({
      reset: true,
      reportCount: reports.length,
      caseCount: cases.length,
    });
  });

  // Serve built frontend bundle in production if co-located (e.g., Docker/Cloud Run)
  const clientDistDir = path.resolve(config.bundledUploadsDir, '../../client/dist');
  try {
    await fs.access(clientDistDir);
    app.use(express.static(clientDistDir));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  } catch {
    // Independent backend deployment (e.g., Vercel serverless): expose clean API root info
    app.get('/', (_req: Request, res: Response) => {
      res.json({
        ok: true,
        service: 'RE:FOUND AI API',
        health: '/api/health',
        endpoints: ['/api/health', '/api/ai/verify', '/api/reports', '/api/cases'],
      });
    });
  }

  return app;
}
