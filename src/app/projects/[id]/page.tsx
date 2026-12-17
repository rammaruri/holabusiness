'use client';

import React, { useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Check,
  ChevronDown,
  Copy,
  Database,
  ExternalLink,
  FileCheck,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  FolderKanban,
  GitBranch,
  Globe,
  History,
  Kanban,
  KeyRound,
  Lock,
  MessageCircle,
  MessageSquare,
  Pencil,
  RotateCcw,
  Server,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useAuth } from '@/components/providers/app-providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { TabAssetRepository } from '@/components/workspace/tab-asset-repository';
import { TabAuditTimeline } from '@/components/workspace/tab-audit-timeline';
import { TabClientTalk } from '@/components/workspace/tab-client-talk';
import { TabContactsManager } from '@/components/workspace/tab-contacts-manager';
import { TabCredentialVault } from '@/components/workspace/tab-credential-vault';
import { TabDocuments } from '@/components/workspace/tab-documents';
import { TabExecutionBoard } from '@/components/workspace/tab-execution-board';
import { TabMeetingsPreSales } from '@/components/workspace/tab-meetings-presales';
import { TabOverviewScope } from '@/components/workspace/tab-overview-scope';
import { TabProposalBuilder } from '@/components/workspace/tab-proposal-builder';
import { TabRenewals } from '@/components/workspace/tab-renewals';
import { TabTeamContributions } from '@/components/workspace/tab-team-contributions';
import { cn, formatDate } from '@/lib/utils';
import { getProjectSimpleStatus, type ProjectStatus } from '@/types/agency';

type WorkspaceTab =
  | 'overview'
  | 'contacts'
  | 'meetings'
  | 'talks'
  | 'proposals'
  | 'documents'
  | 'assets'
  | 'vault'
  | 'renewals'
  | 'board'
  | 'contributions'
  | 'audit';

