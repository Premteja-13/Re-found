import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildRecoveryPlan,
  deterministicIntakeAnalysis,
  deterministicPairInvestigation,
} from '../ai/detectiveEngine.js';
import { config } from '../config.js';
import { InvestigationCase, ItemReport } from '../types.js';

function hoursAgoIso(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export async function ensureSeedVisuals(): Promise<void> {
  await fs.mkdir(config.uploadsDir, { recursive: true });

  const svgs: Record<string, string> = {
    'seed-headphones-lost.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs><rect width="400" height="280" fill="url(#bg)"/><circle cx="200" cy="135" r="76" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6 4" opacity="0.45"/><path d="M128 150 C128 85 272 85 272 150" fill="none" stroke="#1e3a8a" stroke-width="18" stroke-linecap="round"/><rect x="108" y="136" width="34" height="58" rx="14" fill="#172554" stroke="#60a5fa" stroke-width="2"/><rect x="258" y="136" width="34" height="58" rx="14" fill="#172554" stroke="#60a5fa" stroke-width="2"/><line x1="264" y1="145" x2="276" y2="154" stroke="#fbbf24" stroke-width="2.5"/><text x="200" y="236" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="13" font-weight="600">EVIDENCE · MIDNIGHT BLUE HEADPHONES</text><text x="200" y="256" text-anchor="middle" fill="#fbbf24" font-family="monospace" font-size="11">RIGHT HINGE SCUFF MARKED</text></svg>`,
    'seed-headphones-found.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><defs><linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/></linearGradient></defs><rect width="400" height="280" fill="url(#bg2)"/><rect x="85" y="65" width="230" height="145" rx="28" fill="#334155" stroke="#94a3b8" stroke-width="2"/><path d="M142 152 C142 98 258 98 258 152" fill="none" stroke="#1e3a8a" stroke-width="15" stroke-linecap="round"/><rect x="125" y="140" width="28" height="46" rx="11" fill="#172554" stroke="#60a5fa" stroke-width="1.5"/><rect x="247" y="140" width="28" height="46" rx="11" fill="#172554" stroke="#60a5fa" stroke-width="1.5"/><rect x="218" y="84" width="38" height="24" rx="3" fill="#fde047" opacity="0.85"/><text x="200" y="238" text-anchor="middle" fill="#cbd5e1" font-family="sans-serif" font-size="13" font-weight="600">FOUND · NAVY SONY + GREY ZIP CASE</text><text x="200" y="258" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="11">LOGGED AT LIBRARY SECURITY DESK</text></svg>`,
    'seed-laptop-lost.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="95" y="62" width="210" height="135" rx="10" fill="#18181b" stroke="#52525b" stroke-width="2.5"/><circle cx="200" cy="128" r="14" fill="#3f3f46"/><polygon points="245,86 254,104 274,104 258,116 264,135 245,123 226,135 232,116 216,104 236,104" fill="#38bdf8" opacity="0.9"/><text x="200" y="234" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">LOST · SPACE BLACK MACBOOK PRO 14"</text><text x="200" y="254" text-anchor="middle" fill="#38bdf8" font-family="monospace" font-size="11">HOLOGRAPHIC NASA STICKER ON LID</text></svg>`,
    'seed-laptop-found.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="95" y="62" width="210" height="135" rx="10" fill="#cbd5e1" stroke="#f8fafc" stroke-width="2.5"/><circle cx="200" cy="128" r="12" fill="#94a3b8"/><text x="200" y="234" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">FOUND · SILVER 14" LAPTOP (CLEAN LID)</text><text x="200" y="254" text-anchor="middle" fill="#fb7185" font-family="monospace" font-size="11">NO STICKERS · FOUND 1 DAY EARLIER</text></svg>`,
    'seed-bottle-lost.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="172" y="64" width="56" height="138" rx="14" fill="#18181b" stroke="#64748b" stroke-width="2.5"/><rect x="184" y="48" width="32" height="20" rx="5" fill="#334155"/><circle cx="242" cy="82" r="14" fill="none" stroke="#cbd5e1" stroke-width="3"/><circle cx="252" cy="112" r="9" fill="#eab308"/><text x="200" y="236" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">LOST · MATTE BLACK HYDRO FLASK + KEYS</text><text x="200" y="256" text-anchor="middle" fill="#fbbf24" font-family="monospace" font-size="11">CARABINER + BRASS COMPASS CHARM</text></svg>`,
    'seed-bottle-found.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="172" y="64" width="56" height="138" rx="14" fill="#09090b" stroke="#64748b" stroke-width="2.5"/><rect x="184" y="48" width="32" height="20" rx="5" fill="#475569"/><circle cx="242" cy="82" r="14" fill="none" stroke="#94a3b8" stroke-width="3"/><circle cx="252" cy="112" r="8" fill="#facc15"/><text x="200" y="236" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">FOUND · BLACK INSULATED BOTTLE + KEYS</text><text x="200" y="256" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="11">WEST GATE BIKE RACK · 3 KEYS</text></svg>`,
    'seed-wallet-lost.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="115" y="80" width="170" height="110" rx="14" fill="#92400e" stroke="#d97706" stroke-width="2.5"/><line x1="125" y1="112" x2="275" y2="112" stroke="#b45309" stroke-width="2"/><text x="200" y="234" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">LOST · TAN LEATHER CARDHOLDER</text><text x="200" y="254" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="11">VERIFIED &amp; READY FOR HANDOFF</text></svg>`,
    'seed-wallet-found.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 280"><rect width="400" height="280" fill="#0f172a"/><rect x="115" y="80" width="170" height="110" rx="14" fill="#78350f" stroke="#f59e0b" stroke-width="2.5"/><line x1="125" y1="112" x2="275" y2="112" stroke="#b45309" stroke-width="2"/><text x="200" y="234" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="600">FOUND · CAMEL LEATHER WALLET</text><text x="200" y="254" text-anchor="middle" fill="#34d399" font-family="monospace" font-size="11">STUDENT UNION SAFE EXCHANGE DESK</text></svg>`,
  };

  for (const [filename, content] of Object.entries(svgs)) {
    await fs.writeFile(path.join(config.uploadsDir, filename), content, 'utf-8');
  }
}

function makeReport(
  partial: Omit<ItemReport, 'evidence'>,
): ItemReport {
  const evidence = deterministicIntakeAnalysis({
    type: partial.type,
    title: partial.title,
    description: partial.description,
    locationName: partial.locationName,
    locationZone: partial.locationZone,
    eventTimestamp: partial.eventTimestamp,
    imagePath: partial.imageUrl,
    imageMimeType: partial.imageMimeType,
  });
  return { ...partial, evidence };
}

export async function createSeedDataset(): Promise<{
  reports: ItemReport[];
  cases: InvestigationCase[];
}> {
  await ensureSeedVisuals();

  const reports: ItemReport[] = [
    makeReport({
      id: 'LOST-101',
      type: 'LOST',
      title: 'Sony WH-1000XM5 Headphones (Midnight Blue)',
      description:
        'Left my dark blue Sony noise-cancelling headphones near the Engineering Café kiosk after lecture. Tiny scuff on the right earcup hinge, inside a grey fabric zip case.',
      locationName: 'Engineering Block B Café Atrium',
      locationZone: 'North Campus',
      eventTimestamp: hoursAgoIso(18),
      reportedAt: hoursAgoIso(17.5),
      imageUrl: '/uploads/seed-headphones-lost.svg',
      imageMimeType: 'image/svg+xml',
      status: 'LEAD_FOUND',
      reporterAlias: 'Aarav K.',
      contactEmail: 'aarav.k@campus.edu',
      secretDetail: 'Serial ends in 8842 and inside the case pocket is a yellow sticky note saying CS304 Lab.',
      secretHintQuestion: 'What handwritten note or item is tucked inside the zipper case pocket?',
    }),
    makeReport({
      id: 'FOUND-201',
      type: 'FOUND',
      title: 'Dark Navy Sony Wireless Headphones in Grey Case',
      description:
        'Found dark navy Sony over-ear wireless headphones in a grey zip case on a 2nd-floor study desk. Minor scratch on right metal hinge. Turned in at Library Security Desk.',
      locationName: 'Main Library 2nd Floor Quiet Zone',
      locationZone: 'North Campus',
      eventTimestamp: hoursAgoIso(16.5),
      reportedAt: hoursAgoIso(16),
      imageUrl: '/uploads/seed-headphones-found.svg',
      imageMimeType: 'image/svg+xml',
      status: 'LEAD_FOUND',
      reporterAlias: 'Maya R. (Library Staff)',
      contactEmail: 'library.desk@campus.edu',
      secretDetail: 'Inside the inner mesh pocket there is a folded yellow Post-it note mentioning CS304 Lab and serial suffix 8842.',
      secretHintQuestion: 'What handwritten note or identifier is inside the inner mesh pocket of the case?',
    }),
    makeReport({
      id: 'LOST-102',
      type: 'LOST',
      title: 'Apple MacBook Pro 14" Space Black',
      description:
        'Space Black MacBook Pro 14 left in Innovation Auditorium row D. Has a holographic NASA sticker on the lid and a small dent on bottom-left corner.',
      locationName: 'Innovation Auditorium Row D',
      locationZone: 'Central Union',
      eventTimestamp: hoursAgoIso(24),
      reportedAt: hoursAgoIso(23),
      imageUrl: '/uploads/seed-laptop-lost.svg',
      imageMimeType: 'image/svg+xml',
      status: 'INVESTIGATING',
      reporterAlias: 'Priya S.',
      contactEmail: 'priya.s@campus.edu',
      secretDetail: 'Lockscreen photo is a golden retriever on a beach; asset tag ends in 449.',
      secretHintQuestion: 'What is shown on the laptop lockscreen wallpaper?',
    }),
    makeReport({
      id: 'FOUND-202',
      type: 'FOUND',
      title: 'Silver 14-inch Laptop in Black Sleeve',
      description:
        'Found a silver 14-inch laptop with a completely clean lid and no stickers at the South Transit Bus Bay. Left with transit booth.',
      locationName: 'South Transit Bus Bay 4',
      locationZone: 'South Transit',
      eventTimestamp: hoursAgoIso(48),
      reportedAt: hoursAgoIso(47),
      imageUrl: '/uploads/seed-laptop-found.svg',
      imageMimeType: 'image/svg+xml',
      status: 'OPEN',
      reporterAlias: 'Transit Officer Chen',
      contactEmail: 'transit.lost@metro.org',
      secretDetail: 'Boot screen shows Linux Ubuntu login for user dave_m.',
      secretHintQuestion: 'What operating system login username appears at boot?',
    }),
    makeReport({
      id: 'LOST-103',
      type: 'LOST',
      title: 'Matte Black Hydro Flask & Keychain Bundle',
      description:
        'Dropped my matte black insulated water bottle clipped to a carabiner with 3 keys and a small brass compass charm.',
      locationName: 'Sports Complex Running Track',
      locationZone: 'West Athletics',
      eventTimestamp: hoursAgoIso(6),
      reportedAt: hoursAgoIso(5.5),
      imageUrl: '/uploads/seed-bottle-lost.svg',
      imageMimeType: 'image/svg+xml',
      status: 'LEAD_FOUND',
      reporterAlias: 'Liam T.',
      contactEmail: 'liam.t@campus.edu',
      secretDetail: 'One of the 3 keys has a green rubber cap labeled Bike Lock 19.',
      secretHintQuestion: 'Describe the colored cap or tag on one of the keys attached to the carabiner.',
    }),
    makeReport({
      id: 'FOUND-203',
      type: 'FOUND',
      title: 'Black Insulated Metal Bottle with Carabiner Keys',
      description:
        'Picked up a matte black metal water bottle clipped to a silver carabiner with multiple keys and a round gold compass pendant.',
      locationName: 'Campus West Gate Bike Rack',
      locationZone: 'West Athletics',
      eventTimestamp: hoursAgoIso(4.5),
      reportedAt: hoursAgoIso(4),
      imageUrl: '/uploads/seed-bottle-found.svg',
      imageMimeType: 'image/svg+xml',
      status: 'LEAD_FOUND',
      reporterAlias: 'Nadia V.',
      contactEmail: 'nadia.v@campus.edu',
      secretDetail: 'Includes 3 keys: two brass house keys and one key with a green cap reading Bike Lock 19.',
      secretHintQuestion: 'What color cap or label is on one of the keys on the carabiner?',
    }),
    makeReport({
      id: 'LOST-104',
      type: 'LOST',
      title: 'Tan Leather Cardholder Wallet',
      description:
        'Lost a slim tan leather cardholder near the Student Union food court tables.',
      locationName: 'Student Union Food Court',
      locationZone: 'Central Union',
      eventTimestamp: hoursAgoIso(72),
      reportedAt: hoursAgoIso(71),
      imageUrl: '/uploads/seed-wallet-lost.svg',
      imageMimeType: 'image/svg+xml',
      status: 'VERIFIED_FOR_HANDOFF',
      reporterAlias: 'Elena M.',
      contactEmail: 'elena.m@campus.edu',
      secretDetail: 'Embossed initials E.M. inside fold and a Blue Metro Tap card ending 902.',
      secretHintQuestion: 'What initials are embossed inside the leather fold?',
    }),
    makeReport({
      id: 'FOUND-204',
      type: 'FOUND',
      title: 'Camel Leather Minimalist Wallet',
      description:
        'Found a camel brown leather cardholder wallet by the Student Union North Exit doors.',
      locationName: 'Student Union North Exit',
      locationZone: 'Central Union',
      eventTimestamp: hoursAgoIso(71),
      reportedAt: hoursAgoIso(70.5),
      imageUrl: '/uploads/seed-wallet-found.svg',
      imageMimeType: 'image/svg+xml',
      status: 'VERIFIED_FOR_HANDOFF',
      reporterAlias: 'Union Desk Volunteer',
      contactEmail: 'union.desk@campus.edu',
      secretDetail: 'Inside fold has embossed initials E.M. and a blue transit tap card ending 902.',
      secretHintQuestion: 'What initials are embossed inside the wallet fold?',
    }),
  ];

  const byId = new Map(reports.map((r) => [r.id, r]));

  const buildCase = (
    id: string,
    lostId: string,
    foundId: string,
    overrides?: Partial<InvestigationCase>,
  ): InvestigationCase => {
    const lost = byId.get(lostId)!;
    const found = byId.get(foundId)!;
    const result = deterministicPairInvestigation(lost, found);
    const now = hoursAgoIso(1);
    return {
      id,
      lostReportId: lostId,
      foundReportId: foundId,
      ...result,
      createdAt: now,
      updatedAt: now,
      verification: {
        status: 'NOT_STARTED',
        challengeQuestions: [],
      },
      recoveryPlan: null,
      auditTrail: [
        {
          timestamp: now,
          actor: 'RE:FOUND AI Detective',
          action: 'CASE_INVESTIGATED',
          detail: `Evaluated pair ${lostId} ↔ ${foundId}: ${result.verdict} (${result.overallScore}/100 alignment).`,
        },
      ],
      ...overrides,
    };
  };

  const walletLost = byId.get('LOST-104')!;
  const walletFound = byId.get('FOUND-204')!;
  const walletPlan = buildRecoveryPlan(walletLost, walletFound);
  if (walletPlan) {
    walletPlan.handoffCode = 'RF-104-7392';
  }

  const cases: InvestigationCase[] = [
    buildCase('CASE-901', 'LOST-101', 'FOUND-201'),
    buildCase('CASE-902', 'LOST-103', 'FOUND-203'),
    buildCase('CASE-903', 'LOST-102', 'FOUND-202'),
    buildCase('CASE-904', 'LOST-104', 'FOUND-204', {
      verification: {
        status: 'VERIFIED',
        challengeQuestions: [
          'What initials are embossed inside the leather fold?',
          'Name the transit card stored inside the wallet.',
        ],
        claimantName: 'Elena M.',
        claimantResponse: 'Initials E.M. embossed inside and my blue Metro Tap card ending in 902.',
        aiEvaluationNote:
          'Ownership confirmed (96% match): Claimant accurately corroborated embossed initials E.M. and Metro Tap card suffix 902.',
        confidence: 96,
        verifiedAt: hoursAgoIso(20),
      },
      recoveryPlan: walletPlan,
      auditTrail: [
        {
          timestamp: hoursAgoIso(69),
          actor: 'RE:FOUND AI Detective',
          action: 'CASE_INVESTIGATED',
          detail: 'Strong match detected across Student Union corridor (92%).',
        },
        {
          timestamp: hoursAgoIso(20),
          actor: 'Blind Verification Judge',
          action: 'OWNERSHIP_VERIFIED',
          detail: 'Claimant Elena M. passed blind proof challenge (96% confidence).',
        },
      ],
    }),
  ];

  return { reports, cases };
}
