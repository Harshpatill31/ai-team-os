import { FileText, Loader2, Sparkles, X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { generateLaunchPlan } from '../lib/api';

interface LaunchBriefModalProps {
  isOpen: boolean;
  projectId: string | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const SAMPLE_BRIEF =
  'We need to ship Mobile App Launch v2 by Friday. Product still needs final acceptance criteria signed off. Engineering has to wrap up the Auth service OAuth flow and Payments API webhook retries. Marketing needs the hero landing page live once product messaging is locked.';

export function LaunchBriefModal({
  isOpen,
  projectId,
  onClose,
  onSuccess,
}: LaunchBriefModalProps) {
  const [brief, setBrief] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = brief.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await generateLaunchPlan({
        project_id: projectId,
        brief: trimmed,
      });
      setBrief('');
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate AI plan from backend.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launch-brief-modal-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5E0D5] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#F1EDE4] bg-[#FAF8F4] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-100 text-[#7C3AED]">
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="launch-brief-modal-title"
                className="text-base font-semibold text-stone-900"
              >
                New Launch Brief
              </h2>
              <p className="text-xs text-stone-500">
                Paste a messy launch brief — AI will turn it into tasks across Product, Engineering & Marketing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 disabled:opacity-50 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label
                htmlFor="launch-brief-textarea"
                className="text-xs font-semibold uppercase tracking-wider text-stone-500"
              >
                Launch Context / Brain Dump
              </label>
              <button
                type="button"
                onClick={() => setBrief(SAMPLE_BRIEF)}
                className="text-xs font-medium text-[#7C3AED] hover:text-[#6D28D9] cursor-pointer"
              >
                Use sample brief
              </button>
            </div>
            <textarea
              id="launch-brief-textarea"
              rows={6}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              placeholder="Paste Slack threads, meeting notes, blockers, launch deadlines, or goals..."
              className="w-full resize-y rounded-xl border border-[#E5E0D5] bg-[#FAF8F4] p-3.5 text-sm leading-relaxed text-stone-800 placeholder:text-stone-400 focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-3 focus:ring-purple-500/15"
              required
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-[#E5E0D5] bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !brief.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-purple-600/20 transition hover:bg-[#6D28D9] disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generating Plan…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Generate AI Plan</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
