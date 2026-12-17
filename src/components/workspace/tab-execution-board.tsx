'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Columns3,
  History,
  Link2,
  List,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  ShieldBan,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '@/components/providers/app-providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { getTaskDelayInfo } from '@/lib/rbac';
import { cn, formatDate } from '@/lib/utils';
import type { Project, Task, TaskPriority, TaskStatus } from '@/types/agency';

const COLUMNS: TaskStatus[] = [
  'Backlog',
  'To Do',
  'In Progress',
  'Internal Review',
  'Done',
];

const COLUMN_ACCENT: Record<TaskStatus, { dot: string; headerBg: string }> = {
  Backlog: { dot: 'bg-zinc-400', headerBg: 'bg-zinc-100/70' },
  'To Do': { dot: 'bg-blue-500', headerBg: 'bg-blue-50/70' },
  'In Progress': { dot: 'bg-amber-500', headerBg: 'bg-amber-50/70' },
  'Internal Review': { dot: 'bg-purple-500', headerBg: 'bg-purple-50/70' },
  Done: { dot: 'bg-emerald-500', headerBg: 'bg-emerald-50/70' },
};

const PRESET_CATEGORIES = [
  'Domain & Setup',
  'Database',
  'Frontend',
  'Backend',
  'QA & Launch',
  'Support & Bug Fixes',
] as const;

const CATEGORY_STYLES: Record<string, string> = {
  'Domain & Setup': 'bg-violet-100 text-violet-700 border-violet-200',
  Database: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Frontend: 'bg-blue-100 text-blue-700 border-blue-200',
  Backend: 'bg-amber-100 text-amber-800 border-amber-200',
  'QA & Launch': 'bg-cyan-100 text-cyan-800 border-cyan-200',
  'Support & Bug Fixes': 'bg-rose-100 text-rose-700 border-rose-200',
};

function getCategoryStyle(category: string): string {
  return CATEGORY_STYLES[category] ?? 'bg-indigo-50 text-indigo-700 border-indigo-200';
}

const PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High', 'Critical'];

const PRIORITY_BADGE: Record<
  TaskPriority,
  'secondary' | 'info' | 'warning' | 'danger'
> = {
  Low: 'secondary',
  Medium: 'info',
  High: 'warning',
  Critical: 'danger',
};

const newTaskSchema = z.object({
  title: z.string().min(3, 'Task title is required'),
  description: z.string().optional(),
  assignee_id: z.string().optional(),
  priority: z.enum(['Low', 'Medium', 'High', 'Critical']),
  status: z.enum(['Backlog', 'To Do', 'In Progress', 'Internal Review', 'Done']),
  due_date: z.string().min(1, 'Hard deadline is required'),
  blocked_by_task_id: z.string().optional(),
  linked_deliverable: z.string().optional(),
});

type NewTaskFormValues = z.infer<typeof newTaskSchema>;