export default function ProjectWorkspacePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const { accessibleProjects, currentUser, permissions, renewals, updateProjectStatus, updateProjectInfra } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    currentUser.role === 'admin' ? 'overview' : 'board'
  );
  const [infraModalOpen, setInfraModalOpen] = useState(false);
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const [infraForm, setInfraForm] = useState({
    live_url: '',
    staging_url: '',
    repo_url: '',
    db_dashboard_url: '',
    domain_registrar: '',
    hosting_provider: '',
    database_provider: '',
    staging_db_name: '',
    prod_db_name: '',
  });

  const project = accessibleProjects.find(
    (p) =>
      p.id === params.id ||
      p.id.toLowerCase() === params.id.toLowerCase() ||
      p.id.replace(/^proj-/, '').toLowerCase() === params.id.toLowerCase() ||
      p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') === params.id.toLowerCase()
  );

  const projectUpcomingRenewals = useMemo(() => {
    if (!project) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return renewals.filter((r) => {
      if (r.project_id !== project.id || r.renewed) return false;
      const target = new Date(r.renewal_date);
      target.setHours(0, 0, 0, 0);
      const diff = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return diff <= 7;
    }).length;
  }, [renewals, project]);

  const tabs = useMemo(() => {
    const isClient = currentUser.role === 'client';
    const isAdmin = currentUser.role === 'admin';

    const allTabs: Array<{
      id: WorkspaceTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      visible: boolean;
      badge?: string;
    }> = [
      {
        id: 'board',
        label: isClient ? 'Approved Deliverables' : 'Execution Kanban Board',
        icon: Kanban,
        visible: true,
      },
      {
        id: 'overview',
        label: 'Overview & Scope',
        icon: FileText,
        visible: true,
      },
      {
        id: 'assets',
        label: 'Asset Repository',
        icon: FolderArchive,
        visible: true,
      },
      {
        id: 'contacts',
        label: 'Contacts',
        icon: Users,
        visible: true,
      },
      {
        id: 'meetings',
        label: 'Meetings',
        icon: MessageSquare,
        visible: isAdmin,
      },
      {
        id: 'talks',
        label: 'Client Talk',
        icon: MessageCircle,
        visible: isAdmin,
      },
      {
        id: 'proposals',
        label: 'Proposals',
        icon: FileSpreadsheet,
        visible: isAdmin,
      },
      {
        id: 'vault',
        label: 'Credential Vault',
        icon: KeyRound,
        visible: permissions.canViewCredentials,
      },
      {
        id: 'renewals',
        label: 'Renewals',
        icon: RotateCcw,
        visible: isAdmin,
        badge: projectUpcomingRenewals > 0 ? String(projectUpcomingRenewals) : undefined,
      },
    ];
    return allTabs.filter((t) => t.visible);
  }, [permissions.canViewCredentials, currentUser.role, projectUpcomingRenewals]);

  if (!project) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Card className="border-red-200 bg-red-50/40">
          <CardContent className="pt-6 space-y-2">
            <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
            <h2 className="text-sm font-semibold text-red-900">
              Project Not Found or Access Denied
            </h2>
            <p className="text-xs text-red-700">
              You do not have permission to view this project under your current
              RBAC role.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const resolvedTab = tabs.some((t) => t.id === activeTab)
    ? activeTab
    : 'overview';

  const simpleStatus = getProjectSimpleStatus(project);

  const openInfraModal = () => {
    setInfraForm({
      live_url: project.live_url || '',
      staging_url: project.staging_url || '',
      repo_url: project.repo_url || '',
      db_dashboard_url: project.db_dashboard_url || '',
      domain_registrar: project.domain_registrar || '',
      hosting_provider: project.hosting_provider || '',
      database_provider: project.database_provider || '',
      staging_db_name: project.staging_db_name || '',
      prod_db_name: project.prod_db_name || '',
    });
    setInfraModalOpen(true);
  };

  const handleSaveInfra = (e: React.FormEvent) => {
    e.preventDefault();
    updateProjectInfra(project.id, infraForm);
    setInfraModalOpen(false);
  };

  const copyLink = async (key: string, url: string) => {
    await navigator.clipboard.writeText(url);
    setCopiedLinkKey(key);
    setTimeout(() => setCopiedLinkKey(null), 1500);
  };

  const pinnedLinks = [
    { key: 'live', label: 'Live Site', url: project.live_url, dot: 'bg-emerald-500', icon: Globe },
    { key: 'staging', label: 'Staging', url: project.staging_url, dot: 'bg-amber-500', icon: Globe },
    { key: 'repo', label: 'GitHub Repo', url: project.repo_url, dot: 'bg-zinc-600', icon: GitBranch },
    {
      key: 'db',
      label: 'DB Dashboard',
      url: currentUser.role === 'admin' ? project.db_dashboard_url : null,
      dot: 'bg-blue-500',
      icon: Database,
    },
  ].filter((item) => Boolean(item.url));

  const hasInfraSummary = Boolean(
    project.domain_registrar ||
      project.hosting_provider ||
      project.database_provider ||
      project.staging_db_name ||
      project.prod_db_name
  );

  return (
    <div className="mx-auto max-w-7xl 2xl:max-w-[1500px] space-y-5">
      {/* Project Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FolderKanban className="h-4 w-4 text-zinc-500" />
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900">
              {project.title}
            </h1>
            <Badge variant="outline">{project.project_type}</Badge>
            {currentUser.role === 'admin' ? (
              <div className="relative inline-flex items-center">
                <select
                  value={simpleStatus}
                  onChange={(e) =>
                    updateProjectStatus(
                      project.id,
                      e.target.value as ProjectStatus
                    )
                  }
                  className={cn(
                    'h-6 rounded-full border px-2.5 pr-6 text-xs font-semibold cursor-pointer transition-colors appearance-none !bg-none focus:outline-none focus:ring-1 focus:ring-zinc-900',
                    simpleStatus === 'Active'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : simpleStatus === 'Inactive'
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100'
                  )}
                  aria-label="Project Status"
                >
                  <option value="Active">● Active</option>
                  <option value="Inactive">● Inactive</option>
                  <option value="Completed">● Completed</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-zinc-500" />
              </div>
            ) : (
              <span
                className={cn(
                  'inline-flex items-center h-6 rounded-full border px-2.5 text-xs font-semibold select-none',
                  simpleStatus === 'Active'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : simpleStatus === 'Inactive'
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-blue-300 bg-blue-50 text-blue-800'
                )}
                title="Project status managed by Administrators"
              >
                ● {simpleStatus}
              </span>
            )}
            {project.is_archived && simpleStatus !== 'Completed' && (
              <Badge variant="secondary">
                <Lock className="h-3 w-3" /> Read-Only Archive
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Client: <strong className="text-zinc-700">{project.client_name}</strong>{' '}
            · Start: {formatDate(project.start_date)} · Target Delivery:{' '}
            {formatDate(project.target_end_date)}
            {project.draft_reason && (
              <span className="ml-2 text-violet-700 font-medium">
                (Draft Note: {project.draft_reason})
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Pinned Project Links & Infrastructure Blueprint */}
      {(pinnedLinks.length > 0 || hasInfraSummary || currentUser.role === 'admin') && (
        <div className="rounded-xl border border-zinc-200/90 bg-white px-3.5 py-2.5 shadow-2xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {pinnedLinks.length > 0 ? (
                pinnedLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.key}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50/80 px-2.5 py-1 text-xs"
                    >
                      <span className={cn('h-1.5 w-1.5 rounded-full', item.dot)} />
                      <Icon className="h-3.5 w-3.5 text-zinc-500" />
                      <span className="font-semibold text-zinc-700">{item.label}:</span>
                      <a
                        href={item.url!}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline max-w-[200px] truncate inline-flex items-center gap-1"
                      >
                        <span className="truncate">{item.url!.replace(/^https?:\/\//, '')}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      <button
                        type="button"
                        onClick={() => copyLink(item.key, item.url!)}
                        className="ml-0.5 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        title={`Copy ${item.label} URL`}
                      >
                        {copiedLinkKey === item.key ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <span className="text-xs text-zinc-500">
                  No project links saved yet — pin your <strong>Live</strong>, <strong>Staging</strong>, <strong>Repo</strong> &amp; <strong>DB</strong> links here so they&apos;re never lost in chat.
                </span>
              )}
            </div>

            {currentUser.role === 'admin' && !project.is_archived && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={openInfraModal}
                className="h-7 px-2.5 text-[11.5px] gap-1 shrink-0"
              >
                <Pencil className="h-3 w-3" />
                {pinnedLinks.length > 0 || hasInfraSummary ? 'Edit Links & Stack' : 'Add Links & Stack'}
              </Button>
            )}
          </div>

          {currentUser.role === 'admin' && hasInfraSummary && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-100 pt-1.5 text-[11px] text-zinc-600">
              {project.domain_registrar && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="h-3 w-3 text-blue-600" />
                  Domain: <strong className="text-zinc-800">{project.domain_registrar}</strong>
                </span>
              )}
              {project.hosting_provider && (
                <span className="inline-flex items-center gap-1">
                  <Server className="h-3 w-3 text-amber-600" />
                  Host: <strong className="text-zinc-800">{project.hosting_provider}</strong>
                </span>
              )}
              {(project.database_provider || project.staging_db_name || project.prod_db_name) && (
                <span className="inline-flex items-center gap-1">
                  <Database className="h-3 w-3 text-emerald-600" />
                  DB: <strong className="text-zinc-800">{project.database_provider || 'Configured'}</strong>
                  {project.staging_db_name && (
                    <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.2 text-[10px] text-amber-800">
                      Staging: {project.staging_db_name}
                    </span>
                  )}
                  {project.prod_db_name && (
                    <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 text-[10px] text-emerald-800">
                      Prod: {project.prod_db_name}
                    </span>
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Navigation Tab Bar (Segmented Control Pill Container) */}
      <div className="flex items-center gap-1 overflow-x-auto bg-[#f3f4f6] p-[3px] rounded-[9px] w-fit max-w-full">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = resolvedTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex items-center gap-1.5 whitespace-nowrap px-3.5 py-1.5 rounded-[7px] text-[12.5px] font-medium transition-all cursor-pointer',
                isActive
                  ? 'bg-white text-[#4361ee] font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.06)]'
                  : 'text-[#6b7280] hover:text-[#111827] hover:bg-white/60'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="ml-1 rounded-[10px] bg-[#ef4444] text-white px-1.5 py-0.2 text-[10px] font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Tab View */}
      <div>
        {resolvedTab === 'overview' && <TabOverviewScope project={project} />}
        {resolvedTab === 'contacts' && <TabContactsManager project={project} />}
        {resolvedTab === 'meetings' && <TabMeetingsPreSales project={project} />}
        {resolvedTab === 'talks' && <TabClientTalk project={project} />}
        {resolvedTab === 'proposals' && <TabProposalBuilder project={project} />}
        {resolvedTab === 'documents' && <TabDocuments project={project} />}
        {resolvedTab === 'assets' && <TabAssetRepository project={project} />}
        {resolvedTab === 'vault' && <TabCredentialVault project={project} />}
        {resolvedTab === 'renewals' && <TabRenewals project={project} />}
        {resolvedTab === 'board' && <TabExecutionBoard project={project} />}
      </div>

      {/* Modal: Edit Project Links & Infrastructure Stack */}
      <Modal
        isOpen={infraModalOpen}
        onClose={() => setInfraModalOpen(false)}
        title="Project Links & Infrastructure Blueprint"
        maxWidth="max-w-[580px]"
      >
        <form onSubmit={handleSaveInfra} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Live Production URL
              </label>
              <Input
                type="url"
                placeholder="https://holabusiness.in"
                value={infraForm.live_url}
                onChange={(e) => setInfraForm((f) => ({ ...f, live_url: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Staging / Preview URL
              </label>
              <Input
                type="url"
                placeholder="https://staging--holabusiness.netlify.app"
                value={infraForm.staging_url}
                onChange={(e) => setInfraForm((f) => ({ ...f, staging_url: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                GitHub Repository URL
              </label>
              <Input
                type="url"
                placeholder="https://github.com/org/repo"
                value={infraForm.repo_url}
                onChange={(e) => setInfraForm((f) => ({ ...f, repo_url: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Database Dashboard URL
              </label>
              <Input
                type="url"
                placeholder="https://dashboard.convex.dev/..."
                value={infraForm.db_dashboard_url}
                onChange={(e) => setInfraForm((f) => ({ ...f, db_dashboard_url: e.target.value }))}
              />
            </div>
          </div>

          <div className="border-t border-zinc-100 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-2">
              Where It&apos;s Bought &amp; Hosted
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Domain Registrar
                </label>
                <Input
                  placeholder="e.g. Hostinger"
                  value={infraForm.domain_registrar}
                  onChange={(e) => setInfraForm((f) => ({ ...f, domain_registrar: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Hosting Provider
                </label>
                <Input
                  placeholder="e.g. Cloudflare / Netlify"
                  value={infraForm.hosting_provider}
                  onChange={(e) => setInfraForm((f) => ({ ...f, hosting_provider: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Database Provider
                </label>
                <Input
                  placeholder="e.g. Convex / Supabase"
                  value={infraForm.database_provider}
                  onChange={(e) => setInfraForm((f) => ({ ...f, database_provider: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 mt-3">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Staging DB Name / ID
                </label>
                <Input
                  placeholder="e.g. elegant-wolf-38"
                  value={infraForm.staging_db_name}
                  onChange={(e) => setInfraForm((f) => ({ ...f, staging_db_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Production DB Name / ID
                </label>
                <Input
                  placeholder="e.g. silent-fennec-831"
                  value={infraForm.prod_db_name}
                  onChange={(e) => setInfraForm((f) => ({ ...f, prod_db_name: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setInfraModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save Links &amp; Stack
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
