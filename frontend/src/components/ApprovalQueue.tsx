import { Check, Loader2, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { AuditLog } from '../types/database';

interface ApprovalQueueProps {
  auditLogs: AuditLog[];
  onApprove: (log: AuditLog) => Promise<void>;
  onReject: (log: AuditLog) => Promise<void>;
}

export function ApprovalQueue({
  auditLogs,
  onApprove,
  onReject,
}: ApprovalQueueProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});

  async function handleApprove(log: AuditLog) {
    setBusyId(log.id);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[log.id];
      return next;
    });

    try {
      await onApprove(log);
    } catch (err) {
      setItemErrors((prev) => ({
        ...prev,
        [log.id]:
          err instanceof Error ? err.message : 'Approval request failed.',
      }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(log: AuditLog) {
    setBusyId(log.id);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[log.id];
      return next;
    });

    try {
      await onReject(log);
    } catch (err) {
      setItemErrors((prev) => ({
        ...prev,
        [log.id]: err instanceof Error ? err.message : 'Reject failed.',
      }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      aria-label="AI Approval Queue"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-xs"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-[#F1EDE4] bg-[#FAF8F4] px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[#7C3AED]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-700">
            AI Approval Queue (Audit Log)
          </h2>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
            auditLogs.length > 0
              ? 'bg-purple-100 text-[#7C3AED]'
              : 'bg-stone-100 text-stone-500'
          }`}
        >
          {auditLogs.length} Pending
        </span>
      </div>

      {/* Queue Body */}
      <div className="max-h-[300px] overflow-y-auto p-3.5 space-y-2.5">
        {auditLogs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5E0D5] bg-[#FAF8F4]/60 px-4 py-6 text-center">
            <p className="text-xs font-medium text-stone-500">
              No pending AI approvals
            </p>
            <p className="mt-1 text-[11px] text-stone-400">
              Proposed task updates and team alerts from chat analysis will appear here.
            </p>
          </div>
        ) : (
          auditLogs.map((log) => {
            const isBusy = busyId === log.id;
            const errMsg = itemErrors[log.id];

            return (
              <div
                key={log.id}
                className="rounded-xl border border-[#EAE6DD] bg-[#FAF8F4]/60 p-3 transition hover:border-purple-200"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-purple-100/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7C3AED]">
                    {log.action_type || 'PROPOSED ACTION'}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {new Date(log.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                <p className="mt-2 text-xs font-medium leading-relaxed text-stone-800">
                  {log.description}
                </p>

                {errMsg && (
                  <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                    {errMsg}
                  </p>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleApprove(log)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleReject(log)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-stone-200/80 px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-300/80 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
