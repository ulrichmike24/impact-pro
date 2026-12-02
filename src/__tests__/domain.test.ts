import { describe, it, expect } from 'vitest';
import {
  profileSchema,
  companySchema,
  jobSchema,
  applicationSchema,
  projectSchema,
  serviceSchema,
} from '../schemas/validation';
import {
  calculateProfileCompletion,
  sanitizeExternalUrl,
  slugify,
  getInitials,
} from '../utils/helpers';
import { getDictionary, BOOTSTRAP_ADMIN_EMAIL } from '../utils/i18n';
import { evaluateProfileVerificationEligibility } from '../utils/verification';
import {
  filterPersonalProfiles,
  filterPersonalCompanies,
  filterPersonalProjects,
  filterPersonalServices,
  filterPersonalJobs,
} from '../utils/starterCatalogIds';
import {
  getPrimaryAccountSpace,
  getPrimaryDashboardPath,
  isPathInSpace,
} from '../utils/accountRouting';
import { hashAdminPassphrase, verifyAdminPassphrase } from '../utils/adminCrypto';
import { evaluatePasswordStrength } from '../services/auth/jwtAuthService';
import { validateStrongPassword } from '../../server/authCrypto';
import { normalizeSearchText, rankGlobalSearch } from '../services/search/globalSearchService';

