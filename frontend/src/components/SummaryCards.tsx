import { Activity, AlertTriangle, CheckCircle2, Sparkles } from 'lucide-react';
import type { Project, Task } from '../types/database';

interface SummaryCardsProps {
  project: Project | null;
  tasks: Task[];
}

export function SummaryCards({ project, tasks }: SummaryCardsProps) {
  const healthStatus = project?.health_status || 'Healthy';
  const isHealthy = healthStatus.toLowerCase() === 'healthy';
  const healthScore = project?.health_score ?? 100;
  const aiBrief =
    project?.ai_brief?.trim() ||
    'Waiting for AI launch synthesis. Paste a new launch brief or send team updates in chat.';

  const blockedTasks = tasks.filter((t) => t.status === 'Blocked');
  const inProgressCount = tasks.filter((t) => t.status === 'In-Progress').length;
  const doneCount = tasks.filter((t) => t.status === 'Done').length;

  let summaryLine: string;
  if (blockedTasks.length > 0) {
    const names = blockedTasks
      .slice(0, 2)
      .map((t) => `'${t.title}'`)
      .join(', ');
    const extra = blockedTasks.length > 2 ? ` +${blockedTasks.length - 2} more` : '';
    summaryLine = `${blockedTasks.length} blocked task${blockedTasks.length > 1 ? 's' : ''} (${names}${extra}) affecting launch progress`;
  } else if (!isHealthy) {
    summaryLine = 'Launch velocity requires attention across active tracks';
  } else if (tasks.length === 0) {
    summaryLine = 'No tasks scheduled yet for this launch';
  } else {
    summaryLine = `${doneCount} of ${tasks.length} tasks completed · ${inProgressCount} in progress · No active blockers`;
  }

  return (
    <section
      aria-label="Project Summary"
      className="grid grid-cols-1 gap-4 md:grid-cols-2"
    >
      {/* Card 1: LAUNCH HEALTH */}
      <div className="flex flex-col justify-between rounded-2xl border border-[#E7E3DA] bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              LAUNCH HEALTH
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isHealthy
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                  : 'bg-red-50 text-red-700 ring-1 ring-red-200/80'
              }`}
            >
              {isHealthy ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" />
              )}
              {isHealthy ? 'On Track' : 'Attention'}
            </span>
          </div>

          <div className="mt-3 flex items-baseline gap-2.5">
            <h2
              className={`text-3xl font-bold tracking-tight ${
                isHealthy ? 'text-emerald-600' : 'text-red-600'
              }`}
            >
              {isHealthy ? 'Healthy' : healthStatus}
            </h2>
          </div>

          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            {summaryLine}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#F3EFE6] pt-3 text-xs text-stone-500">
          <span className="inline-flex items-center gap-1 font-medium text-stone-700">
            <Activity className="h-3.5 w-3.5 text-stone-400" />
            {tasks.length} Total
          </span>
          <span className="text-stone-300">•</span>
          <span className="text-blue-600 font-medium">{inProgressCount} In Progress</span>
          <span className="text-stone-300">•</span>
          <span className={blockedTasks.length > 0 ? 'text-red-600 font-semibold' : ''}>
            {blockedTasks.length} Blocked
          </span>
          <span className="text-stone-300">•</span>
          <span className="text-emerald-600 font-medium">{doneCount} Done</span>
        </div>
      </div>

      {/* Card 2: AI BRIEF (Bold Purple #7C3AED) */}
      <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl bg-[#7C3AED] p-5 text-white shadow-md shadow-purple-700/15">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl"
        />

        <div className="relative">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-200">
              <Sparkles className="h-3.5 w-3.5" />
              AI BRIEF
            </span>
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-purple-100">
              Launch Score
            </span>
          </div>

          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="text-4xl font-extrabold tracking-tight text-white">
              {healthScore}%
            </span>
            <span className="text-xs font-medium text-purple-200">
              readiness confidence
            </span>
          </div>

          <blockquote className="mt-2.5 border-l-2 border-purple-300/60 pl-3 text-sm leading-relaxed text-purple-50">
            “{aiBrief}”
          </blockquote>
        </div>
      </div>
    </section>
  );
}
