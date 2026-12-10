import { Layers, Megaphone, Terminal } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Task, TaskStatus, TaskTeam } from '../types/database';

interface KanbanBoardProps {
  tasks: Task[];
  onCycleStatus: (task: Task) => void;
}

interface ColumnConfig {
  team: TaskTeam;
  label: string;
  icon: ReactNode;
}

const COLUMNS: ColumnConfig[] = [
  {
    team: 'Product',
    label: 'PRODUCT',
    icon: <Layers className="h-3.5 w-3.5 text-[#7C3AED]" />,
  },
  {
    team: 'Engineering',
    label: 'ENGINEERING',
    icon: <Terminal className="h-3.5 w-3.5 text-[#7C3AED]" />,
  },
  {
    team: 'Marketing',
    label: 'MARKETING',
    icon: <Megaphone className="h-3.5 w-3.5 text-[#7C3AED]" />,
  },
];

const STATUS_BADGE_MAP: Record<
  TaskStatus,
  { label: string; className: string }
> = {
  Blocked: {
    label: 'BLOCKED',
    className: 'bg-red-50 text-red-700 ring-1 ring-red-200/90',
  },
  'In-Progress': {
    label: 'IN-PROGRESS',
    className: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/90',
  },
  Todo: {
    label: 'TODO',
    className: 'bg-stone-100 text-stone-700 ring-1 ring-stone-200/90',
  },
  Done: {
    label: 'DONE',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/90',
  },
};

export function KanbanBoard({ tasks, onCycleStatus }: KanbanBoardProps) {
  return (
    <section aria-label="Team Kanban Board" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
          Launch Execution Board
        </h2>
        <span className="text-xs text-stone-400">
          Click any task card to cycle status
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {COLUMNS.map((col) => {
          const columnTasks = tasks.filter((task) => task.team === col.team);

          return (
            <div
              key={col.team}
              className="flex min-h-[340px] flex-col rounded-2xl border border-[#E7E3DA] bg-[#F6F3EC]/70 p-3.5"
            >
              {/* Column Header */}
              <div className="mb-3 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-purple-100/80">
                    {col.icon}
                  </span>
                  <h3 className="text-xs font-bold tracking-wider text-stone-700">
                    {col.label}
                  </h3>
                </div>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-stone-600 ring-1 ring-[#E7E3DA]">
                  {columnTasks.length}
                </span>
              </div>

              {/* Cards */}
              <div className="flex flex-1 flex-col gap-3">
                {columnTasks.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#DFDAD0] bg-white/50 p-4 text-center text-xs text-stone-400">
                    No {col.team.toLowerCase()} tasks
                  </div>
                ) : (
                  columnTasks.map((task) => {
                    const badge =
                      STATUS_BADGE_MAP[task.status] ?? STATUS_BADGE_MAP.Todo;

                    return (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => onCycleStatus(task)}
                        title="Click to cycle status (Todo → In-Progress → Blocked → Done)"
                        className="group relative w-full overflow-hidden rounded-xl border border-[#E7E3DA] bg-white text-left shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-purple-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/30 cursor-pointer"
                      >
                        {/* Top Purple Accent Bar */}
                        <div className="h-1.5 w-full bg-[#7C3AED]" />

                        <div className="p-3.5">
                          <p className="text-sm font-semibold leading-snug text-stone-900 group-hover:text-[#6D28D9] transition-colors">
                            {task.title}
                          </p>

                          <div className="mt-3 flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${badge.className}`}
                            >
                              {badge.label}
                            </span>

                            <span className="text-[10px] font-medium text-stone-400 opacity-0 transition-opacity group-hover:opacity-100">
                              Cycle →
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
