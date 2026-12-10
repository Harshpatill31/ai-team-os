import type { SupabaseClient } from '@supabase/supabase-js';

let seedPromise: Promise<void> | null = null;

/**
 * Ensures the workspace starts with a default workspace, project, and 4 sample tasks
 * if the `projects` table is empty. Guarded by a singleton promise to prevent duplicate
 * inserts under React StrictMode double-effects.
 */
export function ensureDefaultProjectSeeded(supabase: SupabaseClient): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    const { data: existingProjects, error: checkError } = await supabase
      .from('projects')
      .select('id')
      .limit(1);

    if (checkError) {
      throw checkError;
    }

    if (existingProjects && existingProjects.length > 0) {
      return;
    }

    const { data: workspace, error: wsError } = await supabase
      .from('workspaces')
      .insert({ name: 'Acme Launch' })
      .select('id')
      .single();

    if (wsError || !workspace) {
      throw wsError ?? new Error('Failed to create default workspace');
    }

    const { data: project, error: projectError } = await supabase
      .from('projects')
      .insert({
        workspace_id: workspace.id,
        title: 'Mobile App Launch v2',
        brief:
          'Deliver Mobile App Launch v2 with finalized product acceptance criteria, Auth service, Payments API integration, and a public marketing landing page.',
        health_status: 'Healthy',
        health_score: 92,
        ai_brief:
          'All launch tracks are initialized and healthy. Monitor Engineering Auth service and Payments API dependencies as Product finalizes acceptance criteria.',
      })
      .select('id')
      .single();

    if (projectError || !project) {
      throw projectError ?? new Error('Failed to create default project');
    }

    const sampleTasks = [
      {
        project_id: project.id,
        title: 'Acceptance criteria',
        team: 'Product',
        status: 'In-Progress',
      },
      {
        project_id: project.id,
        title: 'Auth service',
        team: 'Engineering',
        status: 'Todo',
      },
      {
        project_id: project.id,
        title: 'Payments API',
        team: 'Engineering',
        status: 'Todo',
      },
      {
        project_id: project.id,
        title: 'Landing page',
        team: 'Marketing',
        status: 'Todo',
      },
    ];

    const { error: tasksError } = await supabase.from('tasks').insert(sampleTasks);
    if (tasksError) {
      throw tasksError;
    }
  })().catch((err) => {
    seedPromise = null;
    throw err;
  });

  return seedPromise;
}
