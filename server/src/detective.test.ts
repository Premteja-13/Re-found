import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { config } from './config.js';
import {
  deterministicIntakeAnalysis,
  deterministicPairInvestigation,
  deterministicVerifyClaimant,
  sanitizeGeminiError,
} from './ai/detectiveEngine.js';
import { LocalJsonRepository } from './storage/localRepository.js';
import { createSeedDataset } from './storage/seedData.js';
import { ItemReport } from './types.js';

let tempDir = '';
let app: Awaited<ReturnType<typeof createApp>>;
let originalGeminiKey = '';

function makeTestReport(
  overrides: Partial<ItemReport> & { id: string; type: 'LOST' | 'FOUND'; title: string; description: string },
): ItemReport {
  const locationName = overrides.locationName ?? 'Innovation Auditorium';
  const locationZone = overrides.locationZone ?? 'Central Union';
  const eventTimestamp = overrides.eventTimestamp ?? '2026-12-09T10:00:00.000Z';
  const reportedAt = overrides.reportedAt ?? '2026-12-09T12:00:00.000Z';

  const evidence =
    overrides.evidence ??
    deterministicIntakeAnalysis({
      type: overrides.type,
      title: overrides.title,
      description: overrides.description,
      locationName,
      locationZone,
      eventTimestamp,
    });

  return {
    id: overrides.id,
    type: overrides.type,
    title: overrides.title,
    description: overrides.description,
    locationName,
    locationZone,
    eventTimestamp,
    reportedAt,
    imageUrl: null,
    imageMimeType: null,
    status: 'INVESTIGATING',
    reporterAlias: 'Tester',
    contactEmail: 'tester@campus.edu',
    secretDetail: '',
    secretHintQuestion: '',
    evidence,
  };
}

beforeAll(async () => {
  originalGeminiKey = config.geminiApiKey;
  config.geminiApiKey = '';
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'refound-test-'));
  const repo = new LocalJsonRepository(path.join(tempDir, 'store.json'), createSeedDataset);
  app = await createApp(repo);
});

