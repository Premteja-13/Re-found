import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  EyeOff,
  FileSearch,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { resolveAssetUrl } from '../api';
import { EnrichedInvestigationCase, EvidencePointStatus, InvestigationVerdict } from '../types';

interface CaseDossierProps {
  activeCase: EnrichedInvestigationCase | null;
  onIssueChallenge: (caseId: string) => Promise<void>;
  onVerifyClaimant: (caseId: string, name: string, response: string) => Promise<void>;
  onConfirmRecovery: (caseId: string) => Promise<void>;
}

const VERDICT_META: Record<
  InvestigationVerdict,
  { label: string; badgeClass: string; borderClass: string }
> = {
  STRONG_MATCH: {
    label: 'Strong Investigative Match',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    borderClass: 'border-emerald-500/30',
  },
  PROBABLE_LEAD: {
    label: 'Probable Lead — Needs Verification',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    borderClass: 'border-amber-500/30',
  },
  CONFLICTING_EVIDENCE: {
    label: 'Contradictory Evidence Detected',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    borderClass: 'border-rose-500/40',
  },
  WEAK_LEAD: {
    label: 'Weak Lead',
    badgeClass: 'bg-slate-700/60 text-slate-300 border-slate-600',
    borderClass: 'border-slate-700',
  },
};

function matrixStatusBadge(status: EvidencePointStatus) {
  switch (status) {
    case 'MATCH':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
          <CheckCircle2 className="h-3 w-3" /> Aligns
        </span>
      );
    case 'PARTIAL':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
          <Clock className="h-3 w-3" /> Partial
        </span>
      );
    case 'CONTRADICTION':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
          <XCircle className="h-3 w-3" /> Conflict
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400">
          Unknown
        </span>
      );
  }
}

