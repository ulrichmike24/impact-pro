import React, { useEffect, useState, useCallback } from 'react';
import {
  Shield,
  Users,
  Building2,
  Briefcase,
  FolderKanban,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Database,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchAdminOverviewData,
  adminSetAccountStatus,
  adminModerateEntity,
  adminReviewVerification,
  adminResolveReport,
  fetchCategories,
  fetchSkillTaxonomy,
  adminCreateCategory,
  adminDeleteCategory,
  adminCreateSkillTaxonomy,
  adminSeedStarterCatalog,
} from '../../services/admin/adminService';
import type {
  UserAccount,
  PublicProfile,
  Company,
  JobListing,
  PortfolioProject,
  ModerationReport,
  VerificationRequest,
  AuditLog,
  CategoryItem,
  SkillTaxonomyItem,
} from '../../types/domain';
import { formatFirestoreDate } from '../../utils/helpers';
import { BOOTSTRAP_ADMIN_EMAIL } from '../../utils/i18n';

export const AdminDashboardPage: React.FC<{
  section: 'overview' | 'users' | 'moderation' | 'verifications' | 'taxonomy' | 'audit';
}> = ({ section }) => {
  const { firebaseUser } = useAuth();
  const { lang, t } = useLanguage();

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [projects, setProjects] = useState<PortfolioProject[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [skills, setSkills] = useState<SkillTaxonomyItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [userSearch, setUserSearch] = useState('');

  // Taxonomy creation state
  const [catFr, setCatFr] = useState('');
  const [catEn, setCatEn] = useState('');
  const [skillName, setSkillName] = useState('');
  const [skillCategory, setSkillCategory] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [overview, cats, sks] = await Promise.all([
        fetchAdminOverviewData(),
        fetchCategories(),
        fetchSkillTaxonomy(),
      ]);
      setUsers(overview.users);
      setProfiles(overview.profiles);
      setCompanies(overview.companies);
      setJobs(overview.jobs);
      setProjects(overview.projects);
      setReports(overview.reports);
      setVerifications(overview.verificationRequests);
      setAuditLogs(overview.auditLogs);
      setCategories(cats);
      setSkills(sks);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSeedCatalog = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setFeedback(null);
    try {
      await adminSeedStarterCatalog(firebaseUser.uid);
      setFeedback({
        type: 'success',
        text:
          lang === 'fr'
            ? 'Catalogue de démarrage initialisé (catégories, compétences, profils, entreprises, projets, services, offres).'
            : 'Starter catalog initialized across all public directories.',
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Catalog initialization failed.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleUserStatus = async (u: UserAccount) => {
    if (!firebaseUser) return;
    const nextStatus = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    await adminSetAccountStatus(firebaseUser.uid, u.uid, nextStatus);
    setUsers((prev) =>
      prev.map((item) => (item.uid === u.uid ? { ...item, accountStatus: nextStatus } : item)),
    );
  };

  const handleModerate = async (
    col: 'profiles' | 'companies' | 'jobs' | 'projects',
    id: string,
    status: 'published' | 'flagged' | 'suspended' | 'closed',
  ) => {
    if (!firebaseUser) return;
    await adminModerateEntity(firebaseUser.uid, col, id, status);
    await loadAll();
  };

  const handleVerifyDecision = async (req: VerificationRequest, decision: 'approved' | 'rejected') => {
    if (!firebaseUser) return;
    await adminReviewVerification(firebaseUser.uid, req, decision);
    await loadAll();
  };

  const handleReportStatus = async (reportId: string, status: 'reviewed' | 'resolved' | 'dismissed') => {
    if (!firebaseUser) return;
    await adminResolveReport(firebaseUser.uid, reportId, status);
    await loadAll();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !catFr.trim() || !catEn.trim()) return;
    await adminCreateCategory(firebaseUser.uid, catFr.trim(), catEn.trim());
    setCatFr('');
    setCatEn('');
    await loadAll();
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !skillName.trim() || !skillCategory.trim()) return;
    await adminCreateSkillTaxonomy(firebaseUser.uid, skillName.trim(), skillCategory.trim());
    setSkillName('');
    setSkillCategory('');
    await loadAll();
  };

  if (loading) return <div className="text-sm text-slate-700 font-medium">{t.common.loading}</div>;

  const pendingVerifs = verifications.filter((v) => v.status === 'pending');
  const pendingReports = reports.filter((r) => r.status === 'pending');
  const filteredUsers = users.filter((u) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      u.email.toLowerCase().includes(q) ||
      `${u.firstName} ${u.lastName}`.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {section === 'overview' && (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
                  {t.dashboard.adminSpace}
                </h1>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[#142B4A] text-[#F3CF7A] rounded break-all">
                  Super Admin · {BOOTSTRAP_ADMIN_EMAIL}
                </span>
              </div>
              <p className="text-sm text-slate-700 mt-1">
                {lang === 'fr'
                  ? 'Gouvernance plateforme, modération des contenus, vérifications et audit de sécurité.'
                  : 'Platform governance, content moderation, verifications, and security audit trail.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSeedCatalog}
              disabled={seeding}
              className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66] disabled:opacity-60"
            >
              <Database className="w-4 h-4 text-[#F3CF7A]" />
              {seeding
                ? lang === 'fr'
                  ? 'Initialisation…'
                  : 'Seeding…'
                : lang === 'fr'
                ? 'Initialiser le catalogue de référence'
                : 'Seed starter catalog'}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Comptes utilisateurs' : 'User accounts'}</span>
                <Users className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {users.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.professionals}</span>
                <Shield className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {profiles.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.companies}</span>
                <Building2 className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {companies.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.jobs}</span>
                <Briefcase className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {jobs.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.nav.portfolios}</span>
                <FolderKanban className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {projects.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Vérifications en attente' : 'Pending verifications'}</span>
                <CheckCircle2 className="w-4 h-4 text-[#B45309] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {pendingVerifs.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Signalements ouverts' : 'Open reports'}</span>
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {pendingReports.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Entrées d’audit' : 'Audit entries'}</span>
                <Shield className="w-4 h-4 text-slate-700 shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {auditLogs.length}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Gestion des utilisateurs' : 'User Accounts'}
            </h1>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={lang === 'fr' ? 'Filtrer par nom ou e-mail…' : 'Filter by name or email…'}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A] w-full sm:w-72"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Nom' : 'Name'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.auth.email}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Profils' : 'Types'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{t.common.status}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-3 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                      {u.firstName} {u.lastName}
                    </td>
                    <td className="py-3 px-4 text-slate-800 whitespace-nowrap">{u.email}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {(u.profileTypes || []).join(', ')}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          u.accountStatus === 'suspended' ? 'text-red-700' : 'text-emerald-700'
                        }
                      >
                        {u.accountStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className="px-3 py-1.5 text-xs font-semibold border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                      >
                        {u.accountStatus === 'suspended'
                          ? lang === 'fr'
                            ? 'Réactiver'
                            : 'Reactivate'
                          : lang === 'fr'
                          ? 'Suspendre'
                          : 'Suspend'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'moderation' && (
        <div className="space-y-8">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Modération des contenus' : 'Content Moderation'}
          </h1>

          {/* Profiles moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.professionals} ({profiles.length})
            </div>
            <div className="divide-y divide-slate-200">
              {profiles.map((p) => (
                <div key={p.profileId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{p.displayName}</div>
                    <div className="text-xs text-slate-700">
                      {p.headline} · {p.city}, {p.country} · <strong className="text-[#0F172A]">{p.status}</strong>
                    </div>
                  </div>
                  <select
                    value={p.status}
                    onChange={(e) =>
                      handleModerate(
                        'profiles',
                        p.profileId,
                        e.target.value as 'published' | 'flagged' | 'suspended',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                    <option value="suspended">{t.status.suspended}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Companies moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.companies} ({companies.length})
            </div>
            <div className="divide-y divide-slate-200">
              {companies.map((c) => (
                <div key={c.companyId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{c.name}</div>
                    <div className="text-xs text-slate-700">
                      {c.industry} · {c.city}, {c.country} · <strong className="text-[#0F172A]">{c.status}</strong>
                    </div>
                  </div>
                  <select
                    value={c.status}
                    onChange={(e) =>
                      handleModerate(
                        'companies',
                        c.companyId,
                        e.target.value as 'published' | 'flagged' | 'suspended',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                    <option value="suspended">{t.status.suspended}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Jobs moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.jobs} ({jobs.length})
            </div>
            <div className="divide-y divide-slate-200">
              {jobs.map((j) => (
                <div key={j.jobId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{j.title}</div>
                    <div className="text-xs text-slate-700">
                      {j.companyName} · {j.city}, {j.country} · <strong className="text-[#0F172A]">{j.status}</strong>
                    </div>
                  </div>
                  <select
                    value={j.status}
                    onChange={(e) =>
                      handleModerate(
                        'jobs',
                        j.jobId,
                        e.target.value as 'published' | 'closed' | 'flagged',
                      )
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="closed">{t.status.closed}</option>
                    <option value="flagged">{t.status.flagged}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Projects moderation */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 font-display font-semibold text-sm text-[#142B4A]">
              {t.nav.portfolios} ({projects.length})
            </div>
            <div className="divide-y divide-slate-200">
              {projects.map((pr) => (
                <div key={pr.projectId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{pr.title}</div>
                    <div className="text-xs text-slate-700">
                      {pr.technologies.slice(0, 3).join(', ')} · <strong className="text-[#0F172A]">{pr.status}</strong>
                    </div>
                  </div>
                  <select
                    value={pr.status}
                    onChange={(e) =>
                      handleModerate('projects', pr.projectId, e.target.value as 'published' | 'flagged')
                    }
                    className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="flagged">{t.status.flagged}</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'verifications' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Demandes de vérification' : 'Verification Requests'}
            </h1>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {verifications.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                verifications.map((req) => (
                  <div key={req.requestId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-[#0F172A]">
                        {req.targetName} ({req.targetType})
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {req.notes || '—'} · <strong className="text-[#0F172A]">{req.status}</strong>{' '}
                        {req.reviewedBy === 'auto_verifier' && (
                          <span className="text-[#1D4ED8] font-semibold">
                            ({lang === 'fr' ? 'Auto-vérifié' : 'Auto-verified'})
                          </span>
                        )}{' '}
                        · {formatFirestoreDate(req.createdAt, lang)}
                      </div>
                    </div>
                    {req.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision(req, 'approved')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Approuver' : 'Approve'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyDecision(req, 'rejected')}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold border border-red-300 text-red-700 rounded-lg"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Refuser' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Signalements & Abus' : 'Moderation Reports'}
            </h2>
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {reports.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-slate-700">{t.common.noData}</div>
              ) : (
                reports.map((rep) => (
                  <div key={rep.reportId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-sm text-[#0F172A]">
                        {rep.reason} ({rep.targetType}: {rep.targetId})
                      </div>
                      <div className="text-xs text-slate-700 mt-0.5">
                        {rep.details || '—'} · <strong className="text-[#0F172A]">{rep.status}</strong>
                      </div>
                    </div>
                    <select
                      value={rep.status}
                      onChange={(e) =>
                        handleReportStatus(
                          rep.reportId,
                          e.target.value as 'reviewed' | 'resolved' | 'dismissed',
                        )
                      }
                      className="w-full sm:w-auto px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                    >
                      <option value="pending" disabled>
                        pending
                      </option>
                      <option value="reviewed">reviewed</option>
                      <option value="resolved">resolved</option>
                      <option value="dismissed">dismissed</option>
                    </select>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'taxonomy' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
          <div className="space-y-4">
            <h1 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Catégories & Secteurs' : 'Categories & Industries'}
            </h1>
            <form
              onSubmit={handleAddCategory}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
            >
              <input
                value={catFr}
                onChange={(e) => setCatFr(e.target.value)}
                placeholder={lang === 'fr' ? 'Nom (FR) *' : 'Name (FR) *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <input
                value={catEn}
                onChange={(e) => setCatEn(e.target.value)}
                placeholder={lang === 'fr' ? 'Nom (EN) *' : 'Name (EN) *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
              >
                {t.common.add}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {categories.map((c) => (
                <div key={c.categoryId} className="p-4 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-[#0F172A]">{c.nameFr}</div>
                    <div className="text-xs text-slate-700">{c.nameEn}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminDeleteCategory(c.categoryId);
                      setCategories((prev) => prev.filter((x) => x.categoryId !== c.categoryId));
                    }}
                    className="p-2 text-slate-600 hover:text-red-600"
                    aria-label="Delete category"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Référentiel des compétences' : 'Skills Taxonomy'}
            </h2>
            <form
              onSubmit={handleAddSkill}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
            >
              <input
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder={lang === 'fr' ? 'Compétence *' : 'Skill name *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <input
                value={skillCategory}
                onChange={(e) => setSkillCategory(e.target.value)}
                placeholder={lang === 'fr' ? 'Catégorie associée *' : 'Category *'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                required
              />
              <button
                type="submit"
                className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
              >
                {t.common.add}
              </button>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {skills.map((s) => (
                <div key={s.skillId} className="p-4 flex items-center justify-between">
                  <div className="font-semibold text-sm text-[#0F172A]">{s.name}</div>
                  <div className="text-xs text-slate-700">{s.category}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="space-y-4">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
            {lang === 'fr' ? 'Journal d’audit immuable' : 'Immutable Audit Logs'}
          </h1>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Date' : 'Date'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Action' : 'Action'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Cible' : 'Target'}</th>
                  <th className="py-3 px-4 whitespace-nowrap">{lang === 'fr' ? 'Résumé' : 'Summary'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 px-4 text-slate-700">
                      {t.common.noData}
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.logId}>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap tabular-nums">
                        {formatFirestoreDate(log.createdAt, lang)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#142B4A] whitespace-nowrap">{log.action}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {log.targetType} / {log.targetId}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800 min-w-[220px]">{log.summary}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
