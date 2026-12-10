import { useCallback, useEffect, useRef, useState } from 'react';
import { analyzeMessage, approveAuditAction } from '../lib/api';
import { ensureDefaultProjectSeeded } from '../lib/seed';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AuditLog,
  Message,
  Project,
  Task,
  TaskStatus,
  Workspace,
} from '../types/database';

const STATUS_CYCLE: Record<TaskStatus, TaskStatus> = {
  Todo: 'In-Progress',
  'In-Progress': 'Blocked',
  Blocked: 'Done',
  Done: 'Todo',
};

export interface WorkspaceDataState {
  workspace: Workspace | null;
  project: Project | null;
  tasks: Task[];
  messages: Message[];
  auditLogs: AuditLog[];
  loading: boolean;
  error: string | null;
  realtimeConnected: boolean;
  isConfigured: boolean;
  isAnalyzingChat: boolean;
  actionBanner: { type: 'error' | 'info'; message: string } | null;
  clearActionBanner: () => void;
  cycleTaskStatus: (task: Task) => Promise<void>;
  approveAuditLog: (log: AuditLog) => Promise<void>;
  rejectAuditLog: (log: AuditLog) => Promise<void>;
  sendMessage: (content: string, sender: string) => Promise<void>;
  refreshAll: () => Promise<void>;
}

