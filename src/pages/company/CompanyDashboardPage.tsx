import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  Building2,
  Briefcase,
  FileText,
  Users,
  Plus,
  Trash2,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  fetchMyCompanies,
  saveCompany,
  fetchCompanyMembers,
  addCompanyMember,
  removeCompanyMember,
  submitVerificationRequest,
  fetchMyVerificationRequests,
} from '../../services/companies/companyService';
import {
  fetchCompanyJobs,
  saveJobListing,
  deleteJobListing,
  fetchCompanyApplications,
  updateApplicationStatus,
} from '../../services/jobs/jobService';
import { companySchema, jobSchema } from '../../schemas/validation';
import type {
  Company,
  CompanyMember,
  CompanyRole,
  JobListing,
  JobApplication,
  ApplicationStatus,
  VerificationRequest,
} from '../../types/domain';
import { generateId, slugify, formatFirestoreDate, sanitizeExternalUrl } from '../../utils/helpers';

type CompanyFormValues = {
  name: string;
  industry: string;
  size?: string;
  country: string;
  city: string;
  description?: string;
  website?: string;
  publicEmail?: string;
  visibility: 'public' | 'private';
  status: 'draft' | 'published';
};
type JobFormInput = {
  companyId: string;
  title: string;
  description: string;
  responsibilities?: string;
  requirements?: string;
  skillsText: string;
  country: string;
  city: string;
  workMode: 'remote' | 'hybrid' | 'onsite';
  employmentType: 'full_time' | 'part_time' | 'freelance' | 'contract' | 'internship';
  salaryRange?: string;
  deadline?: string;
  positionsCount: number;
  status: 'draft' | 'published' | 'closed';
};

