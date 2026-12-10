from __future__ import annotations

import json
import os
import time
from collections import defaultdict, deque
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from supabase import Client, create_client

load_dotenv(Path(__file__).with_name(".env"))

REASONING_MODEL = "gemini-2.5-flash"
EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIM = 768
QUERY_EMBEDDING_CACHE: dict[str, list[float]] = {}
MAX_QUERY_CACHE_SIZE = 500

app = FastAPI(title="AI Team OS API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request / Response / Structured Output Schemas
# ---------------------------------------------------------------------------


class GeneratePlanRequest(BaseModel):
    project_id: str = Field(..., min_length=1)
    brief: str = Field(..., min_length=1)


class PlannedTask(BaseModel):
    title: str = Field(..., min_length=1, description="Short actionable task title")
    team: Literal["Product", "Engineering", "Marketing"]
    depends_on_titles: list[str] = Field(
        default_factory=list,
        description="Exact titles of prerequisite tasks within this plan",
    )


class LaunchPlanSchema(BaseModel):
    tasks: list[PlannedTask] = Field(..., min_length=1)
    ai_brief: str = Field(
        ...,
        min_length=1,
        description="1-sentence executive summary of the launch plan",
    )


class GeneratePlanResponse(BaseModel):
    status: str
    project_id: str
    ai_brief: str
    tasks_created: int
    dependencies_created: int


class AnalyzeMessageRequest(BaseModel):
    project_id: str = Field(..., min_length=1)
    message: str = Field(..., min_length=1)


class MessageAnalysisSchema(BaseModel):
    is_blocker: bool = Field(
        ...,
        description="True if the message reports a delay, blocker, outage, or risk to a task",
    )
    is_status_update: bool = Field(
        default=False,
        description="True if the message reports progress, completion, or a status change on a task",
    )
    proposed_status: Literal["Blocked", "In-Progress", "Done", "Todo"] | None = Field(
        default=None,
        description="The new status implied by the message ('Blocked', 'In-Progress', 'Done', or 'Todo'), or null",
    )
    delayed_task_id: str | None = Field(
        default=None,
        description="UUID of the affected task from the provided list, or null",
    )
    delayed_task_title: str | None = Field(
        default=None,
        description="Exact title of the affected task, or null",
    )
    reason: str = Field(default="", description="Short reason for the classification")
    suggested_ai_brief: str = Field(
        default="",
        description="1-sentence executive launch brief reflecting the updated status or risk",
    )


class AnalyzeMessageResponse(BaseModel):
    status: str
    blocker_detected: bool
    update_detected: bool = False
    reason: str = ""
    audit_log: dict[str, Any] | None = None


class ApproveActionRequest(BaseModel):
    audit_id: str = Field(..., min_length=1)
    decision: Literal["Approved", "Rejected"]


class ApproveActionResponse(BaseModel):
    status: str
    audit_id: str
    decision: Literal["Approved", "Rejected"]


class SemanticSearchRequest(BaseModel):
    project_id: str | None = None
    query: str = Field(..., min_length=1)


class SemanticSearchSource(BaseModel):
    id: str | None = None
    type: str
    title: str
    content: str
    similarity: float


class SemanticSearchResponse(BaseModel):
    answer: str
    sources: list[SemanticSearchSource] = Field(default_factory=list)
    latency_ms: int


# ---------------------------------------------------------------------------
# Client & Vector Helpers
# ---------------------------------------------------------------------------


def get_supabase_client() -> Client:
    """Create a Supabase client from environment variables."""
    url = os.getenv("SUPABASE_URL", "").strip()
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or os.getenv("SUPABASE_KEY")
        or ""
    ).strip()
    if not url or not key:
        raise HTTPException(
            status_code=500,
            detail="SUPABASE_URL and SUPABASE_KEY must be configured in backend/.env.",
        )
    return create_client(url, key)


def get_genai_client() -> genai.Client:
    """Create a Google GenAI client from GEMINI_API_KEY."""
    api_key = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="GEMINI_API_KEY must be configured in backend/.env.",
        )
    return genai.Client(api_key=api_key)


def format_pgvector(values: list[float]) -> str:
    """Serialize a float vector into PostgreSQL pgvector literal syntax."""
    return "[" + ",".join(f"{v:.8f}" for v in values) + "]"