describe('AlliancePro Validation & Domain Helpers', () => {
  it('validates profile schema and rejects invalid fields', () => {
    const valid = profileSchema.safeParse({
      displayName: 'Marie-Claire Kengne',
      headline: 'Architecte Cloud & Java',
      country: 'Cameroun',
      city: 'Yaoundé',
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
    });
    expect(valid.success).toBe(true);

    const invalid = profileSchema.safeParse({
      displayName: 'M',
      headline: '',
      country: 'C',
      city: 'Y',
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
    });
    expect(invalid.success).toBe(false);
  });

  it('rejects unsafe javascript: or data: URLs in projects and applications', () => {
    expect(sanitizeExternalUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeExternalUrl('data:text/html,<script>')).toBeUndefined();
    expect(sanitizeExternalUrl('https://alliancepro.example.com')).toBe('https://alliancepro.example.com');

    const badProject = projectSchema.safeParse({
      title: 'Plateforme Test',
      description: 'Description détaillée du projet.',
      externalUrl: 'javascript:alert(1)',
      technologies: ['TypeScript'],
      skillsUsed: ['Cloud'],
    });
    expect(badProject.success).toBe(false);

    const badApp = applicationSchema.safeParse({
      coverLetter: 'Je souhaite postuler à cette offre stratégique.',
      cvUrl: 'javascript:void(0)',
    });
    expect(badApp.success).toBe(false);
  });

  it('validates company, job, and service schemas', () => {
    expect(
      companySchema.safeParse({
        name: 'HorizonTech Afrique',
        industry: 'Ingénierie Logicielle',
        country: 'Cameroun',
        city: 'Yaoundé',
        website: 'https://horizontech.example.com',
        visibility: 'public',
        status: 'published',
      }).success,
    ).toBe(true);

    expect(
      jobSchema.safeParse({
        companyId: 'comp_horizontech',
        title: 'Ingénieur Java Senior',
        description: 'Conception et sécurisation de services distribués haute disponibilité.',
        requiredSkills: ['Java', 'Cloud'],
        country: 'Cameroun',
        city: 'Yaoundé',
        workMode: 'hybrid',
        employmentType: 'full_time',
        positionsCount: 2,
        status: 'published',
      }).success,
    ).toBe(true);

    expect(
      serviceSchema.safeParse({
        providerName: 'Nadia Lefebvre',
        title: 'Audit Financier IFRS',
        category: 'Finance',
        description: 'Accompagnement stratégique et modélisation financière pour PME.',
      }).success,
    ).toBe(true);
  });

  it('calculates profile completion score deterministically up to 100', () => {
    const emptyScore = calculateProfileCompletion({});
    expect(emptyScore).toBe(0);

    const fullScore = calculateProfileCompletion(
      {
        displayName: 'Jean-Luc Mbarga',
        headline: 'Directeur Technique',
        biography: 'Ingénieur génie civil avec 14 ans d’expérience internationale.',
        country: 'Cameroun',
        city: 'Douala',
        profession: 'Ingénieur',
        industry: 'BTP',
        availability: 'immediate',
        preferredEmploymentType: 'partnership',
        skillsList: ['BIM'],
      },
      { skills: 2, experiences: 1, educations: 1, projects: 1 },
    );
    expect(fullScore).toBe(100);
  });

  it('normalizes slugs and initials properly', () => {
    expect(slugify('Énergie & Réseau — Yaoundé!')).toBe('energie-reseau-yaounde');
    expect(getInitials('Marie-Claire Kengne')).toBe('MK');
  });

  it('loads bilingual dictionaries with French default and preserves admin email', () => {
    const fr = getDictionary('fr');
    const en = getDictionary('en');
    expect(fr.nav.professionals).toBe('Professionnels');
    expect(en.nav.professionals).toBe('Professionals');
    expect(BOOTSTRAP_ADMIN_EMAIL).toBe('ngassaulrich17@gmail.com');
  });

  it('evaluates automated profile verification eligibility accurately', () => {
    const incomplete = evaluateProfileVerificationEligibility({
      profile: {
        displayName: 'Test User',
        headline: 'Dev',
        country: 'Cameroun',
        city: 'Yaoundé',
        visibility: 'private',
        status: 'draft',
        skillsList: ['TypeScript'],
      },
      isEmailVerified: true,
      skillsCount: 1,
      experiencesCount: 0,
      educationsCount: 0,
      projectsCount: 0,
    });
    expect(incomplete.eligible).toBe(false);
    expect(incomplete.passedCount).toBeLessThan(incomplete.totalCount);

    const complete = evaluateProfileVerificationEligibility({
      profile: {
        displayName: 'Marie-Claire Kengne',
        headline: 'Architecte Logiciel Senior & Cloud',
        biography:
          'Architecte systèmes distribués avec plus de 8 ans d’expérience dans les plateformes cloud et financières.',
        profession: 'Architecte Logiciel',
        industry: 'Ingénierie Logicielle & Cloud',
        country: 'Cameroun',
        city: 'Yaoundé',
        availability: 'immediate',
        preferredEmploymentType: 'full_time',
        visibility: 'public',
        status: 'published',
        skillsList: ['Java', 'TypeScript', 'Cloud Architecture'],
      },
      isEmailVerified: true,
      skillsCount: 3,
      experiencesCount: 1,
      educationsCount: 1,
      projectsCount: 0,
    });
    expect(complete.eligible).toBe(true);
    expect(complete.computedScore).toBeGreaterThanOrEqual(70);
    expect(complete.passedCount).toBe(complete.totalCount);
  });

  it('isolates personal dashboard entities from seeded starter catalog and other users', () => {
    const myUid = 'user_ulrich_123';
    const otherUid = 'user_other_456';

    const personalProfiles = filterPersonalProfiles(
      [
        {
          profileId: 'prof_marie_kengne',
          ownerUid: myUid,
          slug: 'marie-kengne',
          displayName: 'Marie-Claire Kengne',
          headline: 'Architecte',
          profileTypes: ['professional'],
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: true,
          completionScore: 96,
          viewsCount: 10,
        },
        {
          profileId: 'prof_other_user',
          ownerUid: otherUid,
          slug: 'other-user',
          displayName: 'Other User',
          headline: 'Designer',
          profileTypes: ['professional'],
          country: 'France',
          city: 'Paris',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: false,
          completionScore: 50,
          viewsCount: 0,
        },
        {
          profileId: 'prof_my_real_profile',
          ownerUid: myUid,
          slug: 'ulrich-ngassa',
          displayName: 'Ulrich Ngassa',
          headline: 'Ingénieur Full-Stack',
          profileTypes: ['professional'],
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          contactVisibility: 'private',
          portfolioVisibility: 'public',
          availabilityVisibility: 'public',
          status: 'published',
          verified: false,
          completionScore: 80,
          viewsCount: 2,
        },
      ],
      myUid,
    );
    expect(personalProfiles.map((p) => p.profileId)).toEqual(['prof_my_real_profile']);

    const personalCompanies = filterPersonalCompanies(
      [
        {
          companyId: 'comp_horizontech',
          ownerUid: myUid,
          name: 'HorizonTech Afrique',
          slug: 'horizontech',
          industry: 'Tech',
          country: 'Cameroun',
          city: 'Yaoundé',
          visibility: 'public',
          status: 'published',
          verified: true,
          viewsCount: 100,
        },
        {
          companyId: 'comp_my_startup',
          ownerUid: myUid,
          name: 'My Real Startup',
          slug: 'my-real-startup',
          industry: 'Tech',
          country: 'Cameroun',
          city: 'Douala',
          visibility: 'public',
          status: 'published',
          verified: false,
          viewsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalCompanies.map((c) => c.companyId)).toEqual(['comp_my_startup']);

    const personalProjects = filterPersonalProjects(
      [
        {
          projectId: 'proj_corebank_analytics',
          ownerUid: myUid,
          title: 'Seed Project',
          description: 'Seeded project description',
          technologies: ['Java'],
          skillsUsed: ['Java'],
          visibility: 'public',
          status: 'published',
          viewsCount: 10,
        },
        {
          projectId: 'proj_mine',
          ownerUid: myUid,
          title: 'Personal Project',
          description: 'My own project description',
          technologies: ['React'],
          skillsUsed: ['TypeScript'],
          visibility: 'public',
          status: 'published',
          viewsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalProjects.map((p) => p.projectId)).toEqual(['proj_mine']);

    const personalServices = filterPersonalServices(
      [
        {
          serviceId: 'srv_cloud_audit',
          ownerUid: myUid,
          providerName: 'Marie',
          title: 'Seed Service',
          category: 'Tech',
          description: 'Seeded service description',
          visibility: 'public',
          status: 'published',
        },
        {
          serviceId: 'srv_mine',
          ownerUid: myUid,
          providerName: 'Ulrich',
          title: 'My Service',
          category: 'Tech',
          description: 'Personal service description',
          visibility: 'public',
          status: 'published',
        },
      ],
      myUid,
    );
    expect(personalServices.map((s) => s.serviceId)).toEqual(['srv_mine']);

    const personalJobs = filterPersonalJobs(
      [
        {
          jobId: 'job_java_yaounde',
          companyId: 'comp_horizontech',
          ownerUid: myUid,
          companyName: 'HorizonTech Afrique',
          title: 'Seed Job',
          description: 'Seeded job listing description for testing.',
          requiredSkills: ['Java'],
          country: 'Cameroun',
          city: 'Yaoundé',
          workMode: 'hybrid',
          employmentType: 'full_time',
          positionsCount: 1,
          status: 'published',
          viewsCount: 0,
          applicationsCount: 0,
        },
        {
          jobId: 'job_mine',
          companyId: 'comp_my_startup',
          ownerUid: myUid,
          companyName: 'My Real Startup',
          title: 'My Real Job',
          description: 'Personal job listing description for testing.',
          requiredSkills: ['React'],
          country: 'Cameroun',
          city: 'Douala',
          workMode: 'remote',
          employmentType: 'full_time',
          positionsCount: 1,
          status: 'published',
          viewsCount: 0,
          applicationsCount: 0,
        },
      ],
      myUid,
    );
    expect(personalJobs.map((j) => j.jobId)).toEqual(['job_mine']);
  });

  it('maps each user account strictly to its isolated primary dashboard space', () => {
    expect(getPrimaryAccountSpace(undefined)).toBe('professional');
    expect(getPrimaryAccountSpace(['professional', 'church_member'])).toBe('professional');
    expect(getPrimaryAccountSpace(['entrepreneur'])).toBe('entrepreneur');
    expect(getPrimaryAccountSpace(['company'])).toBe('company');

    expect(getPrimaryDashboardPath(['professional'])).toBe('/dashboard');
    expect(getPrimaryDashboardPath(['entrepreneur', 'church_member'])).toBe('/dashboard/entrepreneur');
    expect(getPrimaryDashboardPath(['company'])).toBe('/dashboard/company');

    expect(isPathInSpace('/dashboard/profile', 'professional')).toBe(true);
    expect(isPathInSpace('/dashboard/company', 'professional')).toBe(false);
    expect(isPathInSpace('/dashboard/entrepreneur/services', 'entrepreneur')).toBe(true);
    expect(isPathInSpace('/dashboard/services', 'entrepreneur')).toBe(false);
    expect(isPathInSpace('/dashboard/company/jobs', 'company')).toBe(true);
  });

  it('encrypts and verifies Super Admin credentials via PBKDF2-SHA256 with unique salts', async () => {
    const sealedA = await hashAdminPassphrase('SuperSecret#2026!');
    const sealedB = await hashAdminPassphrase('SuperSecret#2026!');

    expect(sealedA.accessAlgorithm).toBe('PBKDF2-SHA256');
    expect(sealedA.accessIterations).toBeGreaterThanOrEqual(100_000);
    expect(sealedA.accessSalt).not.toBe(sealedB.accessSalt);
    expect(sealedA.accessHash).not.toBe(sealedB.accessHash);

    await expect(
      verifyAdminPassphrase(
        'SuperSecret#2026!',
        sealedA.accessSalt,
        sealedA.accessHash,
        sealedA.accessIterations,
      ),
    ).resolves.toBe(true);

    await expect(
      verifyAdminPassphrase(
        'WrongPassword123',
        sealedA.accessSalt,
        sealedA.accessHash,
        sealedA.accessIterations,
      ),
    ).resolves.toBe(false);
  });

  it('enforces consistent strong password rules between frontend and backend', () => {
    expect(validateStrongPassword('weak').valid).toBe(false);
    expect(validateStrongPassword('OnlyLettersHere').valid).toBe(false);
    expect(validateStrongPassword('NoSpecialChar123').valid).toBe(false);
    expect(validateStrongPassword('StrongPass#2026').valid).toBe(true);
    expect(evaluatePasswordStrength('StrongPass#2026').valid).toBe(true);
    expect(evaluatePasswordStrength('Short#1').valid).toBe(false);
  });

  it('normalizes diacritics and ranks global search matches across professionals, companies, and jobs', () => {
    expect(normalizeSearchText('  Énergie & Réseau — Yaoundé  ')).toBe('energie & reseau — yaounde');

    const dataset = {
      profiles: [
        {
          profileId: 'prof_1',
          ownerUid: 'u1',
          slug: 'marie-claire-kengne',
          displayName: 'Marie-Claire Kengne',
          headline: 'Architecte Cloud & Java',
          profileTypes: ['professional' as const],
          country: 'Cameroun',
          city: 'Yaoundé',
          profession: 'Architecte Logiciel',
          industry: 'Cloud',
          skillsList: ['Java', 'Kubernetes'],
          visibility: 'public' as const,
          contactVisibility: 'private' as const,
          portfolioVisibility: 'public' as const,
          availabilityVisibility: 'public' as const,
          status: 'published' as const,
          verified: true,
          completionScore: 95,
          viewsCount: 120,
        },
        {
          profileId: 'prof_2',
          ownerUid: 'u2',
          slug: 'paul-biya-dev',
          displayName: 'Paul Mbarga',
          headline: 'Designer UI/UX',
          profileTypes: ['entrepreneur' as const],
          country: 'France',
          city: 'Lyon',
          skillsList: ['Figma'],
          visibility: 'public' as const,
          contactVisibility: 'private' as const,
          portfolioVisibility: 'public' as const,
          availabilityVisibility: 'public' as const,
          status: 'published' as const,
          verified: false,
          completionScore: 80,
          viewsCount: 20,
        },
      ],
      companies: [
        {
          companyId: 'comp_1',
          ownerUid: 'u1',
          name: 'HorizonTech Yaoundé',
          slug: 'horizontech-yaounde',
          industry: 'Ingénierie Java & Cloud',
          country: 'Cameroun',
          city: 'Yaoundé',
          description: 'Cabinet de développement Java.',
          visibility: 'public' as const,
          status: 'published' as const,
          verified: true,
          viewsCount: 80,
        },
      ],
      jobs: [
        {
          jobId: 'job_1',
          companyId: 'comp_1',
          ownerUid: 'u1',
          companyName: 'HorizonTech Yaoundé',
          title: 'Ingénieur Java Senior',
          description: 'Poste basé à Yaoundé pour architecture microservices.',
          requiredSkills: ['Java', 'Spring Boot'],
          country: 'Cameroun',
          city: 'Yaoundé',
          workMode: 'hybrid' as const,
          employmentType: 'full_time' as const,
          positionsCount: 2,
          status: 'published' as const,
          viewsCount: 40,
          applicationsCount: 3,
        },
      ],
    };

    // Short queries return empty results
    expect(rankGlobalSearch(dataset, 'J').totals).toEqual({
      professionals: 0,
      companies: 0,
      jobs: 0,
    });

    // Diacritic-free multi-token query matches across all 3 entity types
    const multi = rankGlobalSearch(dataset, 'Java Yaounde');
    expect(multi.professionals.map((p) => p.profileId)).toEqual(['prof_1']);
    expect(multi.companies.map((c) => c.companyId)).toEqual(['comp_1']);
    expect(multi.jobs.map((j) => j.jobId)).toEqual(['job_1']);
    expect(multi.totals).toEqual({ professionals: 1, companies: 1, jobs: 1 });

    // Single group match
    const figma = rankGlobalSearch(dataset, 'figma');
    expect(figma.professionals.map((p) => p.profileId)).toEqual(['prof_2']);
    expect(figma.companies).toHaveLength(0);
    expect(figma.jobs).toHaveLength(0);
  });
});
