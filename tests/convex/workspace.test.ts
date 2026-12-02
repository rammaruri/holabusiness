import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api } from '../../convex/_generated/api';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.ts');

function makeBaseSeed() {
  return {
    users: [
      {
        id: 'usr-admin-1',
        name: 'Ram Maruri',
        email: 'ram@holabusiness.in',
        role: 'admin',
        is_main_admin: true,
        password: 'admin123',
        created_at: '2025-01-10T09:00:00Z',
      },
      {
        id: 'usr-pm-1',
        name: 'PM User',
        email: 'pm@holabusiness.in',
        role: 'pm',
        is_main_admin: false,
        password: 'admin123',
        created_at: '2025-01-11T09:00:00Z',
      },
      {
        id: 'usr-emp-1',
        name: 'Praveen',
        email: 'praveen@holabusiness.in',
        role: 'member',
        is_main_admin: false,
        password: 'employee123',
        created_at: '2025-01-12T09:00:00Z',
      },
      {
        id: 'usr-client-1',
        name: 'Client Portal',
        email: 'client@example.com',
        role: 'client',
        is_main_admin: false,
        password: 'client123',
        created_at: '2025-01-13T09:00:00Z',
      },
    ],
    projects: [],
    memberships: {},
    contacts: [],
    meetings: [],
    clientTalks: [],
    proposals: [],
    documents: [],
    requirements: [],
    assets: [],
    credentials: [],
    tasks: [],
    renewals: [],
    activityLogs: [],
  };
}