def embed_texts(client: genai.Client, texts: list[str]) -> list[list[float]]:
    """Generate 768-dimensional embeddings using gemini-embedding-001."""
    if not texts:
        return []
    response = client.models.embed_content(
        model=EMBEDDING_MODEL,
        contents=texts,
        config={"output_dimensionality": 768},
    )
    embeddings = response.embeddings or []
    if len(embeddings) != len(texts):
        raise RuntimeError(
            f"Expected {len(texts)} embeddings from {EMBEDDING_MODEL}, got {len(embeddings)}."
        )
    vectors: list[list[float]] = []
    for item in embeddings:
        values = list(item.values or [])
        if len(values) != EMBEDDING_DIM:
            raise RuntimeError(
                f"Expected {EMBEDDING_DIM}-dim embedding, got {len(values)}."
            )
        vectors.append(values)
    return vectors


def parse_structured_response(response: Any, schema_cls: type[BaseModel]) -> Any:
    """Extract and validate a Pydantic structured output from a Gemini response."""
    if getattr(response, "parsed", None) is not None:
        if isinstance(response.parsed, schema_cls):
            return response.parsed
        return schema_cls.model_validate(response.parsed)
    text = getattr(response, "text", None)
    if not text:
        raise RuntimeError("Gemini returned an empty response.")
    return schema_cls.model_validate_json(text)