export function TabExecutionBoard({ project }: { project: Project }) {
  const {
    currentUser,
    permissions,
    accessibleTasks,
    requirements,
    users,
    todayDate,
    createTask,
    updateTask,
    deleteTask,
    reorderTasks,
    updateTaskStatus,
    updateTaskDeliverable,
  } = useAuth();

  const [viewMode, setViewMode] = useState<'kanban' | 'list' | 'history'>('kanban');
  const [showNewTask, setShowNewTask] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deletingTask, setDeletingTask] = useState<Task | null>(null);
  const [menuOpenTaskId, setMenuOpenTaskId] = useState<string | null>(null);
  const [editingLinkTaskId, setEditingLinkTaskId] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState('');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  // Filters & Trello inline add
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllDone, setShowAllDone] = useState<boolean>(false);
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('');
  const [inlineAddCol, setInlineAddCol] = useState<TaskStatus | null>(null);
  const [inlineTitle, setInlineTitle] = useState<string>('');

  // Trello-style grab-to-pan horizontal scrolling on empty board space
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; scrollLeft: number } | null>(null);

  const handleBoardMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (
      target.closest(
        '[data-task-card="true"], button, input, textarea, select, a, label'
      )
    ) {
      return;
    }
    const el = boardScrollRef.current;
    if (!el) return;
    panStartRef.current = { x: e.clientX, scrollLeft: el.scrollLeft };
    setIsPanning(true);
  };

  const handleBoardMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current || !boardScrollRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    boardScrollRef.current.scrollLeft = panStartRef.current.scrollLeft - dx;
  };

  const stopPanning = () => {
    if (isPanning) setIsPanning(false);
    panStartRef.current = null;
  };

  // Close 3-dot menu when clicking anywhere outside
  useEffect(() => {
    if (!menuOpenTaskId) return;
    const handleClick = () => setMenuOpenTaskId(null);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [menuOpenTaskId]);

  const projectTasks = useMemo(
    () => accessibleTasks.filter((t) => t.project_id === project.id),
    [accessibleTasks, project.id]
  );

  const staffUsers = useMemo(
    () => users.filter((u) => u.role !== 'client'),
    [users]
  );

  // Combine preset categories + project deliverables + any existing task categories
  const availableCategories = useMemo(() => {
    const req = requirements.find((r) => r.project_id === project.id);
    const fromDeliverables = (req?.deliverables_json ?? []).map((d) => d.title).filter(Boolean);
    const fromTasks = projectTasks
      .map((t) => t.linked_deliverable?.trim() || '')
      .filter(Boolean);
    return Array.from(new Set([...PRESET_CATEGORIES, ...fromDeliverables, ...fromTasks]));
  }, [requirements, project.id, projectTasks]);

  // Category progress summary across all tasks in this project
  const categoryStats = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of projectTasks) {
      const cat = t.linked_deliverable?.trim() || 'Uncategorized';
      const entry = map.get(cat) ?? { total: 0, done: 0 };
      entry.total += 1;
      if (t.status === 'Done') entry.done += 1;
      map.set(cat, entry);
    }
    return Array.from(map.entries()).map(([name, counts]) => ({ name, ...counts }));
  }, [projectTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projectTasks.filter((t) => {
      if (categoryFilter !== 'ALL') {
        const cat = t.linked_deliverable?.trim() || 'Uncategorized';
        if (cat !== categoryFilter) return false;
      }
      if (assigneeFilter !== 'ALL') {
        if (assigneeFilter === 'UNASSIGNED' && t.assignee_id) return false;
        if (assigneeFilter !== 'UNASSIGNED' && t.assignee_id !== assigneeFilter) return false;
      }
      if (priorityFilter !== 'ALL' && t.priority !== priorityFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.description || '').toLowerCase().includes(q) &&
        !(t.linked_deliverable || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [projectTasks, categoryFilter, assigneeFilter, priorityFilter, searchQuery]);

  const completedTasks = useMemo(() => {
    return filteredTasks
      .filter((t) => t.status === 'Done')
      .sort((a, b) => {
        const ad = (a.completed_at || a.updated_at || a.created_at).slice(0, 10);
        const bd = (b.completed_at || b.updated_at || b.created_at).slice(0, 10);
        return bd.localeCompare(ad);
      });
  }, [filteredTasks]);

  const groupedHistory = useMemo(() => {
    const groups = new Map<string, Task[]>();
    for (const t of completedTasks) {
      const dateKey = (t.completed_at || t.updated_at || t.created_at).slice(0, 10);
      if (historyDateFilter && dateKey !== historyDateFilter) continue;
      const list = groups.get(dateKey) ?? [];
      list.push(t);
      groups.set(dateKey, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [completedTasks, historyDateFilter]);

  const getTodayFormatted = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NewTaskFormValues>({
    resolver: zodResolver(newTaskSchema),
    defaultValues: {
      priority: 'Medium',
      status: 'To Do',
      due_date: getTodayFormatted(),
      assignee_id: currentUser.role === 'admin' ? '' : currentUser.id,
    },
  });

  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    formState: { errors: errorsEdit },
  } = useForm<NewTaskFormValues>({
    resolver: zodResolver(newTaskSchema),
  });

  const canCreate = permissions.canManageTasks && !project.is_archived;
  const canUpdateStatus =
    permissions.canUpdateTaskStatus && !project.is_archived;

  const handleOpenNewTask = (initialStatus: TaskStatus = 'To Do') => {
    reset({
      priority: 'Medium',
      status: initialStatus,
      due_date: getTodayFormatted(),
      title: '',
      description: '',
      assignee_id: currentUser.role === 'admin' ? '' : currentUser.id,
      blocked_by_task_id: '',
      linked_deliverable:
        categoryFilter !== 'ALL' && categoryFilter !== 'Uncategorized'
          ? categoryFilter
          : '',
    });
    setShowNewTask(true);
  };

  const handleInlineCreate = (col: TaskStatus) => {
    const title = inlineTitle.trim();
    if (title.length < 2) return;
    createTask({
      project_id: project.id,
      title,
      description: '',
      assignee_id: currentUser.role === 'admin' ? null : currentUser.id,
      priority: 'Medium',
      status: col,
      due_date: getTodayFormatted(),
      blocked_by_task_id: null,
      linked_deliverable:
        categoryFilter !== 'ALL' && categoryFilter !== 'Uncategorized'
          ? categoryFilter
          : null,
    });
    setInlineTitle('');
    setInlineAddCol(null);
  };

  const onCreateSubmit = (values: NewTaskFormValues) => {
    createTask({
      project_id: project.id,
      title: values.title,
      description: values.description ?? '',
      assignee_id: values.assignee_id || null,
      priority: values.priority,
      status: values.status,
      due_date: values.due_date,
      blocked_by_task_id: values.blocked_by_task_id || null,
      linked_deliverable: values.linked_deliverable || null,
    });
    reset({
      priority: 'Medium',
      status: 'To Do',
      due_date: getTodayFormatted(),
      assignee_id: currentUser.role === 'admin' ? '' : currentUser.id,
    });
    setShowNewTask(false);
  };

  const openEditTaskModal = (task: Task) => {
    setEditingTask(task);
    setMenuOpenTaskId(null);
    resetEdit({
      title: task.title,
      description: task.description || '',
      assignee_id: task.assignee_id || '',
      priority: task.priority,
      status: task.status,
      due_date: task.due_date,
      blocked_by_task_id: task.blocked_by_task_id || '',
      linked_deliverable: task.linked_deliverable || '',
    });
  };

  const onEditSubmit = (values: NewTaskFormValues) => {
    if (!editingTask) return;
    updateTask(project.id, editingTask.id, {
      title: values.title,
      description: values.description ?? '',
      assignee_id: values.assignee_id || null,
      priority: values.priority,
      status: values.status || editingTask.status,
      due_date: values.due_date,
      blocked_by_task_id: values.blocked_by_task_id || null,
      linked_deliverable: values.linked_deliverable || null,
    });
    setEditingTask(null);
  };

  const handleDeleteTask = (task: Task) => {
    deleteTask(project.id, task.id);
    setDeletingTask(null);
    setEditingTask(null);
    setMenuOpenTaskId(null);
  };

  const visibleColumns: TaskStatus[] =
    currentUser.role === 'client' ? ['Done'] : COLUMNS;

  const isRecentDone = (task: Task) => {
    if (showAllDone) return true;
    const refDate = task.completed_at || task.updated_at || task.created_at;
    const ms = Date.now() - new Date(refDate).getTime();
    return ms <= 14 * 24 * 60 * 60 * 1000;
  };

  return (
    <div className="space-y-3.5">
      {/* Top Toolbar: View Switcher + Filters + New Task */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer',
                viewMode === 'kanban'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              )}
            >
              <Columns3 className="h-3.5 w-3.5" /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer',
                viewMode === 'list'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              )}
            >
              <List className="h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer',
                viewMode === 'history'
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-600 hover:text-zinc-900'
              )}
            >
              <History className="h-3.5 w-3.5" /> History ({completedTasks.length})
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="h-8 w-44 rounded-lg border border-zinc-200 bg-white pl-8 pr-2.5 text-xs text-zinc-800 placeholder:text-zinc-400 focus:border-[#4361ee] focus:outline-none"
            />
          </div>

          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-700 focus:border-[#4361ee] focus:outline-none"
            aria-label="Filter by assignee"
          >
            <option value="ALL">All Assignees</option>
            <option value="UNASSIGNED">Unassigned</option>
            {staffUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-700 focus:border-[#4361ee] focus:outline-none"
            aria-label="Filter by priority"
          >
            <option value="ALL">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        {canCreate && (
          <Button size="sm" onClick={() => handleOpenNewTask('To Do')} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" /> New Task
          </Button>
        )}
      </div>

      {/* Category / Module Progress Strip */}
      {projectTasks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 py-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 mr-1">
            <Tag className="h-3 w-3" /> Modules:
          </span>
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-colors cursor-pointer',
              categoryFilter === 'ALL'
                ? 'bg-zinc-900 text-white border-zinc-900'
                : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100'
            )}
          >
            All ({projectTasks.filter((t) => t.status === 'Done').length}/{projectTasks.length})
          </button>
          {categoryStats.map((cat) => {
            const isComplete = cat.total > 0 && cat.done === cat.total;
            const active = categoryFilter === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => setCategoryFilter(active ? 'ALL' : cat.name)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium border transition-all cursor-pointer',
                  active
                    ? 'ring-2 ring-[#4361ee]/40 border-[#4361ee] ' + getCategoryStyle(cat.name)
                    : getCategoryStyle(cat.name) + ' opacity-85 hover:opacity-100'
                )}
              >
                <span>{cat.name}</span>
                <span className="font-bold opacity-80">
                  {cat.done}/{cat.total}
                </span>
                {isComplete && <CheckCircle2 className="h-3 w-3 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      {/* New Task Modal */}
      <Modal
        isOpen={showNewTask}
        onClose={() => setShowNewTask(false)}
        title="Create Execution Task"
        maxWidth="max-w-[540px]"
      >
        <form onSubmit={handleSubmit(onCreateSubmit)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Task Title *
            </label>
            <Input
              placeholder="e.g. Configure Stripe Webhook Handler"
              {...register('title')}
            />
            {errors.title && (
              <p className="text-[11px] text-red-600 mt-0.5">
                {errors.title.message}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Category / Module
              </label>
              <select
                {...register('linked_deliverable')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="">General / Uncategorized</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Column / Stage
              </label>
              <select
                {...register('status')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {COLUMNS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Hard Deadline *
              </label>
              <Input type="date" {...register('due_date')} />
            </div>

            {currentUser.role === 'admin' && (
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Assignee
                </label>
                <select
                  {...register('assignee_id')}
                  className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Unassigned</option>
                  {staffUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Priority
              </label>
              <select
                {...register('priority')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Blocked By (Dependency)
              </label>
              <select
                {...register('blocked_by_task_id')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="">None</option>
                {projectTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} ({t.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              placeholder="Acceptance criteria & notes..."
              className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs"
              {...register('description')}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowNewTask(false)}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Add Task
            </Button>
          </div>
        </form>
      </Modal>

      {/* Main Content Area: Kanban | List | History */}
      {viewMode === 'kanban' ? (
        <div
          ref={boardScrollRef}
          onMouseDown={handleBoardMouseDown}
          onMouseMove={handleBoardMouseMove}
          onMouseUp={stopPanning}
          onMouseLeave={stopPanning}
          className={cn(
            'flex gap-3.5 overflow-x-auto pb-4 items-start select-none',
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          )}
        >
          {visibleColumns.map((col) => {
            const allColTasks = filteredTasks.filter((t) => t.status === col);
            const colTasks =
              col === 'Done' ? allColTasks.filter(isRecentDone) : allColTasks;
            const hiddenDoneCount =
              col === 'Done' ? allColTasks.length - colTasks.length : 0;
            const isTargetCol = dragOverCol === col;
            const accent = COLUMN_ACCENT[col];

            return (
              <div
                key={col}
                onDragOver={(e) => {
                  if (!canUpdateStatus) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverCol !== col) {
                    setDragOverCol(col);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    if (dragOverCol === col) setDragOverCol(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceId =
                    e.dataTransfer.getData('text/plain') || draggedTaskId;
                  if (sourceId && canUpdateStatus) {
                    reorderTasks(project.id, sourceId, null, col);
                  }
                  setDraggedTaskId(null);
                  setDragOverTaskId(null);
                  setDragOverCol(null);
                }}
                className={cn(
                  'w-[292px] shrink-0 flex flex-col rounded-[12px] border p-2.5 transition-all',
                  isTargetCol
                    ? 'border-2 border-dashed border-[#4361ee] bg-[rgba(67,97,238,0.06)]'
                    : 'border-[#e5e7eb] bg-[#f4f5f7]'
                )}
              >
                {/* Trello Column Header */}
                <div
                  className={cn(
                    'flex items-center justify-between rounded-[8px] px-2 py-1.5 mb-2.5',
                    accent.headerBg
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn('h-2 w-2 rounded-full', accent.dot)} />
                    <span className="text-[12.5px] font-semibold text-[#111827]">
                      {col}
                    </span>
                    <span className="bg-white/80 text-zinc-600 text-[10.5px] font-bold px-1.5 py-0.5 rounded-full border border-zinc-200/70">
                      {allColTasks.length}
                    </span>
                  </div>

                  {col === 'Done' && allColTasks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllDone((v) => !v)}
                      className="text-[10.5px] font-medium text-emerald-700 hover:underline cursor-pointer"
                      title="Toggle between recent 14 days and all completed tasks"
                    >
                      {showAllDone ? 'Recent 14d' : `All (${allColTasks.length})`}
                    </button>
                  )}
                </div>

                {/* Column Cards (independent scroll) */}
                <div className="space-y-2.5 max-h-[calc(100vh-370px)] min-h-[120px] overflow-y-auto pr-0.5">
                  {colTasks.map((task) => {
                    const delay = permissions.canViewInternalDelays
                      ? getTaskDelayInfo(task, todayDate)
                      : { isDelayed: false, daysOverdue: 0, isDueToday: false };
                    const assignee = users.find((u) => u.id === task.assignee_id);
                    const assigneeInitials = assignee
                      ? assignee.name
                          .split(' ')
                          .map((p) => p[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()
                      : '?';
                    const blocker = task.blocked_by_task_id
                      ? projectTasks.find((b) => b.id === task.blocked_by_task_id)
                      : null;
                    const isBeingDragged = draggedTaskId === task.id;
                    const isDropTarget = dragOverTaskId === task.id;
                    const isTaskOwner =
                      currentUser.role === 'admin' ||
                      task.assignee_id === currentUser.id;
                    const canDragAndMove = canUpdateStatus && isTaskOwner;

                    return (
                      <div
                        key={task.id}
                        data-task-card="true"
                        draggable={canDragAndMove}
                        onClick={() => {
                          if (isTaskOwner) openEditTaskModal(task);
                        }}
                        onDragStart={(e) => {
                          if (!canDragAndMove) return;
                          e.dataTransfer.setData('text/plain', task.id);
                          e.dataTransfer.effectAllowed = 'move';
                          setDraggedTaskId(task.id);
                        }}
                        onDragEnd={() => {
                          setDraggedTaskId(null);
                          setDragOverTaskId(null);
                          setDragOverCol(null);
                        }}
                        onDragOver={(e) => {
                          if (!canDragAndMove) return;
                          if (!draggedTaskId || draggedTaskId === task.id) return;
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverTaskId !== task.id) {
                            setDragOverTaskId(task.id);
                          }
                          if (dragOverCol !== col) {
                            setDragOverCol(col);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverTaskId === task.id) {
                            setDragOverTaskId(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const sourceId =
                            e.dataTransfer.getData('text/plain') || draggedTaskId;
                          if (sourceId && sourceId !== task.id && canUpdateStatus) {
                            reorderTasks(project.id, sourceId, task.id, col);
                          }
                          setDraggedTaskId(null);
                          setDragOverTaskId(null);
                          setDragOverCol(null);
                        }}
                        className={cn(
                          'group rounded-[10px] border bg-white p-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] space-y-2 transition-all relative',
                          isTaskOwner && 'cursor-pointer',
                          canDragAndMove &&
                            'hover:border-[#4361ee] hover:shadow-[0_4px_14px_rgba(0,0,0,0.08)] hover:-translate-y-0.5',
                          isBeingDragged &&
                            'opacity-40 scale-95 border-dashed border-[#4361ee]',
                          isDropTarget &&
                            'border-t-4 border-t-[#4361ee] bg-[#eff3ff] shadow-[0_4px_16px_rgba(67,97,238,0.15)]',
                          delay.isDelayed
                            ? 'border-[#fca5a5] bg-[#fef2f2]'
                            : 'border-[#e5e7eb]'
                        )}
                      >
                        {/* Top Label Row: Category + Priority + Actions */}
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1 min-w-0">
                            {task.linked_deliverable && (
                              <span
                                className={cn(
                                  'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold border truncate max-w-[140px]',
                                  getCategoryStyle(task.linked_deliverable)
                                )}
                              >
                                {task.linked_deliverable}
                              </span>
                            )}
                            <Badge variant={PRIORITY_BADGE[task.priority]}>
                              {task.priority}
                            </Badge>
                          </div>

                          {isTaskOwner && (
                            <div
                              className="relative shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMenuOpenTaskId(
                                    menuOpenTaskId === task.id ? null : task.id
                                  );
                                }}
                                className="h-6 w-6 rounded-md flex items-center justify-center text-zinc-400 opacity-75 group-hover:opacity-100 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
                                title="Task actions"
                              >
                                <MoreVertical className="h-3.5 w-3.5" />
                              </button>

                              {menuOpenTaskId === task.id && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 top-7 z-30 w-36 rounded-[10px] border border-[#e5e7eb] bg-white py-1 shadow-[0_4px_16px_rgba(0,0,0,0.12)] animate-drop-in text-left"
                                >
                                  <button
                                    type="button"
                                    onClick={() => openEditTaskModal(task)}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5 text-zinc-500" />
                                    <span>Edit Task</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingLinkTaskId(
                                        editingLinkTaskId === task.id ? null : task.id
                                      );
                                      setLinkDraft(task.deliverable_url ?? '');
                                      setMenuOpenTaskId(null);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                                  >
                                    <Link2 className="h-3.5 w-3.5 text-zinc-500" />
                                    <span>Attach Link</span>
                                  </button>

                                  <div className="my-1 border-t border-zinc-100" />

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingTask(task);
                                      setMenuOpenTaskId(null);
                                    }}
                                    className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                    <span>Delete Task</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Card Title & Description */}
                        <div className="text-[13.5px] font-medium text-[#111827] leading-snug break-words">
                          {task.title}
                        </div>

                        {task.description && (
                          <p className="text-[11.5px] text-zinc-500 line-clamp-2 leading-relaxed">
                            {task.description}
                          </p>
                        )}

                        {delay.isDelayed && (
                          <div className="flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            DELAYED · {delay.daysOverdue}d overdue
                          </div>
                        )}

                        {blocker && blocker.status !== 'Done' && (
                          <div className="flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 rounded px-1.5 py-0.5">
                            <ShieldBan className="h-3 w-3 shrink-0" />
                            Blocked by: {blocker.title}
                          </div>
                        )}

                        {task.deliverable_url && (
                          <a
                            href={task.deliverable_url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-1 text-[11px] text-blue-600 hover:underline truncate"
                          >
                            <Link2 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{task.deliverable_url}</span>
                          </a>
                        )}

                        {editingLinkTaskId === task.id && (
                          <div
                            className="flex gap-1 pt-1.5 border-t border-zinc-100"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Input
                              value={linkDraft}
                              onChange={(e) => setLinkDraft(e.target.value)}
                              placeholder="https://github.com/..."
                              className="h-7 text-[11px]"
                            />
                            <Button
                              size="sm"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => {
                                updateTaskDeliverable(
                                  project.id,
                                  task.id,
                                  linkDraft
                                );
                                setEditingLinkTaskId(null);
                              }}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-1.5 text-[11px]"
                              onClick={() => setEditingLinkTaskId(null)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}

                        {/* Card Footer: Due Date + Assignee Avatar */}
                        <div className="flex items-center justify-between pt-1 border-t border-zinc-100/80 text-[11px] text-zinc-500">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium',
                                delay.isDelayed
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-zinc-100 text-zinc-600'
                              )}
                            >
                              <Calendar className="h-3 w-3" />
                              {formatDate(task.due_date)}
                            </span>
                            {Boolean(task.is_edited) && (
                              <span
                                className="text-[10px] text-zinc-400 italic"
                                title={`Last edited: ${formatDate(task.updated_at)}`}
                              >
                                (edited)
                              </span>
                            )}
                          </div>

                          <div
                            className="flex items-center gap-1.5 min-w-0"
                            title={assignee?.name ?? 'Unassigned'}
                          >
                            <span className="truncate max-w-[90px] text-[11px] text-zinc-500">
                              {assignee?.name ?? 'Unassigned'}
                            </span>
                            <span
                              className={cn(
                                'h-6 w-6 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0',
                                assignee
                                  ? 'bg-[#4361ee]/10 text-[#4361ee]'
                                  : 'bg-zinc-200 text-zinc-500'
                              )}
                            >
                              {assigneeInitials}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {hiddenDoneCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setViewMode('history')}
                      className="w-full rounded-lg border border-dashed border-emerald-300 bg-emerald-50/60 py-2 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100/60 cursor-pointer"
                    >
                      +{hiddenDoneCount} older completed tasks in History →
                    </button>
                  )}
                </div>

                {/* Trello Inline "+ Add a card" Footer */}
                {canCreate && col !== 'Done' && (
                  <div className="mt-2 pt-1">
                    {inlineAddCol === col ? (
                      <div className="rounded-[10px] border border-[#4361ee] bg-white p-2 space-y-2 shadow-sm">
                        <textarea
                          rows={2}
                          autoFocus
                          value={inlineTitle}
                          onChange={(e) => setInlineTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              handleInlineCreate(col);
                            } else if (e.key === 'Escape') {
                              setInlineAddCol(null);
                              setInlineTitle('');
                            }
                          }}
                          placeholder="Enter a title for this card..."
                          className="w-full resize-none text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => handleInlineCreate(col)}
                          >
                            Add Card
                          </Button>
                          <button
                            type="button"
                            onClick={() => {
                              setInlineAddCol(null);
                              setInlineTitle('');
                            }}
                            className="p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                            aria-label="Cancel"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setInlineAddCol(col);
                          setInlineTitle('');
                        }}
                        className="flex w-full items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-[12px] font-medium text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add a card
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        /* List View */
        <Card>
          <CardContent className="pt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 text-[11px] uppercase text-zinc-500">
                <tr>
                  <th className="py-2 pr-4">Task</th>
                  <th className="py-2 pr-4">Module</th>
                  <th className="py-2 pr-4">Assignee</th>
                  <th className="py-2 pr-4">Priority</th>
                  <th className="py-2 pr-4">Deadline</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredTasks.map((task) => {
                  const delay = permissions.canViewInternalDelays
                    ? getTaskDelayInfo(task, todayDate)
                    : { isDelayed: false, daysOverdue: 0, isDueToday: false };
                  const assignee = users.find((u) => u.id === task.assignee_id);
                  const isTaskOwner =
                    currentUser.role === 'admin' ||
                    task.assignee_id === currentUser.id;

                  return (
                    <tr
                      key={task.id}
                      className={cn(delay.isDelayed && 'bg-red-50/40')}
                    >
                      <td className="py-2.5 pr-4 font-medium text-zinc-900">
                        <div className="flex items-center gap-1.5">
                          <span>{task.title}</span>
                          {Boolean(task.is_edited) && (
                            <span
                              className="text-[10px] text-zinc-400 font-normal italic"
                              title={`Last edited: ${formatDate(task.updated_at)}`}
                            >
                              (edited)
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <div className="text-[11px] text-zinc-400 font-normal truncate max-w-xs">
                            {task.description}
                          </div>
                        )}
                        {delay.isDelayed && (
                          <span className="text-[10px] font-semibold text-red-600">
                            DELAYED ({delay.daysOverdue}d overdue)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4">
                        {task.linked_deliverable ? (
                          <span
                            className={cn(
                              'inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold border',
                              getCategoryStyle(task.linked_deliverable)
                            )}
                          >
                            {task.linked_deliverable}
                          </span>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-600">
                        {assignee?.name ?? 'Unassigned'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={PRIORITY_BADGE[task.priority]}>
                          {task.priority}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4 text-zinc-600">
                        {formatDate(task.due_date)}
                      </td>
                      <td className="py-2.5 pr-4">
                        {canUpdateStatus && isTaskOwner ? (
                          <select
                            value={task.status}
                            onChange={(e) =>
                              updateTaskStatus(
                                project.id,
                                task.id,
                                e.target.value as TaskStatus
                              )
                            }
                            className="rounded border border-zinc-200 bg-white px-2 py-1 text-xs"
                          >
                            {COLUMNS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge variant="secondary">{task.status}</Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-right">
                        {isTaskOwner && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditTaskModal(task)}
                              className="p-1 text-zinc-400 hover:text-blue-600 transition-colors cursor-pointer"
                              title="Edit Task"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTask(task)}
                              className="p-1 text-zinc-400 hover:text-red-600 transition-colors cursor-pointer"
                              title="Delete Task"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      ) : (
        /* Completed History View — Grouped by Completion Date & Category */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
            <div>
              <h3 className="text-[13.5px] font-semibold text-emerald-950">
                Completed Work Archive ({completedTasks.length} finished micro-tasks)
              </h3>
              <p className="text-[11.5px] text-emerald-800">
                Organized by completion date and module so you can trace any shipped feature or bug fix years later.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-medium text-emerald-900">
                Jump to Date:
              </label>
              <Input
                type="date"
                value={historyDateFilter}
                onChange={(e) => setHistoryDateFilter(e.target.value)}
                className="h-8 w-36 bg-white text-xs"
              />
              {historyDateFilter && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setHistoryDateFilter('')}
                  className="h-8 text-xs"
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {groupedHistory.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-zinc-500">
                No completed tasks match the selected filters.
              </CardContent>
            </Card>
          ) : (
            groupedHistory.map(([dateKey, dayTasks]) => (
              <Card key={dateKey} className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50/80 px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-xs font-bold text-zinc-900">
                      {formatDate(dateKey)}
                    </span>
                    <span className="text-[11px] text-zinc-500">({dateKey})</span>
                  </div>
                  <Badge variant="secondary">{dayTasks.length} completed</Badge>
                </div>
                <CardContent className="divide-y divide-zinc-100 p-0">
                  {dayTasks.map((t) => {
                    const assignee = users.find((u) => u.id === t.assignee_id);
                    const isOwner =
                      currentUser.role === 'admin' || t.assignee_id === currentUser.id;
                    return (
                      <div
                        key={t.id}
                        onClick={() => {
                          if (isOwner) openEditTaskModal(t);
                        }}
                        className={cn(
                          'flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-zinc-50 transition-colors',
                          isOwner && 'cursor-pointer'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          {t.linked_deliverable && (
                            <span
                              className={cn(
                                'rounded px-1.5 py-0.5 text-[10px] font-semibold border shrink-0',
                                getCategoryStyle(t.linked_deliverable)
                              )}
                            >
                              {t.linked_deliverable}
                            </span>
                          )}
                          <span className="font-medium text-zinc-900 truncate">
                            {t.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-500">
                          <Badge variant={PRIORITY_BADGE[t.priority]}>
                            {t.priority}
                          </Badge>
                          <span>{assignee?.name ?? 'Unassigned'}</span>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Card Detail / Edit Modal */}
      <Modal
        isOpen={Boolean(editingTask)}
        onClose={() => setEditingTask(null)}
        title="Card Details"
        maxWidth="max-w-[560px]"
      >
        <form onSubmit={handleSubmitEdit(onEditSubmit)} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Task Title *
            </label>
            <Input
              placeholder="e.g. Configure Stripe Webhook Handler"
              {...registerEdit('title')}
            />
            {errorsEdit.title && (
              <p className="text-[11px] text-red-600 mt-0.5">
                {errorsEdit.title.message}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Category / Module
              </label>
              <select
                {...registerEdit('linked_deliverable')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="">General / Uncategorized</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Column / Status
              </label>
              <select
                {...registerEdit('status')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {COLUMNS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Hard Deadline *
              </label>
              <Input type="date" {...registerEdit('due_date')} />
            </div>

            {currentUser.role === 'admin' && (
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Assignee
                </label>
                <select
                  {...registerEdit('assignee_id')}
                  className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
                >
                  <option value="">Unassigned</option>
                  {staffUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Priority
              </label>
              <select
                {...registerEdit('priority')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Blocked By (Dependency)
              </label>
              <select
                {...registerEdit('blocked_by_task_id')}
                className="flex h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs"
              >
                <option value="">None</option>
                {projectTasks
                  .filter((t) => t.id !== editingTask?.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.status})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              placeholder="Acceptance criteria & notes..."
              className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs"
              {...registerEdit('description')}
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {editingTask ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const target = editingTask;
                  setEditingTask(null);
                  setDeletingTask(target);
                }}
                className="text-red-600 border-red-200 hover:bg-red-50 gap-1"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            ) : (
              <div />
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingTask(null)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm">
                Save Changes
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Task Confirmation Modal */}
      <Modal
        isOpen={Boolean(deletingTask)}
        onClose={() => setDeletingTask(null)}
        title="Delete Task"
        maxWidth="max-w-[400px]"
      >
        <div className="space-y-4">
          <p className="text-xs text-zinc-600 leading-relaxed">
            Are you sure you want to delete{' '}
            <span className="font-semibold text-zinc-900">
              &quot;{deletingTask?.title}&quot;
            </span>
            ? This will permanently remove the task and clear any blockers depending on it.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDeletingTask(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={() => deletingTask && handleDeleteTask(deletingTask)}
            >
              Delete Task
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
