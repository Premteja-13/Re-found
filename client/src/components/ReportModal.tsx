import React, { useState } from 'react';
import {
  Camera,
  Lock,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CreateReportPayload } from '../api';
import { ReportType } from '../types';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateReportPayload) => Promise<void>;
}

const PRESETS: Array<{ label: string; badge: string; data: Omit<CreateReportPayload, 'imageFile'> }> = [
  {
    label: 'Match Existing Headphones (Test Owner)',
    badge: 'Strong Match',
    data: {
      type: 'LOST',
      title: 'Dark Blue Sony Headphones (No Case)',
      description: 'Misplaced my dark blue Sony WH-1000XM5 headphones in Engineering Hall. Right hinge has a small scuff.',
      locationName: 'Engineering Block B Lobby',
      locationZone: 'North Campus',
      eventTimestamp: new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString().slice(0, 16),
      reporterAlias: 'Kiran D.',
      contactEmail: 'kiran.d@campus.edu',
      secretDetail: 'Inside the zipper pouch is a yellow sticky note mentioning CS304 Lab and serial 8842.',
      secretHintQuestion: 'What handwritten note or item is inside the inner pocket?',
    },
  },
  {
    label: 'Log Found Apple AirPods Pro Case',
    badge: 'New Intake',
    data: {
      type: 'FOUND',
      title: 'White Apple AirPods Pro in Silicone Case',
      description: 'Found white AirPods Pro inside a sage green silicone cover with a tiny scratch near the charging LED.',
      locationName: 'Main Library Coffee Bar',
      locationZone: 'North Campus',
      eventTimestamp: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString().slice(0, 16),
      reporterAlias: 'Devon M.',
      contactEmail: 'devon.m@campus.edu',
      secretDetail: 'Custom engraving inside lid reads M.V. 2025.',
      secretHintQuestion: 'What custom engraving appears inside the lid?',
    },
  },
  {
    label: 'Contradiction Decoy (Silver Laptop)',
    badge: 'Trap Test',
    data: {
      type: 'FOUND',
      title: 'Silver MacBook Pro 14 (No Stickers)',
      description: 'Found a clean silver 14-inch MacBook Pro with zero stickers on the lid.',
      locationName: 'South Transit Bus Bay 2',
      locationZone: 'South Transit',
      eventTimestamp: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString().slice(0, 16),
      reporterAlias: 'Transit Desk',
      contactEmail: 'transit@metro.org',
      secretDetail: 'Sticker-free lid; guest profile active.',
      secretHintQuestion: 'What user profile name appears on the login screen?',
    },
  },
];

export const ReportModal: React.FC<ReportModalProps> = ({ open, onClose, onSubmit }) => {
  const [type, setType] = useState<ReportType>('LOST');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [locationName, setLocationName] = useState('');
  const [locationZone, setLocationZone] = useState('North Campus');
  const [eventTimestamp, setEventTimestamp] = useState(
    new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString().slice(0, 16),
  );
  const [reporterAlias, setReporterAlias] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [secretDetail, setSecretDetail] = useState('');
  const [secretHintQuestion, setSecretHintQuestion] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const applyPreset = (preset: (typeof PRESETS)[number]['data']) => {
    setType(preset.type);
    setTitle(preset.title);
    setDescription(preset.description);
    setLocationName(preset.locationName);
    setLocationZone(preset.locationZone);
    setEventTimestamp(preset.eventTimestamp);
    setReporterAlias(preset.reporterAlias);
    setContactEmail(preset.contactEmail);
    setSecretDetail(preset.secretDetail);
    setSecretHintQuestion(preset.secretHintQuestion);
    setError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setImageFile(file);
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setImagePreview(String(reader.result));
      reader.readAsDataURL(file);
    } else {
      setImagePreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        type,
        title,
        description,
        locationName,
        locationZone,
        eventTimestamp: new Date(eventTimestamp).toISOString(),
        reporterAlias: reporterAlias || 'Citizen Reporter',
        contactEmail: contactEmail || 'citizen@refound.local',
        secretDetail,
        secretHintQuestion,
        imageFile,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-800 bg-slate-900/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Log Forensic Evidence Report</h2>
              <p className="text-xs text-slate-400">
                AI extracts characteristics, detects contradictions & investigates matches automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {/* Quick Hackathon Demo Presets */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Quick Demo Scenarios (1-Click Autofill)
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset.data)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-amber-500/50 hover:bg-slate-800"
                >
                  <span>{preset.label}</span>
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                    {preset.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Type Toggle */}
          <div className="grid grid-cols-2 gap-3">
            {(['LOST', 'FOUND'] as ReportType[]).map((itemType) => {
              const active = type === itemType;
              return (
                <button
                  key={itemType}
                  type="button"
                  onClick={() => setType(itemType)}
                  className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                    active
                      ? itemType === 'LOST'
                        ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                        : 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  {itemType === 'LOST' ? <Search className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                  {itemType === 'LOST' ? 'I Lost Something' : 'I Found Something'}
                </button>
              );
            })}
          </div>

          {/* Multimodal Photo Upload */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Evidence Photo (Optional — analyzed by Gemini Vision when configured)
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-3.5 transition hover:border-amber-500/50">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-slate-300">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-200">
                    {imageFile ? imageFile.name : 'Upload PNG, JPEG, or WebP photo'}
                  </p>
                  <p className="text-xs text-slate-400">
                    AI inspects brand markings, colors, wear patterns & accessories
                  </p>
                </div>
              </div>
              {imagePreview && (
                <img
                  src={imagePreview}
                  alt="Preview"
                  className="h-12 w-16 rounded-lg border border-slate-700 object-cover"
                />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Item Summary / Incomplete Title *
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Dark blue noise-cancelling headphones"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Observed Clues & Description *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Include imperfect memories: color, scratches, stickers, sleeve, contents..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Specific Location *</label>
              <input
                required
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="e.g., Main Library 2nd Floor"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Corridor / Zone *</label>
              <select
                value={locationZone}
                onChange={(e) => setLocationZone(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              >
                <option value="North Campus">North Campus</option>
                <option value="Central Union">Central Union</option>
                <option value="West Athletics">West Athletics</option>
                <option value="South Transit">South Transit</option>
                <option value="East Quad">East Quad</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">When Lost / Found *</label>
              <input
                type="datetime-local"
                required
                value={eventTimestamp}
                onChange={(e) => setEventTimestamp(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Public Alias</label>
              <input
                value={reporterAlias}
                onChange={(e) => setReporterAlias(e.target.value)}
                placeholder="e.g., Alex R."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Privacy Vault */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="mb-2 flex items-center gap-2 text-amber-300">
              <Lock className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Protected Ownership Vault (Never Shown Publicly)
              </span>
            </div>
            <p className="mb-3 text-xs text-slate-400">
              Used exclusively by the Blind Verification Judge to confirm true ownership before coordinating handoff.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Sealed Secret Proof (Serial, Lockscreen, Contents, Initials)
                </label>
                <input
                  value={secretDetail}
                  onChange={(e) => setSecretDetail(e.target.value)}
                  placeholder="e.g., Sticky note inside pocket says CS304 Lab; serial ends 8842"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Blind Challenge Prompt (Optional)
                </label>
                <input
                  value={secretHintQuestion}
                  onChange={(e) => setSecretHintQuestion(e.target.value)}
                  placeholder="e.g., What note is inside the pocket?"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Private Contact Email (Redacted)
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@campus.edu"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? 'Investigating...' : 'Submit & Run AI Investigation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
