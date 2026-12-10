import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
} from 'lucide-react';
import {
  confirmRecovery,
  CreateReportPayload,
  fetchCapabilities,
  fetchCases,
  fetchReports,
  issueBlindChallenge,
  resetDemoData,
  runFullInvestigation,
  submitReport,
  verifyOwnership,
} from './api';
import { CaseDossier } from './components/CaseDossier';
import { ReportModal } from './components/ReportModal';
import { EnrichedInvestigationCase, PublicItemReport, SystemCapabilities } from './types';

type CaseFilter = 'ALL' | 'STRONG' | 'CONFLICTS' | 'VERIFIED';

export function App() {
  const [cases, setCases] = useState<EnrichedInvestigationCase[]>([]);
  const [reports, setReports] = useState<PublicItemReport[]>([]);
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'CASES' | 'LOCKER'>('CASES');
  const [filter, setFilter] = useState<CaseFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [geminiKey, setGeminiKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [investigating, setInvestigating] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const loadAll = useCallback(
    async (preferredCaseId?: string) => {
      try {
        const [caps, fetchedCases, fetchedReports] = await Promise.all([
          fetchCapabilities(geminiKey),
          fetchCases(),
          fetchReports(),
        ]);
        setCapabilities(caps);
        setCases(fetchedCases);
        setReports(fetchedReports);
        setSelectedCaseId((prev) => {
          if (preferredCaseId && fetchedCases.some((c) => c.id === preferredCaseId)) {
            return preferredCaseId;
          }
          if (prev && fetchedCases.some((c) => c.id === prev)) {
            return prev;
          }
          return fetchedCases[0]?.id ?? null;
        });
      } catch (err) {
        setBannerMsg(`Error loading workspace: ${(err as Error).message}`);
      } finally {
        setLoading(false);
      }
    },
    [geminiKey],
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (filter === 'STRONG' && c.verdict !== 'STRONG_MATCH' && c.verdict !== 'PROBABLE_LEAD') {
        return false;
      }
      if (filter === 'CONFLICTS' && c.verdict !== 'CONFLICTING_EVIDENCE') {
        return false;
      }
      if (filter === 'VERIFIED' && c.verification.status !== 'VERIFIED') {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${c.id} ${c.lostReport.title} ${c.foundReport.title} ${c.lostReport.locationZone} ${c.executiveBrief}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, filter, searchQuery]);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) || filteredCases[0] || null,
    [cases, filteredCases, selectedCaseId],
  );

  const stats = useMemo(() => {
    const strong = cases.filter((c) => c.verdict === 'STRONG_MATCH' || c.verdict === 'PROBABLE_LEAD').length;
    const conflicts = cases.filter((c) => c.verdict === 'CONFLICTING_EVIDENCE').length;
    const recoveredOrVerified = cases.filter((c) => c.verification.status === 'VERIFIED').length;
    return {
      totalReports: reports.length,
      strong,
      conflicts,
      recoveredOrVerified,
    };
  }, [cases, reports]);

  const handleSubmitReport = async (payload: CreateReportPayload) => {
    const res = await submitReport(payload, geminiKey);
    const bestNewCase = res.cases[0];
    await loadAll(bestNewCase?.id);
    setActiveTab('CASES');
    setBannerMsg(
      bestNewCase
        ? `Logged ${res.report.id} & investigated ${res.cases.length} candidate lead(s). Best verdict: ${bestNewCase.verdict} (${bestNewCase.overallScore}/100 alignment).`
        : `Logged ${res.report.id} into Evidence Locker. Monitoring incoming reports for matches.`,
    );
  };

  const handleReinvestigate = async () => {
    setInvestigating(true);
    try {
      const res = await runFullInvestigation(geminiKey);
      setCases(res.cases);
      setBannerMsg(`AI Detective re-evaluated ${res.investigatedCount} LOST × FOUND pair(s).`);
    } catch (err) {
      setBannerMsg(`Investigation failed: ${(err as Error).message}`);
    } finally {
      setInvestigating(false);
    }
  };

  const handleResetDemo = async () => {
    try {
      await resetDemoData();
      await loadAll();
      setBannerMsg('Demo dataset reset to curated investigation scenarios.');
    } catch (err) {
      setBannerMsg(`Reset failed: ${(err as Error).message}`);
    }
  };

  const handleChallenge = async (caseId: string) => {
    try {
      const updated = await issueBlindChallenge(caseId, geminiKey);
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (err) {
      setBannerMsg(`Could not issue challenge: ${(err as Error).message}`);
    }
  };

  const handleVerify = async (caseId: string, name: string, response: string) => {
    try {
      const res = await verifyOwnership(caseId, name, response, geminiKey);
      setCases((prev) => prev.map((c) => (c.id === res.case.id ? res.case : c)));
      await loadAll(res.case.id);
    } catch (err) {
      setBannerMsg(`Verification error: ${(err as Error).message}`);
    }
  };

  const handleRecover = async (caseId: string) => {
    try {
      const updated = await confirmRecovery(caseId, 'BOTH');
      setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      await loadAll(updated.id);
      setBannerMsg(`Case ${updated.id} marked RECOVERED. Safe exchange complete.`);
    } catch (err) {
      setBannerMsg(`Could not confirm recovery: ${(err as Error).message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 forensic-grid text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 shadow-lg shadow-amber-500/20">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-white">RE:FOUND AI</h1>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Lost &amp; Found Detective
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Lost isn&apos;t gone. AI investigates the connection.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {capabilities && (
              <button
                type="button"
                onClick={() => setKeyModalOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-300 transition hover:border-amber-500/40"
                title="Configure optional Gemini API key for live multimodal reasoning"
              >
                <Cpu className={`h-3.5 w-3.5 ${capabilities.geminiConfigured ? 'text-emerald-400' : 'text-amber-400'}`} />
                <span className="hidden sm:inline">{capabilities.modeLabel}</span>
                <KeyRound className="h-3 w-3 text-slate-500" />
              </button>
            )}

            <button
              type="button"
              onClick={handleReinvestigate}
              disabled={investigating}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${investigating ? 'animate-spin' : ''}`} />
              Run AI Detective
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-400 hover:text-slate-200"
              title="Reset to seeded demo cases"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              Report Lost / Found
            </button>
          </div>
        </div>

        {/* Optional Runtime Gemini Key Drawer */}
        {keyModalOpen && (
          <div className="border-t border-slate-800 bg-slate-900/95 px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <Database className="h-4 w-4 text-sky-400" />
                <span>
                  Storage: <strong>{capabilities?.storageBackend}</strong> · Optional live Gemini API Key (overrides zero-config demo mode for this session):
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="Paste GEMINI_API_KEY (optional)"
                  className="w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setKeyModalOpen(false);
                    void loadAll();
                  }}
                  className="rounded-lg bg-slate-800 px-3 py-1.5 font-medium text-white hover:bg-slate-700"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {bannerMsg && (
          <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
              <span>{bannerMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-amber-300 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Summary Strip */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Evidence Reports
            </div>
            <div className="mt-1 text-2xl font-extrabold text-white">{stats.totalReports}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Protected proofs sealed</div>
          </div>
          <div className="rounded-2xl border border-emerald-500/25 bg-slate-900/80 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Actionable Leads
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-300">{stats.strong}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">Strong &amp; probable matches</div>
          </div>
          <div className="rounded-2xl border border-rose-500/25 bg-slate-900/80 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
              Contradictions Caught
            </div>
            <div className="mt-1 text-2xl font-extrabold text-rose-300">{stats.conflicts}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">False positives blocked</div>
          </div>
          <div className="rounded-2xl border border-amber-500/25 bg-slate-900/80 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
              Verified Recoveries
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-300">
              {stats.recoveredOrVerified}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Safe handoff coordinated</div>
          </div>
        </section>

        {/* Main Workbench */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Rail: Caseboard & Evidence Locker */}
          <aside className="space-y-4 lg:col-span-5 xl:col-span-4">
            <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('CASES')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                  activeTab === 'CASES'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Investigation Caseboard ({cases.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('LOCKER')}
                className={`flex-1 rounded-lg py-2 text-xs font-semibold transition ${
                  activeTab === 'LOCKER'
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Evidence Locker ({reports.length})
              </button>
            </div>

            {activeTab === 'CASES' ? (
              <>
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter cases by item, zone, ID..."
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'STRONG', label: 'Strong Leads' },
                        { id: 'CONFLICTS', label: 'Contradictions' },
                        { id: 'VERIFIED', label: 'Verified' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFilter(f.id)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                          filter === f.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {loading ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                      Initializing RE:FOUND AI Caseboard...
                    </div>
                  ) : filteredCases.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                      No investigation cases match this filter.
                    </div>
                  ) : (
                    filteredCases.map((itemCase) => {
                      const selected = activeCase?.id === itemCase.id;
                      const isConflict = itemCase.verdict === 'CONFLICTING_EVIDENCE';
                      const isVerified = itemCase.verification.status === 'VERIFIED';

                      return (
                        <button
                          key={itemCase.id}
                          type="button"
                          onClick={() => setSelectedCaseId(itemCase.id)}
                          className={`w-full rounded-2xl border p-4 text-left transition ${
                            selected
                              ? 'border-amber-500/60 bg-slate-900 shadow-lg shadow-amber-500/5'
                              : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              {itemCase.id} · {itemCase.lostReport.locationZone}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                isConflict
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : itemCase.overallScore >= 80
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-amber-500/20 text-amber-300'
                              }`}
                            >
                              {itemCase.overallScore}/100
                            </span>
                          </div>

                          <div className="mt-1.5 text-sm font-semibold text-white">
                            {itemCase.lostReport.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-400">
                            ↔ {itemCase.foundReport.title}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {isConflict ? (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                                <AlertTriangle className="h-3 w-3" />
                                {itemCase.contradictions.length} Contradiction(s)
                              </span>
                            ) : isVerified ? (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                {itemCase.lostReport.status === 'RECOVERED'
                                  ? 'Recovered'
                                  : 'Verified for Handoff'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                                <Lock className="h-3 w-3" />
                                Ready for Verification
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          rep.type === 'LOST'
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {rep.type} · {rep.id}
                      </span>
                      <span className="text-[11px] text-slate-400">{rep.status}</span>
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-white">{rep.title}</div>
                    <p className="mt-1 text-slate-400">{rep.evidence.aiSummary}</p>
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300/90">
                      <Lock className="h-3 w-3" />
                      <span>{rep.redactedProofPreview}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </aside>

          {/* Right Pane: Full Explainable Case Dossier */}
          <section className="lg:col-span-7 xl:col-span-8">
            <CaseDossier
              activeCase={activeCase}
              onIssueChallenge={handleChallenge}
              onVerifyClaimant={handleVerify}
              onConfirmRecovery={handleRecover}
            />
          </section>
        </div>
      </main>

      <ReportModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        onSubmit={handleSubmitReport}
      />
    </div>
  );
}

export default App;
