import type {
  ApproveActionResponse,
  GeneratePlanResponse,
  SemanticSearchResponse,
} from '../types/database';

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function postJson<TResponse>(
  path: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<TResponse> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      `Cannot reach AI backend at ${API_URL}. Make sure the FastAPI server is running.`,
    );
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    try {
      const errorData = (await response.json()) as { detail?: string; message?: string };
      detail = errorData.detail || errorData.message || detail;
    } catch {
      // Ignore JSON parse errors on error responses
    }
    throw new Error(detail);
  }

  try {
    return (await response.json()) as TResponse;
  } catch {
    return {} as TResponse;
  }
}

export async function generateLaunchPlan(payload: {
  project_id: string | null;
  brief: string;
}): Promise<GeneratePlanResponse> {
  return postJson<GeneratePlanResponse>('/generate-plan', payload);
}

export async function semanticSearch(
  payload: {
    project_id: string | null;
    query: string;
  },
  signal?: AbortSignal,
): Promise<SemanticSearchResponse> {
  return postJson<SemanticSearchResponse>('/semantic-search', payload, signal);
}

export async function approveAuditAction(payload: {
  audit_id: string;
  decision: 'Approved' | 'Rejected';
}): Promise<ApproveActionResponse> {
  return postJson<ApproveActionResponse>('/approve-action', payload);
}

/**
 * Fires a background analysis request when a chat message is sent.
 * Errors are swallowed cleanly so chat remains responsive even if the backend isn't running yet.
 */
export function analyzeMessageInBackground(payload: {
  project_id: string;
  message: string;
}): void {
  void postJson<unknown>('/analyze-message', payload).catch((err: unknown) => {
    console.warn('[analyze-message] Background AI analysis skipped:', err);
  });
}
