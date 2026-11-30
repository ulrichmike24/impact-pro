import type {
  Company,
  JobApplication,
  JobListing,
  NotificationItem,
  PortfolioProject,
  PublicProfile,
  ServiceOffering,
  VerificationRequest,
} from '../types/domain';

export const CATALOG_SYSTEM_UID = 'alliancepro_catalog_seed';

export const STARTER_PROFILE_IDS = new Set([
  'prof_marie_kengne',
  'prof_jean_mbarga',
  'prof_nadia_lefebvre',
]);

export const STARTER_COMPANY_IDS = new Set([
  'comp_horizontech',
  'comp_veritas_btp',
]);

export const STARTER_PROJECT_IDS = new Set([
  'proj_corebank_analytics',
  'proj_campus_solaire',
]);

export const STARTER_SERVICE_IDS = new Set([
  'srv_cloud_audit',
  'srv_ifrs_advisory',
]);

export const STARTER_JOB_IDS = new Set([
  'job_java_yaounde',
  'job_ingenieur_bim_douala',
]);

function toTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (value instanceof Date) return value.getTime();
  return 0;
}

export function filterPersonalProfiles(profiles: PublicProfile[], uid: string): PublicProfile[] {
  return profiles
    .filter((p) => p.ownerUid === uid && !STARTER_PROFILE_IDS.has(p.profileId))
    .sort((a, b) => toTimestampMillis(b.updatedAt || b.createdAt) - toTimestampMillis(a.updatedAt || a.createdAt));
}

export function filterPersonalCompanies(companies: Company[], uid: string): Company[] {
  return companies
    .filter((c) => c.ownerUid === uid && !STARTER_COMPANY_IDS.has(c.companyId))
    .sort((a, b) => toTimestampMillis(b.updatedAt || b.createdAt) - toTimestampMillis(a.updatedAt || a.createdAt));
}

export function filterPersonalProjects(projects: PortfolioProject[], uid: string): PortfolioProject[] {
  return projects.filter((p) => p.ownerUid === uid && !STARTER_PROJECT_IDS.has(p.projectId));
}

export function filterPersonalServices(services: ServiceOffering[], uid: string): ServiceOffering[] {
  return services.filter((s) => s.ownerUid === uid && !STARTER_SERVICE_IDS.has(s.serviceId));
}

export function filterPersonalJobs(jobs: JobListing[], uid: string): JobListing[] {
  return jobs.filter((j) => j.ownerUid === uid && !STARTER_JOB_IDS.has(j.jobId));
}

export function filterPersonalVerificationRequests(
  requests: VerificationRequest[],
  uid: string,
): VerificationRequest[] {
  return requests.filter(
    (req) =>
      req.ownerUid === uid &&
      !STARTER_PROFILE_IDS.has(req.targetId) &&
      !STARTER_COMPANY_IDS.has(req.targetId),
  );
}

export function filterCompanyApplicationsForOwner(
  applications: JobApplication[],
  ownerUid: string,
): JobApplication[] {
  return applications.filter(
    (app) =>
      app.companyOwnerUid === ownerUid &&
      !STARTER_JOB_IDS.has(app.jobId) &&
      !STARTER_COMPANY_IDS.has(app.companyId),
  );
}

export function filterOwnerNotifications(notifications: NotificationItem[], uid: string): NotificationItem[] {
  return notifications.filter((n) => n.recipientUid === uid);
}