export function useWorkspaceData(): WorkspaceDataState {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState<boolean>(false);
  const [isAnalyzingChat, setIsAnalyzingChat] = useState<boolean>(false);
  const [actionBanner, setActionBanner] = useState<{
    type: 'error' | 'info';
    message: string;
  } | null>(null);

  const activeProjectIdRef = useRef<string | null>(null);

  const loadProjectChildren = useCallback(async (projectId: string) => {
    if (!supabase) return;

    const [tasksRes, messagesRes, auditRes] = await Promise.all([
      supabase
        .from('tasks')
        .select('id, project_id, title, team, status, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true }),
      supabase
        .from('messages')
        .select('id, project_id, sender, content, created_at')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true }),
      supabase
        .from('audit_logs')
        .select('id, project_id, action_type, description, proposed_payload, status, created_at')
        .eq('project_id', projectId)
        .eq('status', 'Pending')
        .order('created_at', { ascending: false }),
    ]);

    if (tasksRes.error) throw tasksRes.error;
    if (messagesRes.error) throw messagesRes.error;
    if (auditRes.error) throw auditRes.error;

    setTasks((tasksRes.data ?? []) as Task[]);
    setMessages((messagesRes.data ?? []) as Message[]);
    setAuditLogs((auditRes.data ?? []) as AuditLog[]);
  }, []);

  const fetchInitialData = useCallback(
    async (showSpinner = true) => {
      if (!supabase) {
        setLoading(false);
        return;
      }

      if (showSpinner) {
        setLoading(true);
      }
      setError(null);

      try {
        await ensureDefaultProjectSeeded(supabase);

        const { data: projectRows, error: projectErr } = await supabase
          .from('projects')
          .select('id, workspace_id, title, brief, health_status, health_score, ai_brief, created_at')
          .order('created_at', { ascending: false })
          .limit(1);

        if (projectErr) throw projectErr;

        const latestProject = (projectRows?.[0] as Project | undefined) ?? null;
        setProject(latestProject);
        activeProjectIdRef.current = latestProject?.id ?? null;

        if (latestProject) {
          if (latestProject.workspace_id) {
            const { data: wsRow } = await supabase
              .from('workspaces')
              .select('id, name, created_at')
              .eq('id', latestProject.workspace_id)
              .maybeSingle();
            setWorkspace((wsRow as Workspace | null) ?? null);
          }
          await loadProjectChildren(latestProject.id);
        } else {
          setTasks([]);
          setMessages([]);
          setAuditLogs([]);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load workspace from Supabase.';
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    [loadProjectChildren],
  );

  useEffect(() => {
    if (!supabase) return;
    const timer = window.setTimeout(() => {
      void fetchInitialData(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchInitialData]);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;

    const channel = client
      .channel('ai-team-os-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'projects' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const inserted = payload.new as Project;
            setProject(inserted);
            activeProjectIdRef.current = inserted.id;
            void loadProjectChildren(inserted.id);
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Project;
            if (activeProjectIdRef.current === updated.id || !activeProjectIdRef.current) {
              setProject(updated);
              activeProjectIdRef.current = updated.id;
            }
          } else if (payload.eventType === 'DELETE') {
            const deleted = payload.old as { id?: string };
            if (deleted.id && deleted.id === activeProjectIdRef.current) {
              void fetchInitialData();
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks' },
        (payload) => {
          const currentProjectId = activeProjectIdRef.current;
          if (payload.eventType === 'INSERT') {
            const created = payload.new as Task;
            if (currentProjectId && created.project_id !== currentProjectId) return;
            setTasks((prev) =>
              prev.some((t) => t.id === created.id) ? prev : [...prev, created],
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Task;
            if (currentProjectId && updated.project_id !== currentProjectId) return;
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
          } else if (payload.eventType === 'DELETE') {
            const deleted = payload.old as { id?: string };
            if (deleted.id) {
              setTasks((prev) => prev.filter((t) => t.id !== deleted.id));
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          const currentProjectId = activeProjectIdRef.current;
          if (payload.eventType === 'INSERT') {
            const created = payload.new as Message;
            if (currentProjectId && created.project_id !== currentProjectId) return;
            setMessages((prev) =>
              prev.some((m) => m.id === created.id) ? prev : [...prev, created],
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Message;
            if (currentProjectId && updated.project_id !== currentProjectId) return;
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          } else if (payload.eventType === 'DELETE') {
            const deleted = payload.old as { id?: string };
            if (deleted.id) {
              setMessages((prev) => prev.filter((m) => m.id !== deleted.id));
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_logs' },
        (payload) => {
          const currentProjectId = activeProjectIdRef.current;
          if (payload.eventType === 'INSERT') {
            const created = payload.new as AuditLog;
            if (currentProjectId && created.project_id !== currentProjectId) return;
            if (created.status !== 'Pending') return;
            setAuditLogs((prev) =>
              prev.some((a) => a.id === created.id) ? prev : [created, ...prev],
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as AuditLog;
            if (currentProjectId && updated.project_id !== currentProjectId) return;
            if (updated.status !== 'Pending') {
              setAuditLogs((prev) => prev.filter((a) => a.id !== updated.id));
            } else {
              setAuditLogs((prev) => {
                const exists = prev.some((a) => a.id === updated.id);
                return exists
                  ? prev.map((a) => (a.id === updated.id ? updated : a))
                  : [updated, ...prev];
              });
            }
          } else if (payload.eventType === 'DELETE') {
            const deleted = payload.old as { id?: string };
            if (deleted.id) {
              setAuditLogs((prev) => prev.filter((a) => a.id !== deleted.id));
            }
          }
        },
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      setRealtimeConnected(false);
      void client.removeChannel(channel);
    };
  }, [fetchInitialData, loadProjectChildren]);

  const cycleTaskStatus = useCallback(async (task: Task) => {
    if (!supabase) return;

    const nextStatus = STATUS_CYCLE[task.status] ?? 'Todo';
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t)),
    );

    const { error: updateErr } = await supabase
      .from('tasks')
      .update({ status: nextStatus })
      .eq('id', task.id);

    if (updateErr) {
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? { ...t, status: task.status } : t)),
      );
      setActionBanner({
        type: 'error',
        message: `Could not update "${task.title}": ${updateErr.message}`,
      });
    }
  }, []);

  const approveAuditLog = useCallback(async (log: AuditLog) => {
    setActionBanner(null);
    await approveAuditAction({
      audit_id: log.id,
      decision: 'Approved',
    });
    setAuditLogs((prev) => prev.filter((item) => item.id !== log.id));
  }, []);

  const rejectAuditLog = useCallback(async (log: AuditLog) => {
    setActionBanner(null);
    await approveAuditAction({
      audit_id: log.id,
      decision: 'Rejected',
    });
    setAuditLogs((prev) => prev.filter((item) => item.id !== log.id));
  }, []);

  const sendMessage = useCallback(
    async (content: string, sender: string) => {
      if (!supabase || !project) return;
      const trimmed = content.trim();
      if (!trimmed) return;

      const { data: inserted, error: insertErr } = await supabase
        .from('messages')
        .insert({
          project_id: project.id,
          sender: sender.trim() || 'Team Member',
          content: trimmed,
        })
        .select('id, project_id, sender, content, created_at')
        .single();

      if (insertErr) {
        setActionBanner({
          type: 'error',
          message: `Failed to send message: ${insertErr.message}`,
        });
        throw insertErr;
      }

      if (inserted) {
        const msg = inserted as Message;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }

      // Immediately analyze message via FastAPI (VITE_API_URL) and sync any pending approval item
      setIsAnalyzingChat(true);
      void analyzeMessage({
        project_id: project.id,
        message: trimmed,
      })
        .then((res) => {
          const createdLog = res.audit_log;
          if (createdLog && createdLog.status === 'Pending') {
            setAuditLogs((prev) =>
              prev.some((item) => item.id === createdLog.id)
                ? prev
                : [createdLog, ...prev],
            );
          }
        })
        .catch((err: unknown) => {
          const msg =
            err instanceof Error
              ? err.message
              : 'Chat analysis request to AI backend failed.';
          setActionBanner({
            type: 'error',
            message: msg,
          });
        })
        .finally(() => {
          setIsAnalyzingChat(false);
        });
    },
    [project],
  );

  return {
    workspace,
    project,
    tasks,
    messages,
    auditLogs,
    loading,
    error,
    realtimeConnected,
    isConfigured: isSupabaseConfigured,
    isAnalyzingChat,
    actionBanner,
    clearActionBanner: () => setActionBanner(null),
    cycleTaskStatus,
    approveAuditLog,
    rejectAuditLog,
    sendMessage,
    refreshAll: fetchInitialData,
  };
}