export const CaseDossier: React.FC<CaseDossierProps> = ({
  activeCase,
  onIssueChallenge,
  onVerifyClaimant,
  onConfirmRecovery,
}) => {
  const [claimantName, setClaimantName] = useState('');
  const [claimantResponse, setClaimantResponse] = useState('');
  const [busy, setBusy] = useState(false);

  if (!activeCase) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center">
        <FileSearch className="mb-3 h-10 w-10 text-slate-600" />
        <h3 className="text-base font-semibold text-slate-300">Select an Investigation Case</h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500">
          Pick any lead from the caseboard on the left to inspect evidence reasoning, contradiction checks, and blind ownership verification.
        </p>
      </div>
    );
  }

  const meta = VERDICT_META[activeCase.verdict];
  const isRecovered =
    activeCase.lostReport.status === 'RECOVERED' && activeCase.foundReport.status === 'RECOVERED';

  const handleChallenge = async () => {
    setBusy(true);
    try {
      await onIssueChallenge(activeCase.id);
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimantName.trim() || !claimantResponse.trim()) return;
    setBusy(true);
    try {
      await onVerifyClaimant(activeCase.id, claimantName.trim(), claimantResponse.trim());
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async () => {
    setBusy(true);
    try {
      await onConfirmRecovery(activeCase.id);
    } finally {
      setBusy(false);
    }
  };

  const fillDemoVerificationAnswer = () => {
    if (activeCase.lostReportId === 'LOST-101') {
      setClaimantName('Aarav K.');
      setClaimantResponse('Serial ends in 8842 and inside the mesh pocket is a yellow sticky note mentioning CS304 Lab.');
    } else if (activeCase.lostReportId === 'LOST-103') {
      setClaimantName('Liam T.');
      setClaimantResponse('One key has a green rubber cap labeled Bike Lock 19.');
    } else {
      setClaimantName(activeCase.lostReport.reporterAlias);
      setClaimantResponse('Contains the exact private identifier recorded when I lost it.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Executive Investigation Header */}
      <div className={`rounded-2xl border ${meta.borderClass} bg-slate-900/90 p-5 shadow-xl`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-400">{activeCase.id}</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
              >
                {activeCase.verdict === 'CONFLICTING_EVIDENCE' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {meta.label}
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                Engine: {activeCase.analysisEngine === 'GEMINI_REASONING' ? 'Gemini AI' : 'Forensic Detective'}
              </span>
              {isRecovered && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                  <ShieldCheck className="h-3.5 w-3.5" /> RECOVERED
                </span>
              )}
            </div>
            <h2 className="text-lg font-bold text-white">
              {activeCase.lostReport.title} <span className="text-slate-500">↔</span>{' '}
              {activeCase.foundReport.title}
            </h2>
            <p className="text-sm leading-relaxed text-slate-300">{activeCase.executiveBrief}</p>
          </div>

          <div className="flex shrink-0 flex-col items-center rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3" title={activeCase.scoreDisclaimer || 'Heuristic alignment index (not a statistical probability)'}>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Alignment Index
            </span>
            <span
              className={`mt-0.5 text-3xl font-extrabold ${
                activeCase.verdict === 'CONFLICTING_EVIDENCE'
                  ? 'text-rose-400'
                  : activeCase.overallScore >= 80
                    ? 'text-emerald-400'
                    : 'text-amber-400'
              }`}
            >
              {activeCase.overallScore}
              <span className="text-sm font-semibold text-slate-500">/100</span>
            </span>
            <span className="mt-0.5 text-[10px] text-slate-500">Heuristic score</span>
          </div>
        </div>

        {/* 4 Score Sub-bars */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Visual & Marks', value: activeCase.visualScore },
            { label: 'Identity & Context', value: activeCase.semanticScore },
            { label: 'Spatial Corridor', value: activeCase.spatialScore },
            { label: 'Timeline Logic', value: activeCase.temporalScore },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">{metric.label}</span>
                <span className="font-semibold text-slate-200">{metric.value}/100</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    metric.value >= 75
                      ? 'bg-emerald-400'
                      : metric.value >= 45
                        ? 'bg-amber-400'
                        : 'bg-rose-500'
                  }`}
                  style={{ width: `${metric.value}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        {activeCase.scoreDisclaimer && (
          <p className="mt-2.5 text-[11px] text-slate-500">{activeCase.scoreDisclaimer}</p>
        )}
      </div>

      {/* Contradictions vs Supporting Signals & Uncertain Signals */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
            <h3 className="mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> Supporting Evidence ({activeCase.supportingSignals.length})
            </h3>
            {activeCase.supportingSignals.length === 0 ? (
              <p className="text-xs text-slate-500">No strong corroborating signals identified.</p>
            ) : (
              <ul className="space-y-2 text-xs text-slate-300">
                {activeCase.supportingSignals.map((sig, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span>{sig}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {activeCase.uncertainSignals && activeCase.uncertainSignals.length > 0 && (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Clock className="h-4 w-4" /> Uncertain / Missing Signals ({activeCase.uncertainSignals.length})
              </h3>
              <ul className="space-y-1.5 text-xs text-amber-100/80">
                {activeCase.uncertainSignals.map((sig, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{sig}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div
            className={`rounded-2xl border p-4 ${
              activeCase.contradictions.length > 0
                ? 'border-rose-500/40 bg-rose-500/10'
                : 'border-slate-800 bg-slate-900/70'
            }`}
          >
            <h3
              className={`mb-2.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${
                activeCase.contradictions.length > 0 ? 'text-rose-300' : 'text-slate-400'
              }`}
            >
              <AlertTriangle className="h-4 w-4" /> Contradictory Evidence ({activeCase.contradictions.length})
            </h3>
            {activeCase.contradictions.length === 0 ? (
              <p className="text-xs text-slate-400">
                No confirmed or potential contradictions detected. Missing attributes are tracked separately as uncertain.
              </p>
            ) : activeCase.contradictionDetails && activeCase.contradictionDetails.length > 0 ? (
              <div className="space-y-2.5">
                {activeCase.contradictionDetails.map((detail) => (
                  <div
                    key={detail.id}
                    className="rounded-xl border border-rose-500/30 bg-slate-950/60 p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-rose-200">{detail.dimension}</span>
                      <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                        {detail.severity}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                        {detail.certainty}
                      </span>
                    </div>
                    <p className="mt-1.5 text-rose-100/90">{detail.explanation}</p>
                    <div className="mt-2 grid gap-1.5 text-[11px] sm:grid-cols-2">
                      <div className="rounded bg-slate-900/80 px-2 py-1 text-slate-300">
                        <span className="text-slate-500">Lost: </span>
                        {detail.lostFact}
                      </div>
                      <div className="rounded bg-slate-900/80 px-2 py-1 text-slate-300">
                        <span className="text-slate-500">Found: </span>
                        {detail.foundFact}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="space-y-2 text-xs text-rose-100">
                {activeCase.contradictions.map((c, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {activeCase.resolvedContradictions && activeCase.resolvedContradictions.length > 0 && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                <CheckCircle2 className="h-4 w-4" /> Resolved After Classification ({activeCase.resolvedContradictions.length})
              </h3>
              <div className="space-y-2 text-xs">
                {activeCase.resolvedContradictions.map((res) => (
                  <div key={res.id} className="rounded-lg border border-emerald-500/20 bg-slate-950/60 p-2.5">
                    <div className="font-medium text-emerald-200">
                      {res.lostFact} ↔ {res.foundFact}
                    </div>
                    <p className="mt-0.5 text-slate-300">{res.resolutionNote || res.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side Lost vs Found Evidence Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        {[
          { label: 'LOST REPORT', report: activeCase.lostReport, accent: 'text-rose-300 border-rose-500/30' },
          { label: 'FOUND REPORT', report: activeCase.foundReport, accent: 'text-emerald-300 border-emerald-500/30' },
        ].map(({ label, report, accent }) => (
          <div key={report.id} className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${accent}`}>
                {label} · {report.id}
              </span>
              <span className="text-xs text-slate-400">By {report.reporterAlias}</span>
            </div>
            {report.imageUrl && (
              <div className="border-b border-slate-800 bg-slate-950">
                <img
                  src={resolveAssetUrl(report.imageUrl) ?? undefined}
                  alt={report.title}
                  className="h-40 w-full object-cover"
                />
              </div>
            )}
            <div className="space-y-2.5 p-4 text-xs">
              <p className="text-sm font-semibold text-white">{report.title}</p>
              <p className="text-slate-300">{report.description}</p>
              <div className="flex flex-wrap gap-3 text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-amber-400" />
                  {report.locationName} ({report.locationZone})
                </span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-sky-400" />
                  {new Date(report.eventTimestamp).toLocaleString()}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300">
                  {report.evidence.category}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
                  {report.evidence.primaryColor}
                </span>
                {report.evidence.brandOrModel && (
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-amber-300">
                    {report.evidence.brandOrModel}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-[11px] text-slate-400">
                <EyeOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{report.redactedProofPreview}</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 6-Dimension Evidence Matrix */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
        <div className="border-b border-slate-800 px-4 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Explainable Evidence Comparison Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/70 text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-medium">Dimension</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Lost Evidence</th>
                <th className="px-4 py-2.5 font-medium">Found Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {activeCase.evidenceMatrix.map((row) => (
                <tr key={row.dimension} className="hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-medium text-slate-200">
                    <div>{row.dimension}</div>
                    <div className="mt-0.5 text-[11px] font-normal text-slate-500">{row.note}</div>
                  </td>
                  <td className="px-4 py-3 align-top">{matrixStatusBadge(row.status)}</td>
                  <td className="px-4 py-3 align-top text-slate-300">{row.lostValue}</td>
                  <td className="px-4 py-3 align-top text-slate-300">{row.foundValue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Blind Ownership Verification & Safe Recovery Coordination */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">
              Privacy-Preserving Verification & Safe Recovery Coordination
            </h3>
          </div>
          <span className="text-xs text-slate-400">
            Status: <strong className="text-slate-200">{activeCase.verification.status}</strong>
          </span>
        </div>

        {activeCase.verdict === 'CONFLICTING_EVIDENCE' ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            Recovery is blocked because RE:FOUND AI detected critical contradictory evidence. Verify physical details manually only if an obvious date typo occurred.
          </div>
        ) : activeCase.verification.status === 'NOT_STARTED' ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="max-w-xl text-xs text-slate-300">
              Protected proof and private emails remain sealed. Issue an AI-generated blind ownership challenge to test the claimant without revealing hidden details.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleChallenge}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
            >
              <Lock className="h-3.5 w-3.5" />
              Issue Blind Ownership Challenge
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-300">
                  Sealed Challenge Questions (Zero-Leak Prompting)
                </span>
                {activeCase.verification.status !== 'VERIFIED' && (
                  <button
                    type="button"
                    onClick={fillDemoVerificationAnswer}
                    className="text-[11px] font-medium text-sky-400 hover:underline"
                  >
                    Fill Demo Owner Answer
                  </button>
                )}
              </div>
              <ul className="list-inside list-disc space-y-1 text-xs text-slate-300">
                {activeCase.verification.challengeQuestions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>

            {activeCase.verification.status !== 'VERIFIED' && (
              <form onSubmit={handleVerify} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                {activeCase.verification.status === 'FAILED' && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                    {activeCase.verification.aiEvaluationNote}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    required
                    value={claimantName}
                    onChange={(e) => setClaimantName(e.target.value)}
                    placeholder="Claimant Name"
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    required
                    value={claimantResponse}
                    onChange={(e) => setClaimantResponse(e.target.value)}
                    placeholder="Enter secret details proving ownership..."
                    className="sm:col-span-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Evaluate Proof with AI Judge
                  </button>
                </div>
              </form>
            )}

            {activeCase.verification.status === 'VERIFIED' && activeCase.recoveryPlan && (
              <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                      <ShieldCheck className="h-4 w-4" />
                      Ownership Verified ({activeCase.verification.confidence}%)
                    </div>
                    <p className="mt-0.5 text-xs text-emerald-100/80">
                      {activeCase.verification.aiEvaluationNote}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-400/40 bg-slate-950 px-3.5 py-2 text-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Handoff Code</div>
                    <div className="font-mono text-sm font-bold text-emerald-300">
                      {activeCase.recoveryPlan.handoffCode}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-950/70 p-3">
                    <div className="text-[11px] font-semibold text-slate-400">Safe Exchange Desk</div>
                    <div className="mt-0.5 font-medium text-white">
                      {activeCase.recoveryPlan.safeLocation}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/70 p-3">
                    <div className="text-[11px] font-semibold text-slate-400">Suggested Window</div>
                    <div className="mt-0.5 font-medium text-white">
                      {activeCase.recoveryPlan.suggestedWindow}
                    </div>
                  </div>
                </div>

                <ul className="space-y-1 text-xs text-slate-200">
                  {activeCase.recoveryPlan.safetyChecklist.map((step, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>

                {!isRecovered && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRecover}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm Safe Recovery & Close Case
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Audit Trail */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
        <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Investigation Audit Log
        </h3>
        <div className="space-y-2">
          {activeCase.auditTrail.map((entry, idx) => (
            <div key={idx} className="flex items-start justify-between gap-4 text-xs">
              <div>
                <span className="font-semibold text-slate-200">{entry.actor}</span>{' '}
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {entry.action}
                </span>
                <p className="mt-0.5 text-slate-400">{entry.detail}</p>
              </div>
              <span className="shrink-0 text-[11px] text-slate-500">
                {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
