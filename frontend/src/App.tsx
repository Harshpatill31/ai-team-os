import { AlertCircle, Database, Loader2, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { ApprovalQueue } from './components/ApprovalQueue';
import { KanbanBoard } from './components/KanbanBoard';
import { LaunchBriefModal } from './components/LaunchBriefModal';
import { SummaryCards } from './components/SummaryCards';
import { TeamChat } from './components/TeamChat';
import { TopNav } from './components/TopNav';
import { useWorkspaceData } from './hooks/useWorkspaceData';

export function App() {
  const {
    workspace,
    project,
    tasks,
    messages,
    auditLogs,
    loading,
    error,
    realtimeConnected,
    isConfigured,
    isAnalyzingChat,
    actionBanner,
    clearActionBanner,
    cycleTaskStatus,
    approveAuditLog,
    rejectAuditLog,
    sendMessage,
    refreshAll,
  } = useWorkspaceData();

  const [isBriefModalOpen, setIsBriefModalOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-stone-900 flex flex-col">
      <TopNav
        projectId={project?.id ?? null}
        workspaceName={workspace?.name}
        projectTitle={project?.title}
        realtimeConnected={realtimeConnected}
        onOpenNewBrief={() => setIsBriefModalOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-5 py-5 lg:px-7">
        {/* Supabase Env Configuration Notice */}
        {!isConfigured && (
          <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3.5 text-sm text-amber-900">
            <Database className="mt-0.5 h-4.5 w-4.5 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Supabase credentials needed</p>
              <p className="mt-0.5 text-xs text-amber-800">
                Update <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">frontend/.env</code>, then restart the dev server to auto-seed{' '}
                <span className="font-medium">Acme Launch</span> and enable live sync.
              </p>
            </div>
          </div>
        )}

        {/* Load Error Banner */}
        {error && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4.5 w-4.5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        )}

        {/* Action Feedback Banner */}
        {actionBanner && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{actionBanner.message}</span>
            </div>
            <button
              type="button"
              onClick={clearActionBanner}
              className="rounded p-1 text-red-600 hover:bg-red-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-2xl border border-[#E7E3DA] bg-white/70">
            <Loader2 className="h-7 w-7 animate-spin text-[#7C3AED]" />
            <p className="text-sm font-medium text-stone-600">
              Syncing workspace & launch tasks from Supabase…
            </p>
          </div>
        ) : (
          /* Main 70% / 30% Split Dashboard */
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
            {/* Main Left/Center Area (70% width) */}
            <div className="w-full space-y-5 lg:w-[70%]">
              <SummaryCards project={project} tasks={tasks} />
              <KanbanBoard
                tasks={tasks}
                onCycleStatus={(task) => {
                  void cycleTaskStatus(task);
                }}
              />
            </div>

            {/* Right Sidebar (30% width) */}
            <aside
              aria-label="AI Approvals and Live Team Chat"
              className="flex w-full flex-col gap-5 lg:w-[30%]"
            >
              <ApprovalQueue
                auditLogs={auditLogs}
                onApprove={approveAuditLog}
                onReject={rejectAuditLog}
              />
              <TeamChat
                messages={messages}
                projectId={project?.id ?? null}
                isAnalyzing={isAnalyzingChat}
                onSendMessage={sendMessage}
              />
            </aside>
          </div>
        )}
      </main>

      <LaunchBriefModal
        isOpen={isBriefModalOpen}
        projectId={project?.id ?? null}
        onClose={() => setIsBriefModalOpen(false)}
        onSuccess={() => {
          void refreshAll();
        }}
      />
    </div>
  );
}

export default App;