describe('Convex Workspace RBAC & Data Integrity', () => {
  it('seedOrMigrate is idempotent and does not duplicate records on second call', async () => {
    const t = convexTest(schema, modules);
    const seed = makeBaseSeed();

    const first = await t.mutation(api.workspace.seedOrMigrate, seed);
    expect(first).toEqual({ alreadySeeded: false });

    const second = await t.mutation(api.workspace.seedOrMigrate, seed);
    expect(second).toEqual({ alreadySeeded: true });

    const ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.seeded).toBe(true);
    expect(ws.users).toHaveLength(4);
  });

  it('createProjectWithDetails grants access to Admins/PMs/creator only — NEVER auto-assigns Employees', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.workspace.seedOrMigrate, makeBaseSeed());

    const now = new Date().toISOString();
    await t.mutation(api.workspace.createProjectWithDetails, {
      project: {
        id: 'proj-secret-alpha',
        title: 'Secret Alpha',
        client_name: 'Alpha Corp',
        project_type: 'Web App',
        status: 'In Execution',
        is_archived: false,
        created_by: 'usr-admin-1',
        created_at: now,
        updated_at: now,
      },
      requirement: {
        id: 'req-1',
        project_id: 'proj-secret-alpha',
        scope_summary: 'Build portal',
        deliverables_json: [],
        out_of_scope_notes: '',
        updated_by: 'usr-admin-1',
        updated_at: now,
      },
    });

    const ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.memberships['usr-admin-1']).toContain('proj-secret-alpha');
    expect(ws.memberships['usr-pm-1']).toContain('proj-secret-alpha');
    expect(ws.memberships['usr-emp-1']).toBeUndefined();
    expect(ws.memberships['usr-client-1']).toBeUndefined();
  });

  it('setUserMemberships updates employee access and deleteUser removes membership', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.workspace.seedOrMigrate, makeBaseSeed());

    await t.mutation(api.workspace.setUserMemberships, {
      userId: 'usr-emp-1',
      projectIds: ['proj-1', 'proj-2'],
    });

    let ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.memberships['usr-emp-1']).toEqual(['proj-1', 'proj-2']);

    await t.mutation(api.workspace.setUserMemberships, {
      userId: 'usr-emp-1',
      projectIds: ['proj-2'],
    });
    ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.memberships['usr-emp-1']).toEqual(['proj-2']);

    await t.mutation(api.workspace.deleteUser, { userId: 'usr-emp-1' });
    ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.users.find((u) => u.id === 'usr-emp-1')).toBeUndefined();
    expect(ws.memberships['usr-emp-1']).toBeUndefined();
  });

  it('reorderTasks updates sort_order and status, and deleteTask clears blocked_by_task_id', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.workspace.seedOrMigrate, makeBaseSeed());

    const now = new Date().toISOString();
    await t.mutation(api.workspace.createTask, {
      task: {
        id: 'task-1',
        project_id: 'proj-1',
        title: 'Task 1',
        description: 'First',
        assignee_id: 'usr-emp-1',
        status: 'To Do',
        priority: 'High',
        due_date: '2026-12-10',
        is_delayed: false,
        created_at: now,
        updated_at: now,
      },
    });
    await t.mutation(api.workspace.createTask, {
      task: {
        id: 'task-2',
        project_id: 'proj-1',
        title: 'Task 2',
        description: 'Blocked by Task 1',
        assignee_id: 'usr-emp-1',
        status: 'Backlog',
        priority: 'Medium',
        due_date: '2026-12-12',
        is_delayed: false,
        blocked_by_task_id: 'task-1',
        created_at: now,
        updated_at: now,
      },
    });

    await t.mutation(api.workspace.reorderTasks, {
      orderedTaskIds: ['task-1', 'task-2'],
      movedTaskId: 'task-1',
      movedTaskPatch: { status: 'In Progress', updated_at: now },
    });

    let ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.tasks.map((t) => t.id)).toEqual(['task-1', 'task-2']);
    expect(ws.tasks[0].status).toBe('In Progress');

    await t.mutation(api.workspace.deleteTask, { taskId: 'task-1' });
    ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.tasks).toHaveLength(1);
    expect(ws.tasks[0].id).toBe('task-2');
    expect(ws.tasks[0].blocked_by_task_id).toBeNull();
  });

  it('deleteProjectCascade leaves zero orphan rows across all child tables', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.workspace.seedOrMigrate, makeBaseSeed());
    const now = new Date().toISOString();

    await t.mutation(api.workspace.createProjectWithDetails, {
      project: {
        id: 'proj-doomed',
        title: 'Doomed Project',
        client_name: 'Doomed Inc',
        project_type: 'Website',
        status: 'In Execution',
        is_archived: false,
        created_by: 'usr-admin-1',
        created_at: now,
        updated_at: now,
      },
      requirement: {
        id: 'req-doomed',
        project_id: 'proj-doomed',
        scope_summary: 'Scope',
        deliverables_json: [],
        out_of_scope_notes: '',
        updated_at: now,
      },
    });
    await t.mutation(api.workspace.createContact, {
      contact: { id: 'cnt-1', project_id: 'proj-doomed', name: 'C', role: 'CEO', created_at: now },
    });
    await t.mutation(api.workspace.createMeeting, {
      meeting: {
        id: 'meet-1',
        project_id: 'proj-doomed',
        title: 'Kickoff',
        scheduled_at: now,
        outcome: 'scheduled',
        created_by: 'usr-admin-1',
        created_at: now,
      },
    });
    await t.mutation(api.workspace.createClientTalk, {
      talk: { id: 'talk-1', project_id: 'proj-doomed', type: 'Call', date: now, notes: 'hi', created_at: now },
    });
    await t.mutation(api.workspace.createProposalWithDoc, {
      proposal: {
        id: 'prop-1',
        project_id: 'proj-doomed',
        title: 'Prop',
        solution_overview: 'S',
        workflow_team_schedule: 'W',
        expected_deliverables_results: 'E',
        long_term_support_services: 'L',
        pricing_items: [],
        currency: 'USD',
        total_one_time_cost: 100,
        total_recurring_cost: 0,
        status: 'draft',
        created_by: 'usr-admin-1',
        created_at: now,
        updated_at: now,
      },
      autoDoc: {
        id: 'doc-1',
        project_id: 'proj-doomed',
        title: 'Prop',
        doc_type: 'Proposal',
        file_name: 'prop.pdf',
        file_url: '#prop',
        is_mandatory: true,
        uploaded_by: 'usr-admin-1',
        created_at: now,
      },
    });
    await t.mutation(api.workspace.createAsset, {
      asset: {
        id: 'ast-1',
        project_id: 'proj-doomed',
        name: 'Logo',
        doc_type: 'Image',
        drive_link: 'https://example.com',
        uploaded_by: 'usr-admin-1',
        created_at: now,
      },
    });
    await t.mutation(api.workspace.createCredential, {
      credential: {
        id: 'cred-1',
        project_id: 'proj-doomed',
        service_name: 'AWS',
        username: 'root',
        encrypted_secret: 'enc',
        iv: 'iv',
        auth_tag: 'tag',
        updated_by: 'usr-admin-1',
        updated_at: now,
      },
    });
    await t.mutation(api.workspace.createTask, {
      task: {
        id: 'task-doomed',
        project_id: 'proj-doomed',
        title: 'T',
        description: 'D',
        status: 'To Do',
        priority: 'Low',
        due_date: '2026-12-20',
        is_delayed: false,
        created_at: now,
        updated_at: now,
      },
    });
    await t.mutation(api.workspace.createRenewal, {
      renewal: {
        id: 'ren-1',
        project_id: 'proj-doomed',
        title: 'Domain',
        amount: 15,
        renewal_date: '2027-01-01',
        remind_days: 7,
        renewed: false,
        created_at: now,
      },
    });
    await t.mutation(api.workspace.appendLog, {
      log: {
        id: 'log-1',
        project_id: 'proj-doomed',
        user_id: 'usr-admin-1',
        action_type: 'PROJECT_CREATED',
        entity_type: 'project',
        change_summary: 'Created',
        metadata_json: {},
        created_at: now,
      },
    });

    await t.mutation(api.workspace.deleteProjectCascade, { projectId: 'proj-doomed' });

    const ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.projects).toHaveLength(0);
    expect(ws.requirements).toHaveLength(0);
    expect(ws.contacts).toHaveLength(0);
    expect(ws.meetings).toHaveLength(0);
    expect(ws.clientTalks).toHaveLength(0);
    expect(ws.proposals).toHaveLength(0);
    expect(ws.documents).toHaveLength(0);
    expect(ws.assets).toHaveLength(0);
    expect(ws.credentials).toHaveLength(0);
    expect(ws.tasks).toHaveLength(0);
    expect(ws.renewals).toHaveLength(0);
    expect(ws.activityLogs).toHaveLength(0);
  });

  it('markRenewalRenewed marks old renewal renewed and creates next cycle item', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(api.workspace.seedOrMigrate, makeBaseSeed());
    const now = new Date().toISOString();

    await t.mutation(api.workspace.createRenewal, {
      renewal: {
        id: 'ren-old',
        project_id: 'proj-1',
        title: 'SSL Cert',
        amount: 50,
        renewal_date: '2026-12-01',
        remind_days: 7,
        renewed: false,
        created_at: now,
      },
    });

    await t.mutation(api.workspace.markRenewalRenewed, {
      renewalId: 'ren-old',
      patch: { renewed: true, renewed_on: '2026-12-02', renewed_amount_paid: 50, updated_at: now },
      nextRenewal: {
        id: 'ren-next',
        project_id: 'proj-1',
        title: 'SSL Cert',
        amount: 50,
        renewal_date: '2027-12-01',
        remind_days: 7,
        renewed: false,
        created_at: now,
      },
    });

    const ws = await t.query(api.workspace.getWorkspace, {});
    expect(ws.renewals).toHaveLength(2);
    expect(ws.renewals.find((r) => r.id === 'ren-old')?.renewed).toBe(true);
    expect(ws.renewals.find((r) => r.id === 'ren-next')?.renewed).toBe(false);
  });
});