def find_downstream_tasks(
    blocked_task_id: str,
    dependencies: list[dict[str, Any]],
    tasks_by_id: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    Run deterministic BFS over task_dependencies starting from blocked_task_id.

    In task_dependencies, (task_id, depends_on_task_id) means task_id depends on
    depends_on_task_id. Therefore any task_id reachable via depends_on_task_id -> task_id
    is downstream of the delayed task.
    """
    dependents_of: dict[str, list[str]] = defaultdict(list)
    for edge in dependencies:
        dep_source = edge.get("depends_on_task_id")
        dep_target = edge.get("task_id")
        if dep_source and dep_target:
            dependents_of[dep_source].append(dep_target)

    # Sort adjacency lists for deterministic traversal across runs
    for key in dependents_of:
        dependents_of[key].sort()

    visited: set[str] = {blocked_task_id}
    queue: deque[str] = deque([blocked_task_id])
    downstream: list[dict[str, Any]] = []

    while queue:
        current_id = queue.popleft()
        for next_task_id in dependents_of.get(current_id, []):
            if next_task_id in visited:
                continue
            visited.add(next_task_id)
            queue.append(next_task_id)
            task_row = tasks_by_id.get(next_task_id)
            if task_row is not None:
                downstream.append(task_row)

    return downstream


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.get("/health")
def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"status": "ok"}


@app.post("/generate-plan", response_model=GeneratePlanResponse)
def generate_plan(payload: GeneratePlanRequest) -> GeneratePlanResponse:
    """Decompose a launch brief into tasks + dependencies and persist to Supabase."""
    brief = payload.brief.strip()
    if not brief:
        raise HTTPException(status_code=400, detail="Launch brief must not be empty.")

    sb = get_supabase_client()
    ai = get_genai_client()

    # Verify target project exists
    project_res = (
        sb.table("projects")
        .select("id, title")
        .eq("id", payload.project_id)
        .limit(1)
        .execute()
    )
    if not project_res.data:
        raise HTTPException(
            status_code=404,
            detail=f"Project '{payload.project_id}' was not found.",
        )

    prompt = (
        "You are an AI Chief of Staff for a cross-functional product launch team.\n"
        "Convert the following messy launch brief into a clean, actionable launch plan.\n"
        "Rules:\n"
        "- Create 5 to 9 concrete tasks distributed across 'Product', 'Engineering', and 'Marketing'.\n"
        "- Keep each task title concise (2 to 6 words) and unique.\n"
        "- Set `depends_on_titles` using exact titles from your generated tasks list where genuine prerequisites exist.\n"
        "- Provide `ai_brief` as a single crisp executive sentence summarizing the launch focus.\n\n"
        f"Launch Brief:\n{brief}"
    )

    try:
        gemini_res = ai.models.generate_content(
            model=REASONING_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
                response_schema=LaunchPlanSchema,
            ),
        )
        plan: LaunchPlanSchema = parse_structured_response(gemini_res, LaunchPlanSchema)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini plan generation failed: {exc}",
        ) from exc

    # Generate 768-dim embeddings for every planned task
    try:
        task_texts = [f"{t.team}: {t.title}" for t in plan.tasks]
        task_vectors = embed_texts(ai, task_texts)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini embedding generation failed: {exc}",
        ) from exc

    # Clear existing tasks for this project (task_dependencies cascades on delete)
    try:
        sb.table("tasks").delete().eq("project_id", payload.project_id).execute()

        rows_to_insert = [
            {
                "project_id": payload.project_id,
                "title": task.title.strip(),
                "team": task.team,
                "status": "Todo",
                "embedding": format_pgvector(vec),
            }
            for task, vec in zip(plan.tasks, task_vectors)
        ]

        insert_res = sb.table("tasks").insert(rows_to_insert).execute()
        inserted_tasks = insert_res.data or []
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to persist generated tasks to Supabase: {exc}",
        ) from exc

    # Map depends_on_titles to real UUIDs and persist task_dependencies
    title_to_id: dict[str, str] = {
        str(row["title"]).strip().lower(): str(row["id"])
        for row in inserted_tasks
        if row.get("id") and row.get("title")
    }

    dep_rows: list[dict[str, str]] = []
    seen_edges: set[tuple[str, str]] = set()
    for planned in plan.tasks:
        task_id = title_to_id.get(planned.title.strip().lower())
        if not task_id:
            continue
        for dep_title in planned.depends_on_titles:
            dep_id = title_to_id.get(dep_title.strip().lower())
            if not dep_id or dep_id == task_id:
                continue
            edge = (task_id, dep_id)
            if edge in seen_edges:
                continue
            seen_edges.add(edge)
            dep_rows.append({"task_id": task_id, "depends_on_task_id": dep_id})

    if dep_rows:
        try:
            sb.table("task_dependencies").insert(dep_rows).execute()
        except Exception as exc:
            raise HTTPException(
                status_code=500,
                detail=f"Failed to persist task dependencies: {exc}",
            ) from exc

    # Update project brief, summary, and baseline healthy metrics
    try:
        sb.table("projects").update(
            {
                "brief": brief,
                "ai_brief": plan.ai_brief.strip(),
                "health_status": "Healthy",
                "health_score": 100,
            }
        ).eq("id", payload.project_id).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to update project summary: {exc}",
        ) from exc

    return GeneratePlanResponse(
        status="ok",
        project_id=payload.project_id,
        ai_brief=plan.ai_brief.strip(),
        tasks_created=len(inserted_tasks),
        dependencies_created=len(dep_rows),
    )


@app.post("/analyze-message", response_model=AnalyzeMessageResponse)
def analyze_message(payload: AnalyzeMessageRequest) -> AnalyzeMessageResponse:
    """Embed a chat message, detect blockers with Gemini, run BFS, and queue an audit log."""
    message_text = payload.message.strip()
    if not message_text:
        raise HTTPException(status_code=400, detail="Message must not be empty.")

    sb = get_supabase_client()
    ai = get_genai_client()

    # 1. Generate 768-dim embedding and attach it to the latest matching message row
    try:
        msg_embedding = embed_texts(ai, [message_text])[0]
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to generate message embedding: {exc}",
        ) from exc

    try:
        msg_res = (
            sb.table("messages")
            .select("id")
            .eq("project_id", payload.project_id)
            .eq("content", message_text)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )
        if not msg_res.data:
            msg_res = (
                sb.table("messages")
                .select("id")
                .eq("project_id", payload.project_id)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
        if msg_res.data:
            msg_id = msg_res.data[0]["id"]
            sb.table("messages").update(
                {"embedding": format_pgvector(msg_embedding)}
            ).eq("id", msg_id).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to update message embedding in Supabase: {exc}",
        ) from exc

    # 2. Fetch all tasks and dependencies for the project
    try:
        tasks_res = (
            sb.table("tasks")
            .select("id, title, team, status")
            .eq("project_id", payload.project_id)
            .execute()
        )
        tasks: list[dict[str, Any]] = tasks_res.data or []
        if not tasks:
            return AnalyzeMessageResponse(
                status="ok",
                blocker_detected=False,
                reason="No tasks found for this project.",
            )

        task_ids = [str(t["id"]) for t in tasks]
        deps_res = (
            sb.table("task_dependencies")
            .select("task_id, depends_on_task_id")
            .in_("task_id", task_ids)
            .execute()
        )
        dependencies: list[dict[str, Any]] = deps_res.data or []
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch project tasks and dependencies: {exc}",
        ) from exc

    tasks_by_id: dict[str, dict[str, Any]] = {str(t["id"]): t for t in tasks}
    tasks_by_title: dict[str, dict[str, Any]] = {
        str(t["title"]).strip().lower(): t for t in tasks if t.get("title")
    }

    task_lines = "\n".join(
        f"- id={t['id']} | title={t['title']} | team={t['team']} | status={t['status']}"
        for t in tasks
    )
    dep_lines = "\n".join(
        f"- {tasks_by_id[d['task_id']]['title']} depends on {tasks_by_id[d['depends_on_task_id']]['title']}"
        for d in dependencies
        if d.get("task_id") in tasks_by_id and d.get("depends_on_task_id") in tasks_by_id
    ) or "None"

    analysis_prompt = (
        "You are monitoring team chat for a software product launch.\n"
        "Determine whether the latest chat message indicates that any existing task is:\n"
        "1) delayed, blocked, failing, or at risk (`is_blocker = true`, `proposed_status = 'Blocked'`), OR\n"
        "2) started, in progress, reopened, or completed (`is_status_update = true`, `proposed_status` in ['In-Progress', 'Done', 'Todo']).\n"
        "Only flag a change if the message clearly refers to one of the project tasks below and implies a different status.\n"
        "Return the matching `delayed_task_id` and `delayed_task_title` from the task list, `proposed_status`, and a 1-sentence `suggested_ai_brief`.\n\n"
        f"Project Tasks:\n{task_lines}\n\n"
        f"Task Dependencies:\n{dep_lines}\n\n"
        f"Chat Message:\n\"{message_text}\""
    )

    # 3. Ask Gemini with Structured Outputs
    try:
        gemini_res = ai.models.generate_content(
            model=REASONING_MODEL,
            contents=analysis_prompt,
            config=types.GenerateContentConfig(
                temperature=0.1,
                response_mime_type="application/json",
                response_schema=MessageAnalysisSchema,
            ),
        )
        analysis: MessageAnalysisSchema = parse_structured_response(
            gemini_res, MessageAnalysisSchema
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini message analysis failed: {exc}",
        ) from exc

    if not analysis.is_blocker and not analysis.is_status_update:
        return AnalyzeMessageResponse(
            status="ok",
            blocker_detected=False,
            update_detected=False,
            reason=analysis.reason,
        )

    target_task: dict[str, Any] | None = None
    if analysis.delayed_task_id:
        target_task = tasks_by_id.get(analysis.delayed_task_id.strip())
    if target_task is None and analysis.delayed_task_title:
        target_task = tasks_by_title.get(analysis.delayed_task_title.strip().lower())

    if target_task is None:
        return AnalyzeMessageResponse(
            status="ok",
            blocker_detected=False,
            update_detected=False,
            reason="Signal detected, but no matching task was identified.",
        )

    target_task_id = str(target_task["id"])
    new_status: Literal["Blocked", "In-Progress", "Done", "Todo"] = (
        "Blocked"
        if analysis.is_blocker
        else (analysis.proposed_status or "In-Progress")
    )

    if new_status == "Blocked":
        # 4a. Deterministic BFS over task_dependencies to find all downstream tasks
        downstream_tasks = find_downstream_tasks(target_task_id, dependencies, tasks_by_id)
        downstream_count = len(downstream_tasks)
        new_health_score = max(20, 100 - (1 + downstream_count) * 12)
        new_health_status = "At Risk"
        action_type = "MARK_TASK_BLOCKED"

        downstream_suffix = (
            f"impacts {downstream_count} downstream task{'s' if downstream_count != 1 else ''}"
        )
        description = (
            f"Mark '{target_task['title']}' as BLOCKED ({downstream_suffix}) & set Launch Health to At Risk"
        )
        new_ai_brief = (
            analysis.suggested_ai_brief.strip()
            or f"Launch at risk: '{target_task['title']}' is blocked, impacting {downstream_count} downstream task(s)."
        )
        proposed_payload: dict[str, Any] = {
            "blocked_task_id": target_task_id,
            "target_task_id": target_task_id,
            "blocked_task_title": target_task["title"],
            "new_status": "Blocked",
            "new_health_status": new_health_status,
            "downstream_count": downstream_count,
            "downstream_task_ids": [str(t["id"]) for t in downstream_tasks],
            "new_health_score": new_health_score,
            "new_ai_brief": new_ai_brief,
        }
    else:
        # 4b. Non-blocker status update (e.g., In-Progress, Done, Todo)
        remaining_blocked = sum(
            1
            for t in tasks
            if str(t["id"]) != target_task_id and t.get("status") == "Blocked"
        )
        new_health_status = "At Risk" if remaining_blocked > 0 else "Healthy"
        new_health_score = max(20, 100 - remaining_blocked * 12)
        action_type = "UPDATE_TASK_STATUS"
        description = (
            f"Update '{target_task['title']}' status to {new_status.upper()}"
        )
        new_ai_brief = (
            analysis.suggested_ai_brief.strip()
            or f"'{target_task['title']}' updated to {new_status} based on team chat."
        )
        proposed_payload = {
            "target_task_id": target_task_id,
            "target_task_title": target_task["title"],
            "new_status": new_status,
            "new_health_status": new_health_status,
            "new_health_score": new_health_score,
            "new_ai_brief": new_ai_brief,
        }

    # 5. Insert approval-gated action into audit_logs (never mutate tasks directly)
    try:
        audit_res = (
            sb.table("audit_logs")
            .insert(
                {
                    "project_id": payload.project_id,
                    "action_type": action_type,
                    "description": description,
                    "proposed_payload": proposed_payload,
                    "status": "Pending",
                }
            )
            .execute()
        )
        created_log = (audit_res.data or [None])[0]
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to insert pending audit log: {exc}",
        ) from exc

    return AnalyzeMessageResponse(
        status="ok",
        blocker_detected=(new_status == "Blocked"),
        update_detected=True,
        reason=analysis.reason,
        audit_log=created_log,
    )


@app.post("/approve-action", response_model=ApproveActionResponse)
def approve_action(payload: ApproveActionRequest) -> ApproveActionResponse:
    """Resolve a pending audit_logs entry and apply approved mutations to tasks and projects."""
    sb = get_supabase_client()

    try:
        audit_res = (
            sb.table("audit_logs")
            .select("id, project_id, action_type, proposed_payload, status")
            .eq("id", payload.audit_id)
            .limit(1)
            .execute()
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to fetch audit log: {exc}",
        ) from exc

    if not audit_res.data:
        raise HTTPException(
            status_code=404,
            detail=f"Audit log '{payload.audit_id}' was not found.",
        )

    audit_row = audit_res.data[0]
    if audit_row.get("status") != "Pending":
        raise HTTPException(
            status_code=409,
            detail=f"Audit log '{payload.audit_id}' is already {audit_row.get('status')}.",
        )

    if payload.decision == "Approved":
        raw_payload = audit_row.get("proposed_payload") or {}
        if isinstance(raw_payload, str):
            try:
                raw_payload = json.loads(raw_payload)
            except json.JSONDecodeError:
                raw_payload = {}

        if not isinstance(raw_payload, dict):
            raw_payload = {}

        target_task_id = raw_payload.get("target_task_id") or raw_payload.get(
            "blocked_task_id"
        )
        target_status = raw_payload.get("new_status") or "Blocked"
        if target_task_id:
            try:
                sb.table("tasks").update({"status": target_status}).eq(
                    "id", target_task_id
                ).execute()
            except Exception as exc:
                raise HTTPException(
                    status_code=500,
                    detail=f"Failed to update task status: {exc}",
                ) from exc

        default_health = "At Risk" if target_status == "Blocked" else "Healthy"
        project_updates: dict[str, Any] = {
            "health_status": raw_payload.get("new_health_status") or default_health
        }
        if raw_payload.get("new_health_score") is not None:
            project_updates["health_score"] = int(raw_payload["new_health_score"])
        if raw_payload.get("new_ai_brief"):
            project_updates["ai_brief"] = str(raw_payload["new_ai_brief"])

        project_id = audit_row.get("project_id")
        if project_id:
            try:
                sb.table("projects").update(project_updates).eq(
                    "id", project_id
                ).execute()
            except Exception as exc:
                raise HTTPException(
                    status_code=500,
                    detail=f"Failed to update project health: {exc}",
                ) from exc

    try:
        sb.table("audit_logs").update({"status": payload.decision}).eq(
            "id", payload.audit_id
        ).execute()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Failed to update audit log status: {exc}",
        ) from exc

    return ApproveActionResponse(
        status="ok",
        audit_id=payload.audit_id,
        decision=payload.decision,
    )


@app.post("/semantic-search", response_model=SemanticSearchResponse)
def semantic_search(payload: SemanticSearchRequest) -> SemanticSearchResponse:
    """Run RAG over workspace tasks and chats via match_workspace_items RPC and Gemini."""
    started_at = time.perf_counter()
    query = payload.query.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Search query must not be empty.")

    sb = get_supabase_client()
    ai = get_genai_client()

    # 1. Embed the user query into a 768-dim vector (with in-memory cache)
    cache_key = query.lower()
    query_vec = QUERY_EMBEDDING_CACHE.get(cache_key)
    if query_vec is None:
        try:
            query_vec = embed_texts(ai, [query])[0]
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Failed to embed search query: {exc}",
            ) from exc
        if len(QUERY_EMBEDDING_CACHE) >= MAX_QUERY_CACHE_SIZE:
            QUERY_EMBEDDING_CACHE.pop(next(iter(QUERY_EMBEDDING_CACHE)))
        QUERY_EMBEDDING_CACHE[cache_key] = query_vec

    # 2. Retrieve top semantic matches via Supabase RPC match_workspace_items
    try:
        rpc_res = sb.rpc(
            "match_workspace_items",
            {
                "query_embedding": format_pgvector(query_vec),
                "match_project_id": payload.project_id,
                "match_count": 5,
            },
        ).execute()
        matched_rows: list[dict[str, Any]] = rpc_res.data or []
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Supabase RPC match_workspace_items failed: {exc}",
        ) from exc

    sources: list[SemanticSearchSource] = []
    for row in matched_rows:
        item_type = str(
            row.get("item_type")
            or row.get("type")
            or row.get("source_type")
            or ("message" if row.get("sender") else "task")
        )
        raw_title = str(
            row.get("title")
            or row.get("name")
            or (f"Chat from {row['sender']}" if row.get("sender") else "Workspace item")
        )
        raw_content = str(
            row.get("content")
            or row.get("body")
            or row.get("description")
            or raw_title
        )
        team = row.get("team")
        status = row.get("status")
        if item_type.lower() == "task" and (team or status):
            meta = " · ".join(str(x) for x in (team, status) if x)
            display_title = f"{raw_title} ({meta})"
        else:
            display_title = raw_title

        similarity = round(float(row.get("similarity") or row.get("score") or 0.0), 4)
        sources.append(
            SemanticSearchSource(
                id=str(row["id"]) if row.get("id") is not None else None,
                type=item_type,
                title=display_title,
                content=raw_content,
                similarity=similarity,
            )
        )

    # 3. Synthesize a concise, grounded answer with citations using gemini-2.5-flash
    if not sources:
        latency_ms = max(1, int(round((time.perf_counter() - started_at) * 1000)))
        return SemanticSearchResponse(
            answer="No matching tasks or team chat messages were found for your query.",
            sources=[],
            latency_ms=latency_ms,
        )

    context_block = "\n".join(
        f"[{idx}] ({src.type.upper()}) {src.title}: {src.content}"
        for idx, src in enumerate(sources, start=1)
    )

    answer_prompt = (
        "You are an AI assistant for a product launch team.\n"
        "Answer the user's question concisely using ONLY the matched workspace items below.\n"
        "Cite your sources inline by referencing the item number and name (e.g., [1] Auth service, or [2] Chat from Maya).\n"
        "Do not invent facts outside the provided context.\n\n"
        f"Matched Context:\n{context_block}\n\n"
        f"Question: {query}"
    )

    try:
        answer_res = ai.models.generate_content(
            model=REASONING_MODEL,
            contents=answer_prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                thinking_config={"thinking_budget": 0},
            ),
        )
        answer_text = (answer_res.text or "").strip() or "No matching context found."
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini semantic search synthesis failed: {exc}",
        ) from exc

    latency_ms = max(1, int(round((time.perf_counter() - started_at) * 1000)))
    return SemanticSearchResponse(
        answer=answer_text,
        sources=sources,
        latency_ms=latency_ms,
    )