afterAll(async () => {
  config.geminiApiKey = originalGeminiKey;
  if (tempDir) {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

describe('RE:FOUND AI Contradiction & Taxonomy Engine', () => {
  it('treats Apple vs MacBook Pro as compatible via product taxonomy', () => {
    const lost = makeTestReport({
      id: 'L-APPLE',
      type: 'LOST',
      title: 'Apple Laptop 14-inch',
      description: 'Lost my dark grey Apple laptop in the lecture hall.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });
    const found = makeTestReport({
      id: 'F-MBP',
      type: 'FOUND',
      title: 'MacBook Pro 14"',
      description: 'Found a space grey MacBook Pro 14 in the lecture hall.',
      eventTimestamp: '2026-12-09T11:30:00Z',
    });

    const result = deterministicPairInvestigation(lost, found);
    expect(result.verdict).not.toBe('CONFLICTING_EVIDENCE');
    expect(result.contradictionDetails.some((c) => c.dimension === 'Category & Model')).toBe(false);
    expect(result.resolvedContradictions.length).toBeGreaterThanOrEqual(1);
    const catRow = result.evidenceMatrix.find((r) => r.dimension === 'Category & Model');
    expect(catRow?.status).toBe('MATCH');
  });

  it('treats Sony vs WH-1000XM5 (and Samsung vs Galaxy S24) as compatible', () => {
    const lostSony = makeTestReport({
      id: 'L-SONY',
      type: 'LOST',
      title: 'Sony wireless headphones',
      description: 'Left black Sony noise cancelling headphones at library.',
      eventTimestamp: '2026-12-09T09:00:00Z',
    });
    const foundXm5 = makeTestReport({
      id: 'F-XM5',
      type: 'FOUND',
      title: 'WH-1000XM5 headphones',
      description: 'Found matte black WH-1000XM5 headphones at library desk.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });

    const sonyResult = deterministicPairInvestigation(lostSony, foundXm5);
    expect(sonyResult.verdict).toBe('STRONG_MATCH');
    expect(sonyResult.contradictionDetails).toHaveLength(0);
    expect(sonyResult.evidenceMatrix.find((r) => r.dimension === 'Category & Model')?.status).toBe('MATCH');

    const lostSamsung = makeTestReport({
      id: 'L-SAM',
      type: 'LOST',
      title: 'Samsung smartphone',
      description: 'Lost black Samsung phone.',
      eventTimestamp: '2026-12-09T09:00:00Z',
    });
    const foundGalaxy = makeTestReport({
      id: 'F-GAL',
      type: 'FOUND',
      title: 'Galaxy S24 phone',
      description: 'Found black Galaxy S24 phone.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });

    const samsungResult = deterministicPairInvestigation(lostSamsung, foundGalaxy);
    expect(samsungResult.contradictionDetails).toHaveLength(0);
    expect(samsungResult.evidenceMatrix.find((r) => r.dimension === 'Category & Model')?.status).toBe('MATCH');
  });

  it('flags Space Black vs Silver as a potential color contradiction with conflicting facts', () => {
    const lost = makeTestReport({
      id: 'L-BLK',
      type: 'LOST',
      title: 'Space Black MacBook Pro 14',
      description: 'Space Black MacBook Pro lost in Innovation Auditorium.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });
    const found = makeTestReport({
      id: 'F-SLV',
      type: 'FOUND',
      title: 'Silver MacBook Pro 14',
      description: 'Silver MacBook Pro found in Innovation Auditorium.',
      eventTimestamp: '2026-12-09T11:00:00Z',
    });

    const result = deterministicPairInvestigation(lost, found);
    expect(result.verdict).toBe('CONFLICTING_EVIDENCE');
    const colorConflict = result.contradictionDetails.find((c) => c.id === 'COLOR-MISMATCH');
    expect(colorConflict).toBeDefined();
    expect(colorConflict?.certainty).toBe('POTENTIAL');
    expect(colorConflict?.severity).toBe('HIGH');
    expect(colorConflict?.lostFact).toContain('Black');
    expect(colorConflict?.foundFact).toContain('Silver');
  });

  it('treats missing color as UNKNOWN, never as a contradiction', () => {
    const lost = makeTestReport({
      id: 'L-NOCOL',
      type: 'LOST',
      title: 'MacBook Pro 14',
      description: 'Lost my laptop in the library study room.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });
    const found = makeTestReport({
      id: 'F-SLV2',
      type: 'FOUND',
      title: 'Silver MacBook Pro 14',
      description: 'Found a silver laptop in the library study room.',
      eventTimestamp: '2026-12-09T11:00:00Z',
    });

    const result = deterministicPairInvestigation(lost, found);
    expect(result.contradictionDetails).toHaveLength(0);
    expect(result.evidenceMatrix.find((r) => r.dimension === 'Color & Visuals')?.status).toBe('UNKNOWN');
    expect(result.uncertainSignals.some((s) => s.toLowerCase().includes('color missing'))).toBe(true);
  });

  it('flags scratched vs explicitly clean surface as a potential contradiction, but treats omitted condition as unknown', () => {
    const lostScratched = makeTestReport({
      id: 'L-SCR',
      type: 'LOST',
      title: 'Space Black MacBook Pro 14',
      description: 'Has a deep scratch across the top lid and a corner dent.',
      eventTimestamp: '2026-12-09T10:00:00Z',
    });
    const foundExplicitClean = makeTestReport({
      id: 'F-PRISTINE',
      type: 'FOUND',
      title: 'Space Black MacBook Pro 14',
      description: 'Pristine condition with no scratches and no dents anywhere.',
      eventTimestamp: '2026-12-09T11:00:00Z',
    });

    const conflictResult = deterministicPairInvestigation(lostScratched, foundExplicitClean);
    expect(conflictResult.verdict).toBe('CONFLICTING_EVIDENCE');
    const markConflict = conflictResult.contradictionDetails.find(
      (c) => c.dimension === 'Distinguishing Marks',
    );
    expect(markConflict).toBeDefined();
    expect(markConflict?.certainty).toBe('POTENTIAL');

    const foundOmitted = makeTestReport({
      id: 'F-OMIT',
      type: 'FOUND',
      title: 'Space Black MacBook Pro 14',
      description: 'Found near Innovation Auditorium row D.',
      eventTimestamp: '2026-12-09T11:00:00Z',
    });

    const omitResult = deterministicPairInvestigation(lostScratched, foundOmitted);
    expect(omitResult.contradictionDetails).toHaveLength(0);
    expect(omitResult.uncertainSignals.some((s) => s.toLowerCase().includes('omitted'))).toBe(true);
  });

  it('validates timezone-aware timestamps without false warnings and flags impossible event ordering', () => {
    // Lost at 14:00+05:30 (= 08:30Z), Found at 10:30Z (2 hours AFTER loss!)
    const lostTz = makeTestReport({
      id: 'L-TZ',
      type: 'LOST',
      title: 'Black Sony WH-1000XM5',
      description: 'Left black Sony headphones at cafe.',
      eventTimestamp: '2026-12-09T14:00:00+05:30',
      reportedAt: '2026-12-09T15:00:00+05:30',
    });
    const foundLaterUtc = makeTestReport({
      id: 'F-TZ',
      type: 'FOUND',
      title: 'Black Sony WH-1000XM5',
      description: 'Found black Sony headphones at cafe.',
      eventTimestamp: '2026-12-09T10:30:00Z',
      reportedAt: '2026-12-09T11:00:00Z',
    });

    const validTimeline = deterministicPairInvestigation(lostTz, foundLaterUtc);
    expect(validTimeline.contradictionDetails).toHaveLength(0);
    expect(validTimeline.evidenceMatrix.find((r) => r.dimension === 'Timeline Consistency')?.status).toBe('MATCH');

    // Impossible ordering: Found 12 hours BEFORE loss
    const foundEarlier = makeTestReport({
      id: 'F-EARLY',
      type: 'FOUND',
      title: 'Black Sony WH-1000XM5',
      description: 'Found black Sony headphones at cafe.',
      eventTimestamp: '2026-12-08T20:30:00Z',
      reportedAt: '2026-12-08T21:00:00Z',
    });

    const impossibleTimeline = deterministicPairInvestigation(lostTz, foundEarlier);
    expect(impossibleTimeline.verdict).toBe('CONFLICTING_EVIDENCE');
    const timeConflict = impossibleTimeline.contradictionDetails.find(
      (c) => c.id === 'TIMELINE-IMPOSSIBLE-ORDER',
    );
    expect(timeConflict).toBeDefined();
    expect(timeConflict?.certainty).toBe('CONFIRMED');
    expect(timeConflict?.severity).toBe('HIGH');
  });
});

describe('RE:FOUND AI Detective & Recovery API', () => {
  it('never leaks private contactEmail or secretDetail in public endpoints', async () => {
    const reportsRes = await request(app).get('/api/reports').expect(200);
    expect(reportsRes.body.reports.length).toBeGreaterThanOrEqual(8);

    const serializedReports = JSON.stringify(reportsRes.body.reports);
    expect(serializedReports).not.toContain('aarav.k@campus.edu');
    expect(serializedReports).not.toContain('8842');
    expect(serializedReports).not.toContain('golden retriever');

    const casesRes = await request(app).get('/api/cases').expect(200);
    const serializedCases = JSON.stringify(casesRes.body.cases);
    expect(serializedCases).not.toContain('library.desk@campus.edu');
    expect(serializedCases).not.toContain('dave_m');
  });

  it('flags contradictory evidence accurately on seeded MacBook decoy pair without false brand conflict', async () => {
    const seed = await createSeedDataset();
    const lostLaptop = seed.reports.find((r) => r.id === 'LOST-102')!;
    const foundLaptop = seed.reports.find((r) => r.id === 'FOUND-202')!;

    const investigation = deterministicPairInvestigation(lostLaptop, foundLaptop);
    expect(investigation.verdict).toBe('CONFLICTING_EVIDENCE');
    expect(investigation.overallScore).toBeLessThan(50);
    expect(investigation.contradictionDetails.some((c) => c.id === 'BRAND-MISMATCH')).toBe(false);
    expect(investigation.contradictionDetails.some((c) => c.id === 'TIMELINE-IMPOSSIBLE-ORDER')).toBe(true);
    expect(investigation.contradictionDetails.some((c) => c.id === 'COLOR-MISMATCH')).toBe(true);
    expect(investigation.scoreDisclaimer).toContain('not a statistically validated probability');
  });

  it('automatically investigates new lost/found reports and completes blind verification + recovery', async () => {
    const lostRes = await request(app)
      .post('/api/reports')
      .send({
        type: 'LOST',
        title: 'Midnight Blue Bellroy Backpack',
        description: 'Left a dark blue Bellroy classic backpack with a scratched metal buckle near Science Hall.',
        locationName: 'Science Hall Lobby',
        locationZone: 'East Quad',
        eventTimestamp: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        reporterAlias: 'Jordan P.',
        contactEmail: 'jordan.p@campus.edu',
        secretDetail: 'Inside front zip pouch is a red USB-C cable and sticker badge 719.',
        secretHintQuestion: 'What items are inside the front zip pouch?',
      })
      .expect(201);

    expect(lostRes.body.report.id).toMatch(/^LOST-/);
    expect(lostRes.body.report.secretDetail).toBeUndefined();
    expect(lostRes.body.report.contactEmail).toBeUndefined();

    const foundRes = await request(app)
      .post('/api/reports')
      .send({
        type: 'FOUND',
        title: 'Dark Navy Bellroy Classic Bag',
        description: 'Found a dark blue Bellroy backpack with a scratched metal clasp outside Science Hall.',
        locationName: 'Science Hall Entrance Bench',
        locationZone: 'East Quad',
        eventTimestamp: new Date(Date.now() - 1.5 * 60 * 60 * 1000).toISOString(),
        reporterAlias: 'Samira H.',
        contactEmail: 'samira.h@campus.edu',
        secretDetail: 'Front zipper pouch holds a red USB-C cord and conference badge 719.',
        secretHintQuestion: 'What is inside the front zipper pouch?',
      })
      .expect(201);

    expect(foundRes.body.cases.length).toBeGreaterThanOrEqual(1);
    const matchedCase = foundRes.body.cases.find(
      (c: { lostReportId: string; foundReportId: string }) =>
        c.lostReportId === lostRes.body.report.id && c.foundReportId === foundRes.body.report.id,
    );
    expect(matchedCase).toBeDefined();
    expect(['STRONG_MATCH', 'PROBABLE_LEAD']).toContain(matchedCase.verdict);
    expect(matchedCase.overallScore).toBeGreaterThanOrEqual(70);

    const challengeRes = await request(app)
      .post(`/api/cases/${matchedCase.id}/challenge`)
      .expect(200);
    expect(challengeRes.body.case.verification.status).toBe('CHALLENGE_SENT');
    expect(challengeRes.body.case.verification.challengeQuestions.length).toBeGreaterThan(0);

    const badVerify = await request(app)
      .post(`/api/cases/${matchedCase.id}/verify`)
      .send({
        claimantName: 'Imposter',
        claimantResponse: 'Maybe some textbooks and a black charger.',
      })
      .expect(200);
    expect(badVerify.body.verified).toBe(false);
    expect(badVerify.body.case.recoveryPlan).toBeNull();

    const goodVerify = await request(app)
      .post(`/api/cases/${matchedCase.id}/verify`)
      .send({
        claimantName: 'Jordan P.',
        claimantResponse: 'There is a red USB-C cable and badge 719 in the front pouch.',
      })
      .expect(200);
    expect(goodVerify.body.verified).toBe(true);
    expect(goodVerify.body.case.recoveryPlan).not.toBeNull();
    expect(goodVerify.body.case.recoveryPlan.handoffCode).toMatch(/^RF-/);

    const recoverRes = await request(app)
      .post(`/api/cases/${matchedCase.id}/recover`)
      .send({ actor: 'BOTH' })
      .expect(200);
    expect(recoverRes.body.case.lostReport.status).toBe('RECOVERED');
    expect(recoverRes.body.case.foundReport.status).toBe('RECOVERED');
    expect(recoverRes.body.case.recoveryPlan.completedAt).toBeDefined();
  });

  it('deterministicVerifyClaimant rejects empty responses cleanly', async () => {
    const seed = await createSeedDataset();
    const lost = seed.reports[0];
    const found = seed.reports[1];
    const result = deterministicVerifyClaimant(lost, found, 'ok');
    expect(result.verified).toBe(false);
  });

  it('reports health status, storage mode, deterministic fallback label, and scrubs API keys from errors', async () => {
    const healthRes = await request(app).get('/api/health').expect(200);
    expect(healthRes.body.ok).toBe(true);
    expect(healthRes.body.status).toBe('healthy');
    expect(healthRes.body.storageMode).toBe('LOCAL_PERSISTENT_STORE');
    expect(healthRes.body.applicationMode).toBe('DETERMINISTIC_FALLBACK');
    expect(healthRes.body.capabilities.modeLabel).toContain('Deterministic Forensic Engine');
    expect(JSON.stringify(healthRes.body)).not.toContain('AIza');

    const verifyRes = await request(app).post('/api/ai/verify').expect(200);
    expect(verifyRes.body.connected).toBe(false);
    expect(verifyRes.body.mode).toBe('DETERMINISTIC_FALLBACK');
    expect(verifyRes.body.message).toContain('Deterministic Forensic fallback');

    const scrubbed = sanitizeGeminiError(
      new Error('Request failed for https://example.test?key=AIzaSyDummySecretValue12345'),
    );
    expect(scrubbed).not.toContain('AIzaSyDummySecretValue12345');
    expect(scrubbed).toContain('[REDACTED_API_KEY]');
  });

  it('allows Vercel frontend CORS origin and handles multipart image upload reports', async () => {
    const corsRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://re-found-ai.vercel.app')
      .expect(200);
    expect(corsRes.headers['access-control-allow-origin']).toBe('https://re-found-ai.vercel.app');

    // Minimal valid 1x1 PNG buffer
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const uploadRes = await request(app)
      .post('/api/reports')
      .field('type', 'FOUND')
      .field('title', 'Blue Garmin Smartwatch')
      .field('description', 'Found a blue Garmin sports watch near the running track.')
      .field('locationName', 'Running Track Gate')
      .field('locationZone', 'West Athletics')
      .field('reporterAlias', 'Test Finder')
      .attach('image', png1x1, { filename: 'watch.png', contentType: 'image/png' })
      .expect(201);

    expect(uploadRes.body.report.imageUrl).toBeTruthy();
    expect(uploadRes.body.report.evidence.brand).toBe('Garmin');
  });
});
