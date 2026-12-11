import React, { useEffect, useMemo, useState } from 'react';
import { Briefcase, CheckSquare, Pencil, Plus, Square, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '../../lib/firebase.ts';
import { formatCurrency, formatDate } from '../../lib/utils.ts';
import type { Client, Project, SessionPayload, Task } from '../../types.ts';
import { Button } from '../ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import { Input, Label, Textarea } from '../ui/input.tsx';
import { NativeSelect } from '../ui/select.tsx';

interface ProjectsModuleProps {
  session: SessionPayload;
  autoOpenCreate?: boolean;
  onConsumeAutoCreate?: () => void;
  onUpgradeRequested: () => void;
}

export function ProjectsModule({
  session,
  autoOpenCreate,
  onConsumeAutoCreate,
  onUpgradeRequested,
}: ProjectsModuleProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [saving, setSaving] = useState(false);

  // Project form
  const [clientId, setClientId] = useState<number>(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Project['status']>('active');
  const [deadline, setDeadline] = useState('');
  const [budgetDollars, setBudgetDollars] = useState('0');
  const [completionPct, setCompletionPct] = useState('0');
  const [notes, setNotes] = useState('');

  // Task form
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [newTaskDue, setNewTaskDue] = useState('');

  const currency = session.workspace.currency || 'USD';

  const loadData = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        authFetch('/api/projects', {}, session.workspace.id),
        authFetch('/api/clients', {}, session.workspace.id),
      ]);
      const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
      if (!pRes.ok) throw new Error(pJson.error || 'Failed to load projects.');
      setProjects(pJson.projects || []);
      setClients(cJson.clients || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [session.workspace.id]);

  useEffect(() => {
    if (autoOpenCreate) {
      openCreateModal();
      onConsumeAutoCreate?.();
    }
  }, [autoOpenCreate, clients.length]);

  const openCreateModal = () => {
    setEditing(null);
    setClientId(clients[0]?.id ?? 0);
    setName('');
    setDescription('');
    setStatus('active');
    setDeadline('');
    setBudgetDollars('5000');
    setCompletionPct('0');
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (project: Project) => {
    setEditing(project);
    setClientId(project.clientId);
    setName(project.name);
    setDescription(project.description);
    setStatus(project.status);
    setDeadline(project.deadline);
    setBudgetDollars(String(Math.round(project.budgetCents / 100)));
    setCompletionPct(String(project.completionPct));
    setNotes(project.notes);
    setModalOpen(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      toast.error('Please add and select a client first.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        clientId: Number(clientId),
        name,
        description,
        status,
        deadline,
        budgetCents: Math.max(0, Math.round(Number(budgetDollars || 0) * 100)),
        completionPct: Math.min(100, Math.max(0, Number(completionPct || 0))),
        notes,
      };
      const res = await authFetch(
        editing ? `/api/projects/${editing.id}` : '/api/projects',
        {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify(payload),
        },
        session.workspace.id,
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'PLAN_LIMIT_REACHED') {
          toast.error(data.error);
          setModalOpen(false);
          onUpgradeRequested();
          return;
        }
        throw new Error(data.error || 'Failed to save project.');
      }
      toast.success(editing ? 'Project updated.' : 'Project created.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProject = async (project: Project) => {
    try {
      const res = await authFetch(
        `/api/projects/${project.id}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Delete failed.');
      toast.success(`Deleted "${project.name}".`);
      if (selectedProjectId === project.id) setSelectedProjectId(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleAddTask = async (e: React.FormEvent, projectId: number) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      const res = await authFetch(
        `/api/projects/${projectId}/tasks`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTaskTitle.trim(),
            priority: newTaskPriority,
            dueDate: newTaskDue,
          }),
        },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Could not add task.');
      setNewTaskTitle('');
      setNewTaskDue('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Task creation failed.');
    }
  };

  const handleToggleTask = async (task: Task) => {
    const nextStatus = task.status === 'done' ? 'todo' : 'done';
    try {
      const res = await authFetch(
        `/api/tasks/${task.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Failed to update task.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    try {
      const res = await authFetch(
        `/api/tasks/${taskId}`,
        { method: 'DELETE' },
        session.workspace.id,
      );
      if (!res.ok) throw new Error('Failed to delete task.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return projects;
    return projects.filter((p) => p.status === statusFilter);
  }, [projects, statusFilter]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Projects & Tasks
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#94A3B8]">
            {projects.length} project(s)
            {session.planConfig.maxProjects !== null
              ? ` · ${session.planConfig.maxProjects} max on ${session.planConfig.name}`
              : ' · Unlimited'}
          </p>
        </div>

        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          New Project
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#111827] p-1">
        {['all', 'planning', 'active', 'on_hold', 'completed', 'cancelled'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === st
                ? 'bg-white dark:bg-[#151D2B] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            {st.replace('_', ' ')}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-40 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-12 text-center">
          <Briefcase className="h-8 w-8 mx-auto text-slate-400 mb-3" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            {clients.length === 0 ? 'Add a client before creating a project' : 'No projects found'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Create scoped client projects with budgets, deadlines, notes, and task checklists.
          </p>
          {clients.length > 0 && (
            <Button size="sm" className="mt-4" onClick={openCreateModal}>
              Create Project
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Project List */}
          <div className="lg:col-span-6 space-y-3">
            {filtered.map((project) => {
              const isSelected = selectedProjectId === project.id;
              const tasksList = project.tasks || [];
              const doneTasks = tasksList.filter((t) => t.status === 'done').length;
              return (
                <div
                  key={project.id}
                  onClick={() => setSelectedProjectId(project.id)}
                  className={`rounded-xl border p-5 cursor-pointer transition-colors bg-white dark:bg-[#151D2B] ${
                    isSelected
                      ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {project.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                        {project.clientName}
                        {project.deadline ? ` · Due ${formatDate(project.deadline)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditModal(project)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        aria-label={`Edit ${project.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(project)}
                        className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                        aria-label={`Delete ${project.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between text-xs text-slate-600 dark:text-[#94A3B8]">
                    <span className="capitalize">{project.status.replace('_', ' ')}</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(project.budgetCents, currency)}
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-500 dark:text-[#94A3B8]">
                        {tasksList.length > 0
                          ? `${doneTasks}/${tasksList.length} tasks completed`
                          : 'Completion'}
                      </span>
                      <span className="font-mono tabular-nums font-medium">
                        {project.completionPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-[#3B82F6] transition-all"
                        style={{ width: `${project.completionPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Task & Detail Panel */}
          <div className="lg:col-span-6">
            {activeProject ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151D2B] p-6 space-y-5 sticky top-20">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      {activeProject.name}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                      Client: {activeProject.clientName} · Budget:{' '}
                      <span className="font-mono tabular-nums">
                        {formatCurrency(activeProject.budgetCents, currency)}
                      </span>
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openEditModal(activeProject)}>
                    Edit
                  </Button>
                </div>

                {activeProject.description && (
                  <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
                    {activeProject.description}
                  </p>
                )}

                {activeProject.notes && (
                  <div className="rounded-lg bg-slate-50 dark:bg-[#080B12] border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-[#94A3B8] whitespace-pre-wrap">
                    {activeProject.notes}
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                    Project Tasks
                  </h3>

                  <form
                    onSubmit={(e) => handleAddTask(e, activeProject.id)}
                    className="flex flex-wrap gap-2 mb-4"
                  >
                    <Input
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder="Add a deliverable or task..."
                      className="flex-1 min-w-[180px] h-9 text-xs"
                    />
                    <NativeSelect
                      value={newTaskPriority}
                      onChange={(e) =>
                        setNewTaskPriority(e.target.value as 'low' | 'medium' | 'high')
                      }
                      className="w-28 h-9 text-xs"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </NativeSelect>
                    <Input
                      type="date"
                      value={newTaskDue}
                      onChange={(e) => setNewTaskDue(e.target.value)}
                      className="w-36 h-9 text-xs"
                    />
                    <Button type="submit" size="sm">
                      Add
                    </Button>
                  </form>

                  {(activeProject.tasks || []).length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] py-3">
                      No tasks added yet. Adding and checking off tasks updates project completion automatically.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                      {(activeProject.tasks || []).map((t) => (
                        <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(t)}
                            className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                          >
                            {t.status === 'done' ? (
                              <CheckSquare className="h-4 w-4 text-[#3B82F6] shrink-0" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-400 shrink-0" />
                            )}
                            <span
                              className={`text-sm truncate ${
                                t.status === 'done'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {t.title}
                            </span>
                          </button>

                          <div className="flex items-center gap-3 shrink-0 text-xs text-slate-500 dark:text-[#94A3B8]">
                            <span className="capitalize">{t.priority}</span>
                            {t.dueDate && <span className="tabular-nums">{formatDate(t.dueDate)}</span>}
                            <button
                              type="button"
                              onClick={() => handleDeleteTask(t.id)}
                              className="p-1 hover:text-red-600 cursor-pointer"
                              aria-label="Delete task"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                Select a project on the left to manage its deliverables, task checklist, and notes.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Project Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Project' : 'New Project'}</DialogTitle>
            <DialogDescription>
              Assign a client, set a budget and deadline, and track delivery status.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveProject} className="space-y-4">
            <div>
              <Label htmlFor="pr-client">Client *</Label>
              <NativeSelect
                id="pr-client"
                value={clientId}
                onChange={(e) => setClientId(Number(e.target.value))}
                required
              >
                <option value={0} disabled>
                  Select a client
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.company ? `(${c.company})` : ''}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div>
              <Label htmlFor="pr-name">Project Name *</Label>
              <Input
                id="pr-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Website Architecture & Retainer"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="pr-status">Status</Label>
                <NativeSelect
                  id="pr-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as Project['status'])}
                >
                  <option value="planning">Planning</option>
                  <option value="active">Active</option>
                  <option value="on_hold">On Hold</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </NativeSelect>
              </div>
              <div>
                <Label htmlFor="pr-deadline">Deadline</Label>
                <Input
                  id="pr-deadline"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="pr-budget">Budget ({currency})</Label>
                <Input
                  id="pr-budget"
                  type="number"
                  min="0"
                  step="1"
                  value={budgetDollars}
                  onChange={(e) => setBudgetDollars(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="pr-pct">Completion (%)</Label>
                <Input
                  id="pr-pct"
                  type="number"
                  min="0"
                  max="100"
                  value={completionPct}
                  onChange={(e) => setCompletionPct(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="pr-desc">Description</Label>
              <Textarea
                id="pr-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Key milestones and project scope summary..."
              />
            </div>

            <div>
              <Label htmlFor="pr-notes">Internal Project Notes</Label>
              <Textarea
                id="pr-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Links, staging URLs, client feedback..."
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Project'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
