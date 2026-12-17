'use client';

import React, { useState, useMemo } from 'react';
import {
  Check,
  Copy,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Key,
  KeyRound,
  Layers,
  List,
  Mail,
  Pencil,
  Plus,
  Search,
  Server,
  Share2,
  CreditCard,
  Cloud,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Lock,
} from 'lucide-react';
import { useAuth } from '@/components/providers/app-providers';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { maskSecret } from '@/lib/crypto-client';
import { cn } from '@/lib/utils';
import type {
  Project,
  ProjectCredential,
  CredentialCategory,
  CredentialEnvironment,
} from '@/types/agency';

const CATEGORIES: {
  label: CredentialCategory;
  icon: typeof KeyRound;
  bg: string;
  color: string;
  border: string;
  badgeClass: string;
}[] = [
  { label: 'Domain', icon: Globe, bg: 'bg-blue-50', color: 'text-blue-600', border: 'border-blue-200', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
  { label: 'Hosting', icon: Server, bg: 'bg-amber-50', color: 'text-amber-600', border: 'border-amber-200', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  { label: 'Database', icon: Database, bg: 'bg-violet-50', color: 'text-violet-600', border: 'border-violet-200', badgeClass: 'bg-violet-50 text-violet-700 border-violet-200' },
  { label: 'Cloud', icon: Cloud, bg: 'bg-orange-50', color: 'text-orange-600', border: 'border-orange-200', badgeClass: 'bg-orange-50 text-orange-700 border-orange-200' },
  { label: 'Email', icon: Mail, bg: 'bg-emerald-50', color: 'text-emerald-600', border: 'border-emerald-200', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { label: 'API Key / Token', icon: Key, bg: 'bg-indigo-50', color: 'text-indigo-600', border: 'border-indigo-200', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { label: 'Payment Gateway', icon: CreditCard, bg: 'bg-pink-50', color: 'text-pink-600', border: 'border-pink-200', badgeClass: 'bg-pink-50 text-pink-700 border-pink-200' },
  { label: 'Social Media', icon: Share2, bg: 'bg-cyan-50', color: 'text-cyan-600', border: 'border-cyan-200', badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  { label: 'Other', icon: KeyRound, bg: 'bg-zinc-100', color: 'text-zinc-600', border: 'border-zinc-200', badgeClass: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
];

const FLOW_GROUPS: {
  id: string;
  step: string;
  title: string;
  subtitle: string;
  defaultCategory: CredentialCategory;
  categories: CredentialCategory[];
}[] = [
  {
    id: 'domain',
    step: 'Step 1',
    title: 'Domain & DNS Registrar',
    subtitle: 'Where the domain was purchased & DNS records live (e.g. Hostinger, GoDaddy, Cloudflare)',
    defaultCategory: 'Domain',
    categories: ['Domain'],
  },
  {
    id: 'hosting',
    step: 'Step 2',
    title: 'Hosting & Deployment',
    subtitle: 'Where the app is deployed & streamed (e.g. Cloudflare Workers, Netlify, Render)',
    defaultCategory: 'Hosting',
    categories: ['Hosting', 'Cloud'],
  },
  {
    id: 'database',
    step: 'Step 3',
    title: 'Database & Storage',
    subtitle: 'Staging vs Production databases, connection URLs, and dashboard logins',
    defaultCategory: 'Database',
    categories: ['Database'],
  },
  {
    id: 'email',
    step: 'Step 4',
    title: 'Business Emails',
    subtitle: 'Purchased inbox logins, initial passwords, and webmail access',
    defaultCategory: 'Email',
    categories: ['Email'],
  },
  {
    id: 'apis',
    step: 'Step 5',
    title: 'API Keys, Tokens & Integrations',
    subtitle: 'Payment gateways, third-party API secrets, social accounts & other keys',
    defaultCategory: 'API Key / Token',
    categories: ['API Key / Token', 'Payment Gateway', 'Social Media', 'Other'],
  },
];

const ENVIRONMENTS: CredentialEnvironment[] = ['Production', 'Staging', 'Shared'];

function getEnvBadgeClass(env?: string | null) {
  if (env === 'Production') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (env === 'Staging') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-zinc-100 text-zinc-600 border-zinc-200';
}

function getCategoryConfig(cat?: CredentialCategory | null) {
  return CATEGORIES.find((c) => c.label === cat) || CATEGORIES[CATEGORIES.length - 1];
}

export function TabCredentialVault({ project }: { project: Project }) {
  const {
    permissions,
    credentials,
    addCredential,
    updateCredential,
    deleteCredential,
    revealCredential,
  } = useAuth();

  const [viewMode, setViewMode] = useState<'flow' | 'list'>('flow');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedEnv, setSelectedEnv] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [revealedMap, setRevealedMap] = useState<Record<string, string>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [copiedUserMap, setCopiedUserMap] = useState<Record<string, boolean>>({});
  const [copiedPassMap, setCopiedPassMap] = useState<Record<string, boolean>>({});

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingCred, setEditingCred] = useState<ProjectCredential | null>(null);
  const [deletingCred, setDeletingCred] = useState<ProjectCredential | null>(null);

  const [formService, setFormService] = useState('');
  const [formCategory, setFormCategory] = useState<CredentialCategory>('Hosting');
  const [formEnv, setFormEnv] = useState<CredentialEnvironment>('Production');
  const [formProvider, setFormProvider] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formSecret, setFormSecret] = useState('');
  const [formShowSecret, setFormShowSecret] = useState(false);
  const [formUrl, setFormUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<{ id: string; message: string } | null>(null);

  if (!permissions.canViewCredentials) {
    return (
      <Card className="border-red-200 bg-red-50/40">
        <CardContent className="pt-6 text-center space-y-2">
          <ShieldAlert className="mx-auto h-8 w-8 text-red-600" />
          <h3 className="text-sm font-semibold text-red-900">
            Encrypted Vault Restricted
          </h3>
          <p className="text-xs text-red-700">
            Client accounts do not have access to internal agency credentials or
            API keys.
          </p>
        </CardContent>
      </Card>
    );
  }

  const projectCreds = useMemo(
    () => credentials.filter((c) => c.project_id === project.id),
    [credentials, project.id]
  );

  const filteredCreds = useMemo(() => {
    return projectCreds.filter((c) => {
      const matchCat = !selectedCategory || c.category === selectedCategory;
      const env = c.environment || 'Shared';
      const matchEnv = selectedEnv === 'ALL' || env === selectedEnv;
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        c.service_name.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        (c.provider && c.provider.toLowerCase().includes(q)) ||
        (c.login_url && c.login_url.toLowerCase().includes(q)) ||
        (c.notes && c.notes.toLowerCase().includes(q));
      return matchCat && matchEnv && matchSearch;
    });
  }, [projectCreds, selectedCategory, selectedEnv, searchQuery]);

  const handleRevealToggle = async (credId: string) => {
    if (revealedMap[credId]) {
      setRevealedMap((prev) => {
        const next = { ...prev };
        delete next[credId];
        return next;
      });
      return;
    }

    setLoadingId(credId);
    setRevealError(null);
    try {
      const plaintext = await revealCredential(project.id, credId);
      setRevealedMap((prev) => ({ ...prev, [credId]: plaintext }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Decryption failed';
      setRevealError({ id: credId, message: msg });
    } finally {
      setLoadingId(null);
    }
  };

  const handleCopyUsername = async (credId: string, val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedUserMap((prev) => ({ ...prev, [credId]: true }));
    setTimeout(() => {
      setCopiedUserMap((prev) => ({ ...prev, [credId]: false }));
    }, 1600);
  };

  const handleCopyPassword = async (credId: string) => {
    let secret = revealedMap[credId];
    if (!secret) {
      setLoadingId(credId);
      setRevealError(null);
      try {
        secret = await revealCredential(project.id, credId);
        setRevealedMap((prev) => ({ ...prev, [credId]: secret }));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Decryption failed';
        setRevealError({ id: credId, message: msg });
      } finally {
        setLoadingId(null);
      }
    }
    if (secret) {
      await navigator.clipboard.writeText(secret);
      setCopiedPassMap((prev) => ({ ...prev, [credId]: true }));
      setTimeout(() => {
        setCopiedPassMap((prev) => ({ ...prev, [credId]: false }));
      }, 1600);
    }
  };

  const openAddModal = (defaultCat: CredentialCategory = 'Hosting') => {
    setFormError(null);
    setFormService('');
    setFormCategory(defaultCat);
    setFormEnv('Production');
    setFormProvider('');
    setFormUsername('');
    setFormSecret('');
    setFormShowSecret(false);
    setFormUrl('');
    setFormNotes('');
    setIsAddOpen(true);
  };

  const openEditModal = (cred: ProjectCredential) => {
    setFormError(null);
    setEditingCred(cred);
    setFormService(cred.service_name);
    setFormCategory(cred.category || 'Other');
    setFormEnv(cred.environment || 'Shared');
    setFormProvider(cred.provider || '');
    setFormUsername(cred.username);
    setFormSecret('');
    setFormShowSecret(false);
    setFormUrl(cred.login_url || '');
    setFormNotes(cred.notes || '');
  };

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formService.trim() || !formUsername.trim() || !formSecret.trim()) return;

    setIsSubmitting(true);
    setFormError(null);
    try {
      await addCredential({
        project_id: project.id,
        service_name: formService.trim(),
        category: formCategory,
        environment: formEnv,
        provider: formProvider.trim() || undefined,
        username: formUsername.trim(),
        plaintext_secret: formSecret,
        login_url: formUrl.trim() || undefined,
        notes: formNotes.trim() || undefined,
      });
      setIsAddOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save credential';
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCred || !formService.trim() || !formUsername.trim()) return;

    setIsSubmitting(true);
    setFormError(null);
    try {
      await updateCredential({
        project_id: project.id,
        credential_id: editingCred.id,
        service_name: formService.trim(),
        category: formCategory,
        environment: formEnv,
        provider: formProvider.trim() || undefined,
        username: formUsername.trim(),
        plaintext_secret: formSecret.trim() ? formSecret : undefined,
        login_url: formUrl.trim() || undefined,
        notes: formNotes.trim() || undefined,
      });
      setEditingCred(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update credential';
      setFormError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteConfirm = () => {
    if (!deletingCred) return;
    deleteCredential(project.id, deletingCred.id);
    setDeletingCred(null);
  };

  const renderCredCard = (cred: ProjectCredential) => {
    const revealed = revealedMap[cred.id];
    const cfg = getCategoryConfig(cred.category);
    const Icon = cfg.icon;
    const isRevealing = loadingId === cred.id;
    const userCopied = copiedUserMap[cred.id];
    const passCopied = copiedPassMap[cred.id];

    return (
      <div
        key={cred.id}
        className="group relative flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-xl border border-zinc-200/90 bg-white p-3.5 shadow-xs transition hover:border-zinc-300 hover:shadow-sm"
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${cfg.bg} ${cfg.color} ${cfg.border} shadow-2xs`}
          >
            <Icon className="h-4 w-4" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-xs text-zinc-900 truncate">
                {cred.service_name}
              </span>
              {cred.provider && (
                <span className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700">
                  {cred.provider}
                </span>
              )}
              <span
                className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${cfg.badgeClass}`}
              >
                {cred.category || 'Other'}
              </span>
              {cred.environment && (
                <span
                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getEnvBadgeClass(cred.environment)}`}
                >
                  {cred.environment}
                </span>
              )}
              {cred.login_url && (
                <a
                  href={cred.login_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-blue-600 transition"
                  title={cred.login_url}
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="flex items-center gap-2 mt-1 text-[11px] text-zinc-500 truncate">
              <span className="font-mono text-zinc-700 font-medium">
                {cred.username}
              </span>
              {cred.notes && (
                <>
                  <span className="text-zinc-300">·</span>
                  <span className="truncate text-zinc-400" title={cred.notes}>
                    {cred.notes}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-50 border border-zinc-100 min-w-[170px] justify-between">
          <div className="font-mono text-xs">
            {revealed ? (
              <span className="font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                {revealed}
              </span>
            ) : (
              <span className="text-zinc-400 tracking-widest text-sm">
                {maskSecret(10)}
              </span>
            )}
          </div>
          {revealed && (
            <span className="text-[10px] font-medium text-emerald-600 uppercase tracking-wider">
              Decrypted
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 self-end md:self-center">
          <button
            onClick={() => handleRevealToggle(cred.id)}
            disabled={isRevealing}
            title={revealed ? 'Hide secret' : 'Reveal secret (logged to audit)'}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition cursor-pointer disabled:opacity-50"
          >
            {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={() => handleCopyUsername(cred.id, cred.username)}
            title="Copy Username"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition cursor-pointer"
          >
            {userCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <span className="text-[10px] font-bold">@</span>
            )}
          </button>

          <button
            onClick={() => handleCopyPassword(cred.id)}
            disabled={isRevealing}
            title="Copy Password"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition cursor-pointer disabled:opacity-50"
          >
            {passCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>

          {permissions.canManageCredentials && !project.is_archived && (
            <button
              onClick={() => openEditModal(cred)}
              title="Edit Credential"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}

          {permissions.canManageCredentials && !project.is_archived && (
            <button
              onClick={() => setDeletingCred(cred)}
              title="Delete Credential"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-400 hover:border-red-300 hover:text-red-600 hover:bg-red-50/50 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {revealError?.id === cred.id && (
          <div className="w-full text-xs text-red-600 bg-red-50 border border-red-200 px-3 py-1.5 rounded-lg flex items-center gap-2 mt-2">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{revealError.message}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-zinc-200/80 pb-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <Lock className="h-4 w-4 text-zinc-900" />
            Infrastructure &amp; Credentials Vault
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Organized by Domain → Hosting → Database → Emails → API Keys · AES-256-GCM Encrypted
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('flow')}
              className={cn(
                'flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer',
                viewMode === 'flow' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900'
              )}
            >
              <Layers className="h-3.5 w-3.5" /> Flow View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer',
                viewMode === 'list' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:text-zinc-900'
              )}
            >
              <List className="h-3.5 w-3.5" /> All ({filteredCreds.length})
            </button>
          </div>

          {permissions.canManageCredentials && !project.is_archived && (
            <Button
              size="sm"
              onClick={() => openAddModal('Hosting')}
              className="cursor-pointer gap-1.5 shadow-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Credential
            </Button>
          )}
        </div>
      </div>

      {/* Filter Bar + Environment Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 shrink-0">
          {(['ALL', ...ENVIRONMENTS] as const).map((env) => (
            <button
              key={env}
              type="button"
              onClick={() => setSelectedEnv(env)}
              className={cn(
                'rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors',
                selectedEnv === env
                  ? 'bg-[#4361ee] text-white'
                  : 'text-zinc-600 hover:bg-zinc-100'
              )}
            >
              {env === 'ALL' ? 'All Envs' : env}
            </button>
          ))}
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="h-9 w-full sm:w-44 rounded-lg border border-zinc-200 bg-white px-3 text-xs text-zinc-700 focus:outline-none focus:ring-1 focus:ring-zinc-900 shadow-2xs"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c.label} value={c.label}>
              {c.label}
            </option>
          ))}
        </select>

        <div className="relative flex-1 w-full">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by service, provider (Hostinger, Convex...), email, notes..."
            className="h-9 w-full rounded-lg border border-zinc-200 bg-white pl-8 pr-3 text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 shadow-2xs"
          />
        </div>
      </div>

      {/* Main Content */}
      {viewMode === 'flow' ? (
        <div className="space-y-4">
          {FLOW_GROUPS.map((group) => {
            const groupCreds = filteredCreds.filter((c) =>
              group.categories.includes((c.category as CredentialCategory) || 'Other')
            );
            return (
              <div
                key={group.id}
                className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {group.step}
                      </span>
                      <h3 className="text-xs font-bold text-zinc-900">{group.title}</h3>
                      <span className="text-[11px] text-zinc-500">
                        ({groupCreds.length})
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{group.subtitle}</p>
                  </div>

                  {permissions.canManageCredentials && !project.is_archived && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openAddModal(group.defaultCategory)}
                      className="h-7 px-2.5 text-[11px] bg-white gap-1"
                    >
                      <Plus className="h-3 w-3" /> Add {group.defaultCategory}
                    </Button>
                  )}
                </div>

                {groupCreds.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-zinc-200 bg-white/70 px-3 py-3 text-[11px] text-zinc-400">
                    Nothing saved in {group.title} yet.
                  </div>
                ) : (
                  <div className="space-y-2">{groupCreds.map(renderCredCard)}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : filteredCreds.length === 0 ? (
        <Card className="border-dashed border-zinc-200 bg-zinc-50/50">
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <KeyRound className="h-10 w-10 text-zinc-300 mb-2 stroke-[1.5]" />
            <h3 className="text-xs font-semibold text-zinc-700">No credentials found</h3>
            <p className="text-[11px] text-zinc-400 max-w-sm mt-0.5">
              {projectCreds.length === 0
                ? 'Store your domains, hosting, databases, purchased emails, and API tokens securely.'
                : 'No credentials match your search or filters.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">{filteredCreds.map(renderCredCard)}</div>
      )}

      {/* Modal: Add Credential */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add Credential"
        icon={
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <KeyRound className="h-4 w-4" />
          </div>
        }
        maxWidth="max-w-[520px]"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="add-cred-form"
              size="sm"
              disabled={isSubmitting}
              className="bg-[#4361ee] hover:bg-[#3451d1] text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5 mr-1" />
              {isSubmitting ? 'Encrypting...' : 'Encrypt & Save'}
            </Button>
          </>
        }
      >
        <form id="add-cred-form" onSubmit={handleSaveAdd} className="space-y-3.5">
          {formError && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-600 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Service / Label *</label>
              <Input
                required
                placeholder="e.g. Main Domain, Prod DB, Support Email"
                value={formService}
                onChange={(e) => setFormService(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Provider / Platform</label>
              <Input
                placeholder="e.g. Hostinger, Cloudflare, Convex"
                value={formProvider}
                onChange={(e) => setFormProvider(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Category *</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as CredentialCategory)}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-[#4361ee]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Environment *</label>
              <select
                value={formEnv}
                onChange={(e) => setFormEnv(e.target.value as CredentialEnvironment)}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-[#4361ee]"
              >
                {ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Username / Email / Key Name *</label>
            <Input
              required
              placeholder="admin@holabusiness.in or NEXT_PUBLIC_CONVEX_URL"
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700 flex items-center justify-between">
              <span>Password / API Token / Secret *</span>
              <span className="text-[10px] text-zinc-400 font-mono">Encrypted with AES-256</span>
            </label>
            <div className="relative">
              <Input
                required
                type={formShowSecret ? 'text' : 'password'}
                placeholder="••••••••••••"
                value={formSecret}
                onChange={(e) => setFormSecret(e.target.value)}
                className="h-9 pr-8 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setFormShowSecret(!formShowSecret)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                {formShowSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Dashboard / Login URL (Optional)</label>
            <Input
              type="url"
              placeholder="https://hpanel.hostinger.com"
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Notes (Initial Password, Recovery, Env Var)</label>
            <Input
              placeholder={
                formCategory === 'Email'
                  ? 'Initial password: ..., Recovery email: ...'
                  : 'e.g. Connected to staging branch, 2FA in founder phone...'
              }
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Credential */}
      <Modal
        isOpen={!!editingCred}
        onClose={() => setEditingCred(null)}
        title="Edit Credential"
        icon={
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <Pencil className="h-4 w-4" />
          </div>
        }
        maxWidth="max-w-[520px]"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditingCred(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="edit-cred-form"
              size="sm"
              disabled={isSubmitting}
              className="bg-[#4361ee] hover:bg-[#3451d1] text-white"
            >
              <ShieldCheck className="h-3.5 w-3.5 mr-1" />
              {isSubmitting ? 'Saving...' : 'Update Credential'}
            </Button>
          </>
        }
      >
        <form id="edit-cred-form" onSubmit={handleSaveEdit} className="space-y-3.5">
          {formError && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-2.5 text-xs text-red-600 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Service / Label *</label>
              <Input
                required
                value={formService}
                onChange={(e) => setFormService(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Provider / Platform</label>
              <Input
                placeholder="e.g. Hostinger, Cloudflare"
                value={formProvider}
                onChange={(e) => setFormProvider(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Category *</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as CredentialCategory)}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-[#4361ee]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.label} value={c.label}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700">Environment *</label>
              <select
                value={formEnv}
                onChange={(e) => setFormEnv(e.target.value as CredentialEnvironment)}
                className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:outline-none focus:ring-1 focus:ring-[#4361ee]"
              >
                {ENVIRONMENTS.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Username / Email *</label>
            <Input
              required
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700 flex items-center justify-between">
              <span>Rotate Password (Optional)</span>
              <span className="text-[10px] text-zinc-400">Leave blank to keep current</span>
            </label>
            <div className="relative">
              <Input
                type={formShowSecret ? 'text' : 'password'}
                placeholder="Enter new password to rotate..."
                value={formSecret}
                onChange={(e) => setFormSecret(e.target.value)}
                className="h-9 pr-8 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => setFormShowSecret(!formShowSecret)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                {formShowSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Dashboard / Login URL (Optional)</label>
            <Input
              type="url"
              placeholder="https://hpanel.hostinger.com"
              value={formUrl}
              onChange={(e) => setFormUrl(e.target.value)}
              className="h-9 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-700">Notes (Optional)</label>
            <Input
              placeholder="Initial password, recovery email, notes..."
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Confirmation */}
      <Modal
        isOpen={!!deletingCred}
        onClose={() => setDeletingCred(null)}
        title="Confirm Delete"
        maxWidth="max-w-[420px]"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setDeletingCred(null)}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteConfirm}>
              Delete
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 border border-red-100 text-red-600">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">Delete Credential?</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-zinc-700">
                &quot;{deletingCred?.service_name}&quot;
              </span>
              ? This deletion will be permanently recorded in the audit trail.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
}