export const CompanyDashboardPage: React.FC<{
  section: 'overview' | 'manage' | 'team' | 'jobs' | 'new_job' | 'applications';
}> = ({ section }) => {
  const { firebaseUser, userAccount } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();

  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [isCreatingNewCompany, setIsCreatingNewCompany] = useState(false);
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Team member form state
  const [memberUid, setMemberUid] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<CompanyRole>('RECRUITER');
  const [addingMember, setAddingMember] = useState(false);

  const selectedCompany = companies.find((c) => c.companyId === selectedCompanyId) || companies[0] || null;

  const companyForm = useForm<CompanyFormValues>({
    defaultValues: {
      name: '',
      industry: '',
      size: '',
      country: '',
      city: '',
      description: '',
      website: '',
      publicEmail: '',
      visibility: 'public',
      status: 'published',
    },
  });

  const jobForm = useForm<JobFormInput>({
    defaultValues: {
      companyId: '',
      title: '',
      description: '',
      responsibilities: '',
      requirements: '',
      skillsText: '',
      country: '',
      city: '',
      workMode: 'hybrid',
      employmentType: 'full_time',
      salaryRange: '',
      deadline: '',
      positionsCount: 1,
      status: 'published',
    },
  });

  const loadData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [comps, myJobs, myApps, myVerifs] = await Promise.all([
        fetchMyCompanies(firebaseUser.uid),
        fetchCompanyJobs(firebaseUser.uid),
        fetchCompanyApplications(firebaseUser.uid),
        fetchMyVerificationRequests(firebaseUser.uid),
      ]);
      setCompanies(comps);
      setJobs(myJobs);
      setApplications(myApps);
      setVerifications(myVerifs);

      if (comps.length > 0) {
        const activeId = selectedCompanyId && comps.some((c) => c.companyId === selectedCompanyId)
          ? selectedCompanyId
          : comps[0].companyId;
        setSelectedCompanyId(activeId);
        jobForm.setValue('companyId', activeId);
        const activeComp = comps.find((c) => c.companyId === activeId)!;
        if (!isCreatingNewCompany) {
          companyForm.reset({
            name: activeComp.name,
            industry: activeComp.industry,
            size: activeComp.size || '',
            country: activeComp.country,
            city: activeComp.city,
            description: activeComp.description || '',
            website: activeComp.website || '',
            publicEmail: activeComp.publicEmail || '',
            visibility: activeComp.visibility,
            status: activeComp.status === 'flagged' || activeComp.status === 'suspended' ? 'draft' : activeComp.status,
          });
        }
        const compMembers = await fetchCompanyMembers(activeId, firebaseUser.uid);
        setMembers(compMembers);
      } else {
        setIsCreatingNewCompany(true);
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, selectedCompanyId, isCreatingNewCompany]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!firebaseUser || !selectedCompanyId || isCreatingNewCompany) return;
    const comp = companies.find((c) => c.companyId === selectedCompanyId);
    if (comp) {
      companyForm.reset({
        name: comp.name,
        industry: comp.industry,
        size: comp.size || '',
        country: comp.country,
        city: comp.city,
        description: comp.description || '',
        website: comp.website || '',
        publicEmail: comp.publicEmail || '',
        visibility: comp.visibility,
        status: comp.status === 'flagged' || comp.status === 'suspended' ? 'draft' : comp.status,
      });
      fetchCompanyMembers(comp.companyId, firebaseUser.uid).then(setMembers);
    }
  }, [selectedCompanyId, isCreatingNewCompany, companies, firebaseUser]);

  const onSaveCompany = async (values: CompanyFormValues) => {
    if (!firebaseUser) return;
    setFeedback(null);
    const parsed = companySchema.safeParse(values);
    if (!parsed.success) {
      setFeedback({
        type: 'error',
        text: parsed.error.issues[0]?.message || 'Invalid company details.',
      });
      return;
    }
    try {
      const targetId = isCreatingNewCompany || !selectedCompany ? generateId('comp') : selectedCompany.companyId;
      const ownerName = userAccount
        ? `${userAccount.firstName} ${userAccount.lastName}`.trim()
        : firebaseUser.displayName || '';
      await saveCompany(
        targetId,
        {
          ownerUid: firebaseUser.uid,
          name: parsed.data.name.trim(),
          slug: slugify(parsed.data.name),
          industry: parsed.data.industry.trim(),
          size: parsed.data.size?.trim() || '',
          country: parsed.data.country.trim(),
          city: parsed.data.city.trim(),
          description: parsed.data.description?.trim() || '',
          website: parsed.data.website?.trim() || '',
          publicEmail: parsed.data.publicEmail?.trim() || '',
          visibility: parsed.data.visibility,
          status: parsed.data.status,
        },
        isCreatingNewCompany || !selectedCompany,
        ownerName,
        firebaseUser.email || '',
      );
      setIsCreatingNewCompany(false);
      setSelectedCompanyId(targetId);
      setFeedback({
        type: 'success',
        text: lang === 'fr' ? 'Profil entreprise enregistré avec succès.' : 'Company profile saved.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save company.',
      });
    }
  };

  const handleRequestVerification = async () => {
    if (!firebaseUser || !selectedCompany) return;
    setFeedback(null);
    try {
      await submitVerificationRequest({
        ownerUid: firebaseUser.uid,
        targetType: 'company',
        targetId: selectedCompany.companyId,
        targetName: selectedCompany.name,
        notes: lang === 'fr' ? 'Demande de badge vérifié entreprise.' : 'Company verified badge request.',
      });
      setFeedback({
        type: 'success',
        text: lang === 'fr' ? 'Demande de vérification transmise.' : 'Verification request submitted.',
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Verification request failed.',
      });
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedCompany) return;
    const cleanUid = memberUid.trim();
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanUid)) {
      setFeedback({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Veuillez saisir un identifiant utilisateur (UID) valide.'
            : 'Please enter a valid user UID.',
      });
      return;
    }
    setAddingMember(true);
    setFeedback(null);
    try {
      await addCompanyMember({
        companyId: selectedCompany.companyId,
        companyOwnerUid: firebaseUser.uid,
        uid: cleanUid,
        role: memberRole,
        displayName: memberName.trim(),
        email: memberEmail.trim(),
      });
      setMemberUid('');
      setMemberName('');
      setMemberEmail('');
      setFeedback({
        type: 'success',
        text: lang === 'fr' ? 'Membre ajouté à l’équipe.' : 'Team member added.',
      });
      const updated = await fetchCompanyMembers(selectedCompany.companyId, firebaseUser.uid);
      setMembers(updated);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to add member.',
      });
    } finally {
      setAddingMember(false);
    }
  };

  const handleRemoveMember = async (m: CompanyMember) => {
    if (m.role === 'OWNER') return;
    await removeCompanyMember(m.membershipId);
    setMembers((prev) => prev.filter((item) => item.membershipId !== m.membershipId));
  };

  const onCreateJob = async (values: JobFormInput) => {
    if (!firebaseUser) return;
    setFeedback(null);
    const comp = companies.find((c) => c.companyId === values.companyId) || selectedCompany;
    if (!comp) {
      setFeedback({
        type: 'error',
        text:
          lang === 'fr'
            ? 'Créez d’abord un profil entreprise avant de publier une offre.'
            : 'Please create a company profile first.',
      });
      return;
    }
    const skillsArr = values.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25);

    const parsed = jobSchema.safeParse({
      companyId: comp.companyId,
      title: values.title,
      description: values.description,
      responsibilities: values.responsibilities || '',
      requirements: values.requirements || '',
      requiredSkills: skillsArr,
      country: values.country,
      city: values.city,
      workMode: values.workMode,
      employmentType: values.employmentType,
      salaryRange: values.salaryRange || '',
      deadline: values.deadline || '',
      positionsCount: Number(values.positionsCount) || 1,
      status: values.status,
    });

    if (!parsed.success) {
      setFeedback({
        type: 'error',
        text: parsed.error.issues[0]?.message || 'Invalid job form inputs.',
      });
      return;
    }

    try {
      const jobId = generateId('job');
      await saveJobListing(
        jobId,
        {
          companyId: comp.companyId,
          ownerUid: firebaseUser.uid,
          companyName: comp.name,
          title: parsed.data.title,
          description: parsed.data.description,
          responsibilities: parsed.data.responsibilities || '',
          requirements: parsed.data.requirements || '',
          requiredSkills: parsed.data.requiredSkills,
          country: parsed.data.country,
          city: parsed.data.city,
          workMode: parsed.data.workMode,
          employmentType: parsed.data.employmentType,
          salaryRange: parsed.data.salaryRange || '',
          deadline: parsed.data.deadline || '',
          positionsCount: parsed.data.positionsCount,
          status: parsed.data.status,
        },
        true,
      );
      jobForm.reset();
      setFeedback({
        type: 'success',
        text: lang === 'fr' ? 'Offre d’emploi enregistrée.' : 'Job listing saved.',
      });
      await loadData();
      navigate('/dashboard/company/jobs');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save job.',
      });
    }
  };

  const handleToggleJobStatus = async (job: JobListing, nextStatus: 'published' | 'draft' | 'closed') => {
    await saveJobListing(
      job.jobId,
      {
        companyId: job.companyId,
        ownerUid: job.ownerUid,
        companyName: job.companyName,
        title: job.title,
        description: job.description,
        responsibilities: job.responsibilities,
        requirements: job.requirements,
        requiredSkills: job.requiredSkills,
        country: job.country,
        city: job.city,
        workMode: job.workMode,
        employmentType: job.employmentType,
        salaryRange: job.salaryRange,
        deadline: job.deadline,
        positionsCount: job.positionsCount,
        status: nextStatus,
      },
      false,
    );
    setJobs((prev) => prev.map((j) => (j.jobId === job.jobId ? { ...j, status: nextStatus } : j)));
  };

  const handleDeleteJob = async (jobId: string) => {
    await deleteJobListing(jobId);
    setJobs((prev) => prev.filter((j) => j.jobId !== jobId));
  };

  const handleApplicationDecision = async (app: JobApplication, nextStatus: ApplicationStatus) => {
    await updateApplicationStatus(app, nextStatus);
    setApplications((prev) =>
      prev.map((a) => (a.applicationId === app.applicationId ? { ...a, status: nextStatus } : a)),
    );
  };

  if (loading) return <div className="text-sm text-slate-700 font-medium">{t.common.loading}</div>;

  const hasPendingCompanyVerif = selectedCompany
    ? verifications.some((v) => v.targetId === selectedCompany.companyId && v.status === 'pending')
    : false;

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
              <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
                {t.dashboard.companySpace}
              </h1>
              <p className="text-sm text-slate-700 mt-0.5">
                {lang === 'fr'
                  ? 'Pilotez vos organisations, membres autorisés, offres d’emploi et recrutements.'
                  : 'Manage your company profiles, authorized recruiters, job listings, and candidates.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/dashboard/company/manage"
                className="flex-1 sm:flex-none text-center px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-[#142B4A] rounded-lg hover:bg-slate-50"
              >
                {t.dashboard.companyProfile}
              </Link>
              <Link
                to="/dashboard/company/jobs/new"
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
              >
                <Plus className="w-3.5 h-3.5" />
                {t.dashboard.publishJob}
              </Link>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Entreprises gérées' : 'Managed companies'}</span>
                <Building2 className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {companies.length}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{lang === 'fr' ? 'Offres publiées' : 'Published jobs'}</span>
                <Briefcase className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {jobs.filter((j) => j.status === 'published').length}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.dashboard.companyApps}</span>
                <FileText className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {applications.length}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{t.dashboard.teamMembers}</span>
                <Users className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              </div>
              <div className="text-2xl font-display font-bold text-[#142B4A] mt-2 tabular-nums">
                {members.length}
              </div>
            </div>
          </div>

          {selectedCompany ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-bold text-lg text-[#142B4A]">{selectedCompany.name}</h2>
                  {selectedCompany.verified && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <ShieldCheck className="w-4 h-4" />
                      {t.common.verified}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-700 mt-1">
                  {selectedCompany.industry} · {selectedCompany.city}, {selectedCompany.country}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/company/${selectedCompany.companyId}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {t.directories.viewCompany}
                </Link>
                {!selectedCompany.verified && !hasPendingCompanyVerif && (
                  <button
                    type="button"
                    onClick={handleRequestVerification}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#D4A64A] text-[#142B4A] rounded-lg hover:opacity-95"
                  >
                    {lang === 'fr' ? 'Demander la vérification' : 'Request verification'}
                  </button>
                )}
                {hasPendingCompanyVerif && (
                  <span className="text-xs text-amber-800 font-semibold">
                    {lang === 'fr' ? 'Vérification en attente' : 'Verification pending'}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 text-center space-y-3">
              <h2 className="font-display font-semibold text-base text-[#142B4A]">
                {lang === 'fr' ? 'Aucune entreprise enregistrée' : 'No company registered yet'}
              </h2>
              <p className="text-sm text-slate-700 max-w-md mx-auto">
                {lang === 'fr'
                  ? 'Créez la fiche officielle de votre entreprise ou organisation pour publier des offres et constituer votre équipe.'
                  : 'Create your official company or organization profile to publish jobs and manage your team.'}
              </p>
              <Link
                to="/dashboard/company/manage"
                className="inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
              >
                {lang === 'fr' ? 'Créer une entreprise' : 'Create company'}
              </Link>
            </div>
          )}
        </div>
      )}

      {section === 'manage' && (
        <div className="max-w-3xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {t.dashboard.companyProfile}
            </h1>
            <div className="flex items-center gap-2">
              {companies.length > 0 && (
                <select
                  value={isCreatingNewCompany ? '__new__' : selectedCompany?.companyId || ''}
                  onChange={(e) => {
                    if (e.target.value === '__new__') {
                      setIsCreatingNewCompany(true);
                      companyForm.reset({
                        name: '',
                        industry: '',
                        size: '',
                        country: '',
                        city: '',
                        description: '',
                        website: '',
                        publicEmail: '',
                        visibility: 'public',
                        status: 'published',
                      });
                    } else {
                      setIsCreatingNewCompany(false);
                      setSelectedCompanyId(e.target.value);
                    }
                  }}
                  className="w-full sm:w-auto px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                >
                  {companies.map((c) => (
                    <option key={c.companyId} value={c.companyId}>
                      {c.name}
                    </option>
                  ))}
                  <option value="__new__">
                    + {lang === 'fr' ? 'Nouvelle entreprise' : 'New company'}
                  </option>
                </select>
              )}
            </div>
          </div>

          <form
            onSubmit={companyForm.handleSubmit(onSaveCompany)}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Nom de l’entreprise *' : 'Company name *'}
                </label>
                <input
                  {...companyForm.register('name')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
                {companyForm.formState.errors.name && (
                  <p className="text-xs text-red-600 mt-1">{companyForm.formState.errors.name.message}</p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.directories.industry} *
                </label>
                <input
                  {...companyForm.register('industry')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.directories.country} *
                </label>
                <input
                  {...companyForm.register('country')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.directories.city} *
                </label>
                <input
                  {...companyForm.register('city')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Taille' : 'Company size'}
                </label>
                <input
                  {...companyForm.register('size')}
                  placeholder={lang === 'fr' ? 'ex. 10-50 collaborateurs' : 'e.g. 10-50 employees'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Description & activités' : 'Description & activities'}
              </label>
              <textarea
                rows={4}
                {...companyForm.register('description')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Site web (https://...)' : 'Website (https://...)'}
                </label>
                <input
                  {...companyForm.register('website')}
                  placeholder="https://"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'E-mail public de contact' : 'Public contact email'}
                </label>
                <input
                  {...companyForm.register('publicEmail')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Visibilité' : 'Visibility'}
                </label>
                <select
                  {...companyForm.register('visibility')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                >
                  <option value="public">{t.common.public}</option>
                  <option value="private">{t.common.private}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {t.common.status}
                </label>
                <select
                  {...companyForm.register('status')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                >
                  <option value="published">{t.status.published}</option>
                  <option value="draft">{t.status.draft}</option>
                </select>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={companyForm.formState.isSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66] disabled:opacity-60"
              >
                {t.common.save}
              </button>
            </div>
          </form>
        </div>
      )}

      {section === 'team' && (
        <div className="max-w-4xl space-y-6">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.teamMembers}</h1>
          {!selectedCompany ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 text-sm text-slate-700">
              {lang === 'fr'
                ? 'Créez d’abord une entreprise pour gérer ses membres.'
                : 'Create a company profile first to manage team members.'}
            </div>
          ) : (
            <>
              <form
                onSubmit={handleAddMember}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4"
              >
                <div className="text-sm font-semibold text-[#142B4A]">
                  {lang === 'fr' ? `Ajouter un membre à ${selectedCompany.name}` : `Add member to ${selectedCompany.name}`}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    value={memberUid}
                    onChange={(e) => setMemberUid(e.target.value)}
                    placeholder={lang === 'fr' ? 'UID utilisateur *' : 'User UID *'}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                    required
                  />
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder={lang === 'fr' ? 'Nom complet' : 'Display name'}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                  <input
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    placeholder={t.auth.email}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as CompanyRole)}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="RECRUITER">RECRUITER</option>
                    <option value="MEMBER">MEMBER</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={addingMember}
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
                >
                  {t.common.add}
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
                {members.map((m) => (
                  <div key={m.membershipId} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#0F172A] truncate">
                        {m.displayName || m.uid}
                      </div>
                      <div className="text-xs text-slate-700 break-all">
                        {m.role} · {m.status} {m.email ? `· ${m.email}` : ''}
                      </div>
                    </div>
                    {m.role !== 'OWNER' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m)}
                        className="p-2 text-slate-600 hover:text-red-600 shrink-0"
                        aria-label="Remove member"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {section === 'new_job' && (
        <div className="max-w-3xl space-y-6">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.publishJob}</h1>
          {companies.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
              <p className="text-sm text-slate-700">
                {lang === 'fr'
                  ? 'Vous devez d’abord créer un profil entreprise pour publier des offres.'
                  : 'You must create a company profile before publishing job listings.'}
              </p>
              <Link
                to="/dashboard/company/manage"
                className="inline-flex items-center justify-center px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
              >
                {t.dashboard.companyProfile}
              </Link>
            </div>
          ) : (
            <form
              onSubmit={jobForm.handleSubmit(onCreateJob)}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Entreprise *' : 'Company *'}
                  </label>
                  <select
                    {...jobForm.register('companyId')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    {companies.map((c) => (
                      <option key={c.companyId} value={c.companyId}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Intitulé du poste *' : 'Job title *'}
                  </label>
                  <input
                    {...jobForm.register('title')}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Description détaillée *' : 'Job description *'}
                </label>
                <textarea
                  rows={4}
                  {...jobForm.register('description')}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Responsabilités' : 'Responsibilities'}
                  </label>
                  <textarea
                    rows={3}
                    {...jobForm.register('responsibilities')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Prérequis' : 'Requirements'}
                  </label>
                  <textarea
                    rows={3}
                    {...jobForm.register('requirements')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">
                  {lang === 'fr' ? 'Compétences requises (séparées par virgules)' : 'Required skills (comma-separated)'}
                </label>
                <input
                  {...jobForm.register('skillsText')}
                  placeholder="Java, TypeScript, Cloud Architecture"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {t.directories.country} *
                  </label>
                  <input
                    {...jobForm.register('country')}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {t.directories.city} *
                  </label>
                  <input
                    {...jobForm.register('city')}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {t.directories.workMode}
                  </label>
                  <select
                    {...jobForm.register('workMode')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="hybrid">{t.status.hybrid}</option>
                    <option value="remote">{t.status.remote}</option>
                    <option value="onsite">{t.status.onsite}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {t.directories.employmentType}
                  </label>
                  <select
                    {...jobForm.register('employmentType')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="full_time">{t.status.full_time}</option>
                    <option value="part_time">{t.status.part_time}</option>
                    <option value="freelance">{t.status.freelance}</option>
                    <option value="contract">{t.status.contract}</option>
                    <option value="internship">{t.status.internship}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Rémunération indicative' : 'Salary range'}
                  </label>
                  <input
                    {...jobForm.register('salaryRange')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Date limite' : 'Deadline'}
                  </label>
                  <input
                    type="date"
                    {...jobForm.register('deadline')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {lang === 'fr' ? 'Postes' : 'Positions'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    {...jobForm.register('positionsCount')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    {t.common.status}
                  </label>
                  <select
                    {...jobForm.register('status')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                  >
                    <option value="published">{t.status.published}</option>
                    <option value="draft">{t.status.draft}</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
                >
                  {t.dashboard.publishJob}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {section === 'jobs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.manageJobs}</h1>
            <Link
              to="/dashboard/company/jobs/new"
              className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg hover:bg-[#1e3d66]"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.dashboard.publishJob}
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {jobs.length === 0 ? (
              <div className="p-6 sm:p-8 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              jobs.map((job) => (
                <div key={job.jobId} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold text-[#1D4ED8]">{job.companyName}</div>
                    <div className="font-semibold text-base text-[#0F172A]">{job.title}</div>
                    <div className="text-xs text-slate-700 mt-1">
                      {job.city}, {job.country} · {t.status[job.workMode]} · {t.status[job.employmentType]} ·{' '}
                      <strong className="text-[#0F172A]">{t.status[job.status]}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={job.status}
                      onChange={(e) =>
                        handleToggleJobStatus(job, e.target.value as 'published' | 'draft' | 'closed')
                      }
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                      disabled={job.status === 'flagged'}
                    >
                      <option value="published">{t.status.published}</option>
                      <option value="draft">{t.status.draft}</option>
                      <option value="closed">{t.status.closed}</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeleteJob(job.jobId)}
                      className="p-2 text-slate-600 hover:text-red-600"
                      aria-label="Delete job"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'applications' && (
        <div className="space-y-6">
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">{t.dashboard.companyApps}</h1>
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-200">
            {applications.length === 0 ? (
              <div className="p-6 sm:p-8 text-sm text-slate-700">{t.common.noData}</div>
            ) : (
              applications.map((app) => {
                const isFinal = ['accepted', 'rejected', 'withdrawn'].includes(app.status);
                const safeCv = sanitizeExternalUrl(app.cvUrl);
                return (
                  <div key={app.applicationId} className="p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-[#1D4ED8]">
                          {app.jobTitle} · {app.companyName}
                        </div>
                        <div className="font-semibold text-base text-[#0F172A] mt-0.5">
                          <Link to={`/profile/${app.profileId}`} className="hover:underline">
                            {app.applicantName}
                          </Link>
                        </div>
                        <div className="text-xs text-slate-700 mt-1">
                          {t.common.status} : <strong className="text-[#0F172A]">{t.status[app.status]}</strong> ·{' '}
                          {formatFirestoreDate(app.createdAt, lang)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {safeCv && (
                          <a
                            href={safeCv}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50"
                          >
                            CV
                          </a>
                        )}
                        {!isFinal && (
                          <select
                            value={app.status}
                            onChange={(e) =>
                              handleApplicationDecision(app, e.target.value as ApplicationStatus)
                            }
                            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0F172A]"
                          >
                            <option value="received" disabled>
                              {t.status.received}
                            </option>
                            <option value="under_review">{t.status.under_review}</option>
                            <option value="shortlisted">{t.status.shortlisted}</option>
                            <option value="interview">{t.status.interview}</option>
                            <option value="accepted">{t.status.accepted}</option>
                            <option value="rejected">{t.status.rejected}</option>
                          </select>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-800 bg-[#F8FAFC] p-3.5 rounded-lg border border-slate-200 whitespace-pre-line">
                      {app.coverLetter}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
