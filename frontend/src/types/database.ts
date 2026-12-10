export type TaskTeam = 'Product' | 'Engineering' | 'Marketing';
export type TaskStatus = 'Todo' | 'In-Progress' | 'Blocked' | 'Done';
export type AuditStatus = 'Pending' | 'Approved' | 'Rejected';

export interface Workspace {
  id: string;
  name: string;
  created_at: string;
}

export interface Project {
  id: string;
  workspace_id: string;
  title: string;
  brief: string | null;
  health_status: string;
  health_score: number;
  ai_brief: string | null;
  created_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  team: TaskTeam;
  status: TaskStatus;
  created_at: string;
}

export interface Message {
  id: string;
  project_id: string;
  sender: string;
  content: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  project_id: string;
  action_type: string;
  description: string;
  proposed_payload: Record<string, unknown> | null;
  status: AuditStatus;
  created_at: string;
}

export interface GeneratePlanResponse {
  status?: string;
  message?: string;
  project_id?: string;
  tasks_created?: number;
}

export interface SemanticSearchSource {
  id?: string;
  type?: string;
  title?: string;
  content?: string;
  similarity?: number;
}

export interface SemanticSearchResponse {
  answer?: string;
  response?: string;
  result?: string;
  latency_ms?: number;
  sources?: SemanticSearchSource[];
}

export interface ApproveActionResponse {
  status?: string;
  message?: string;
}

export interface AnalyzeMessageResponse {
  status?: string;
  blocker_detected?: boolean;
  update_detected?: boolean;
  reason?: string;
  audit_log?: AuditLog | null;
}
