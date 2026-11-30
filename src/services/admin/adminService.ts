import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  UserAccount,
  PublicProfile,
  Company,
  JobListing,
  PortfolioProject,
  CategoryItem,
  SkillTaxonomyItem,
  ModerationReport,
  VerificationRequest,
  AuditLog,
} from '../../types/domain';
import { generateId } from '../../utils/helpers';
import { CATALOG_SYSTEM_UID } from '../../utils/starterCatalogIds';
import { createNotification } from '../jobs/jobService';

export async function recordAuditLog(params: {
  actorUid: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
}): Promise<void> {
  const logId = generateId('audit');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      logId,
      actorUid: params.actorUid,
      action: params.action.slice(0, 120),
      targetType: params.targetType.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      summary: params.summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

export async function fetchAdminOverviewData() {
  try {
    const [usersSnap, profilesSnap, companiesSnap, jobsSnap, projectsSnap, reportsSnap, verifSnap, logsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'profiles'), limit(100))),
        getDocs(query(collection(db, 'companies'), limit(100))),
        getDocs(query(collection(db, 'jobs'), limit(100))),
        getDocs(query(collection(db, 'projects'), limit(100))),
        getDocs(query(collection(db, 'reports'), limit(100))),
        getDocs(query(collection(db, 'verificationRequests'), limit(100))),
        getDocs(query(collection(db, 'auditLogs'), limit(60))),
      ]);

    return {
      users: usersSnap.docs.map((d) => d.data() as UserAccount),
      profiles: profilesSnap.docs.map((d) => d.data() as PublicProfile),
      companies: companiesSnap.docs.map((d) => d.data() as Company),
      jobs: jobsSnap.docs.map((d) => d.data() as JobListing),
      projects: projectsSnap.docs.map((d) => d.data() as PortfolioProject),
      reports: reportsSnap.docs.map((d) => d.data() as ModerationReport),
      verificationRequests: verifSnap.docs.map((d) => d.data() as VerificationRequest),
      auditLogs: logsSnap.docs.map((d) => d.data() as AuditLog),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_overview');
  }
}

export async function adminSetAccountStatus(
  actorUid: string,
  targetUid: string,
  nextStatus: 'active' | 'suspended',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      accountStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: nextStatus === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
      targetType: 'user',
      targetId: targetUid,
      summary: `Statut du compte modifié en ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminModerateEntity(
  actorUid: string,
  collectionName: 'profiles' | 'companies' | 'jobs' | 'projects',
  targetId: string,
  nextStatus: 'published' | 'flagged' | 'suspended' | 'closed',
): Promise<void> {
  try {
    await updateDoc(doc(db, collectionName, targetId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: `MODERATE_${collectionName.toUpperCase()}`,
      targetType: collectionName,
      targetId,
      summary: `Statut modifié en ${nextStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${targetId}`);
  }
}

export async function adminReviewVerification(
  actorUid: string,
  req: VerificationRequest,
  decision: 'approved' | 'rejected',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'verificationRequests', req.requestId), {
      status: decision,
      reviewedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'approved') {
      const targetCol = req.targetType === 'profile' ? 'profiles' : 'companies';
      await updateDoc(doc(db, targetCol, req.targetId), {
        verified: true,
        updatedAt: serverTimestamp(),
      });
    }
    await createNotification({
      recipientUid: req.ownerUid,
      type: decision === 'approved' ? 'verification_approved' : 'verification_rejected',
      title: decision === 'approved' ? 'Vérification approuvée' : 'Vérification refusée',
      message:
        decision === 'approved'
          ? `Le badge vérifié a été activé pour ${req.targetName}.`
          : `Votre demande de vérification pour ${req.targetName} nécessite des informations complémentaires.`,
    });
    await recordAuditLog({
      actorUid,
      action: `VERIFICATION_${decision.toUpperCase()}`,
      targetType: req.targetType,
      targetId: req.targetId,
      summary: `${req.targetName} : ${decision}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `verificationRequests/${req.requestId}`);
  }
}

export async function adminResolveReport(
  actorUid: string,
  reportId: string,
  status: 'reviewed' | 'resolved' | 'dismissed',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'RESOLVE_REPORT',
      targetType: 'report',
      targetId: reportId,
      summary: `Signalement marqué ${status}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function fetchCategories(): Promise<CategoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'categories'), where('active', '==', true), limit(50)));
    return snap.docs.map((d) => d.data() as CategoryItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'categories');
  }
}

export async function fetchSkillTaxonomy(): Promise<SkillTaxonomyItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'skills'), where('active', '==', true), limit(100)));
    return snap.docs.map((d) => d.data() as SkillTaxonomyItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'skills');
  }
}

export async function adminCreateCategory(actorUid: string, nameFr: string, nameEn: string): Promise<void> {
  const categoryId = generateId('cat');
  const slug = nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      categoryId,
      nameFr: nameFr.slice(0, 100),
      nameEn: nameEn.slice(0, 100),
      slug: slug.slice(0, 100),
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'CREATE_CATEGORY',
      targetType: 'category',
      targetId: categoryId,
      summary: `Catégorie ajoutée : ${nameFr} / ${nameEn}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `categories/${categoryId}`);
  }
}

export async function adminCreateSkillTaxonomy(actorUid: string, name: string, category: string): Promise<void> {
  const skillId = generateId('sk');
  try {
    await setDoc(doc(db, 'skills', skillId), {
      skillId,
      name: name.slice(0, 80),
      category: category.slice(0, 80),
      active: true,
      createdAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: 'CREATE_SKILL_TAXONOMY',
      targetType: 'skill',
      targetId: skillId,
      summary: `Compétence ajoutée : ${name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `skills/${skillId}`);
  }
}

export async function adminDeleteCategory(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function submitReport(params: {
  reporterUid: string;
  targetType: ModerationReport['targetType'];
  targetId: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const reportId = generateId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reportId,
      reporterUid: params.reporterUid,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.slice(0, 160),
      details: (params.details || '').slice(0, 1500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function submitContactMessage(params: {
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<void> {
  const messageId = generateId('msg');
  try {
    await setDoc(doc(db, 'contactMessages', messageId), {
      messageId,
      name: params.name.slice(0, 120),
      email: params.email.slice(0, 160),
      subject: params.subject.slice(0, 160),
      message: params.message.slice(0, 3000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contactMessages/${messageId}`);
  }
}

export async function adminSeedStarterCatalog(actorUid: string): Promise<void> {
  const categoriesSeed = [
    { id: 'cat_tech', fr: 'Ingénierie Logicielle & Cloud', en: 'Software & Cloud Engineering' },
    { id: 'cat_infra', fr: 'Génie Civil & Architecture', en: 'Civil Engineering & Architecture' },
    { id: 'cat_fin', fr: 'Finance, Audit & Stratégie', en: 'Finance, Audit & Strategy' },
    { id: 'cat_agro', fr: 'Agrobusiness & Énergie Durable', en: 'Agribusiness & Clean Energy' },
    { id: 'cat_design', fr: 'Design Produit & Communication', en: 'Product Design & Communications' },
  ];

  for (const c of categoriesSeed) {
    await setDoc(doc(db, 'categories', c.id), {
      categoryId: c.id,
      nameFr: c.fr,
      nameEn: c.en,
      slug: c.id.replace('cat_', ''),
      active: true,
      createdAt: serverTimestamp(),
    });
  }

  const skillsSeed = [
    { id: 'sk_java', name: 'Java', category: 'Ingénierie Logicielle & Cloud' },
    { id: 'sk_ts', name: 'TypeScript', category: 'Ingénierie Logicielle & Cloud' },
    { id: 'sk_cloud', name: 'Cloud Architecture', category: 'Ingénierie Logicielle & Cloud' },
    { id: 'sk_bim', name: 'BIM & Génie Civil', category: 'Génie Civil & Architecture' },
    { id: 'sk_ifrs', name: 'Audit Financier IFRS', category: 'Finance, Audit & Stratégie' },
    { id: 'sk_solar', name: 'Ingénierie Solaire', category: 'Agrobusiness & Énergie Durable' },
  ];

  for (const s of skillsSeed) {
    await setDoc(doc(db, 'skills', s.id), {
      skillId: s.id,
      name: s.name,
      category: s.category,
      active: true,
      createdAt: serverTimestamp(),
    });
  }

  const starterProfiles = [
    {
      profileId: 'prof_marie_kengne',
      ownerUid: CATALOG_SYSTEM_UID,
      slug: 'marie-kengne-architecte-cloud',
      displayName: 'Marie-Claire Kengne',
      photoUrl: '/src/assets/images/avatar_exec_marie_1796039473957.jpg',
      headline: 'Architecte Systèmes Distribués & Java / Cloud Lead',
      biography:
        'Plus de 8 ans d’expérience dans la conception de plateformes bancaires et de paiements mobiles résilientes en Afrique centrale et en Europe.',
      profileTypes: ['professional', 'church_member'],
      country: 'Cameroun',
      city: 'Yaoundé',
      profession: 'Architecte Logiciel Senior',
      industry: 'Ingénierie Logicielle & Cloud',
      categoryId: 'cat_tech',
      specialization: 'Java, Microservices & Cloud Sécurisé',
      experienceYears: 8,
      educationLevel: 'Master en Informatique',
      employmentStatus: 'En poste / Ouverte au conseil',
      availability: 'immediate',
      preferredEmploymentType: 'full_time',
      languages: ['Français', 'Anglais'],
      skillsList: ['Java', 'TypeScript', 'Cloud Architecture', 'Kubernetes'],
      servicesTags: ['Architecture Cloud', 'Audit Technique'],
      isChurchMember: true,
      churchCommunity: 'Assemblée Évangélique de Bastos',
      links: { linkedin: 'https://linkedin.com', github: 'https://github.com' },
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
      status: 'published',
      verified: true,
      completionScore: 96,
      viewsCount: 412,
    },
    {
      profileId: 'prof_jean_mbarga',
      ownerUid: CATALOG_SYSTEM_UID,
      slug: 'jean-luc-mbarga-ingenieur-btp',
      displayName: 'Jean-Luc Mbarga',
      photoUrl: '/src/assets/images/avatar_exec_jean_1796039473818.jpg',
      headline: 'Fondateur & Directeur Technique — Infrastructures Durables',
      biography:
        'Entrepreneur et ingénieur en génie civil spécialisé dans les bâtiments commerciaux à haute efficacité énergétique et la maîtrise d’ouvrage.',
      profileTypes: ['entrepreneur', 'professional'],
      country: 'Cameroun',
      city: 'Douala',
      profession: 'Ingénieur Génie Civil & Entrepreneur',
      industry: 'Génie Civil & Architecture',
      categoryId: 'cat_infra',
      specialization: 'Structures durables & BIM',
      experienceYears: 14,
      educationLevel: 'Diplôme d’Ingénieur',
      employmentStatus: 'Dirigeant d’entreprise',
      availability: 'open_to_offers',
      preferredEmploymentType: 'partnership',
      languages: ['Français', 'Anglais'],
      skillsList: ['BIM & Génie Civil', 'Gestion de Projet', 'Ingénierie Solaire'],
      servicesTags: ['Maîtrise d’œuvre', 'Études structurelles'],
      isChurchMember: false,
      churchCommunity: '',
      links: { website: 'https://impactconnect.example.com' },
      visibility: 'public',
      contactVisibility: 'public',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
      publicEmail: 'contact@mbarga-infra.example',
      status: 'published',
      verified: true,
      completionScore: 94,
      viewsCount: 328,
    },
    {
      profileId: 'prof_nadia_lefebvre',
      ownerUid: CATALOG_SYSTEM_UID,
      slug: 'nadia-lefebvre-conseil-finance',
      displayName: 'Nadia Lefebvre',
      photoUrl: '/src/assets/images/avatar_exec_nadia_1796039473982.jpg',
      headline: 'Directrice Conseil Financier & Structuration PME',
      biography:
        'Accompagnement stratégique des PME et organisations communautaires dans la gouvernance financière, les normes IFRS et la levée de fonds.',
      profileTypes: ['entrepreneur', 'church_member'],
      country: 'France',
      city: 'Lyon',
      profession: 'Consultante Finance & Stratégie',
      industry: 'Finance, Audit & Stratégie',
      categoryId: 'cat_fin',
      specialization: 'Audit IFRS & Levée de fonds',
      experienceYears: 11,
      educationLevel: 'MBA Finance',
      employmentStatus: 'Indépendante',
      availability: 'within_1_month',
      preferredEmploymentType: 'freelance',
      languages: ['Français', 'Anglais'],
      skillsList: ['Audit Financier IFRS', 'Modélisation Financière'],
      servicesTags: ['Audit Financier', 'Plan d’affaires'],
      isChurchMember: true,
      churchCommunity: 'Réseau Éthique & Entreprise Lyon',
      links: { linkedin: 'https://linkedin.com' },
      visibility: 'public',
      contactVisibility: 'private',
      portfolioVisibility: 'public',
      availabilityVisibility: 'public',
      status: 'published',
      verified: true,
      completionScore: 92,
      viewsCount: 274,
    },
  ];

  for (const p of starterProfiles) {
    await setDoc(doc(db, 'profiles', p.profileId), {
      ...p,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterCompanies = [
    {
      companyId: 'comp_horizontech',
      ownerUid: CATALOG_SYSTEM_UID,
      name: 'HorizonTech Afrique',
      slug: 'horizontech-afrique',
      industry: 'Ingénierie Logicielle & Cloud',
      size: '50-200 collaborateurs',
      country: 'Cameroun',
      city: 'Yaoundé',
      description:
        'Société d’ingénierie concevant des solutions de paiement, de télémédecine et d’infrastructure cloud souveraine pour les entreprises en croissance.',
      website: 'https://horizontech.example.com',
      publicEmail: 'recrutement@horizontech.example.com',
      visibility: 'public',
      status: 'published',
      verified: true,
      viewsCount: 540,
    },
    {
      companyId: 'comp_veritas_btp',
      ownerUid: CATALOG_SYSTEM_UID,
      name: 'Veritas Éco-Construction',
      slug: 'veritas-eco-construction',
      industry: 'Génie Civil & Architecture',
      size: '20-50 collaborateurs',
      country: 'Cameroun',
      city: 'Douala',
      description:
        'Bureau d’études et entreprise générale dédiée aux campus tertiaires, bâtiments solaires et ouvrages durables.',
      website: 'https://veritas-btp.example.com',
      publicEmail: 'projets@veritas-btp.example.com',
      visibility: 'public',
      status: 'published',
      verified: true,
      viewsCount: 315,
    },
  ];

  for (const co of starterCompanies) {
    await setDoc(doc(db, 'companies', co.companyId), {
      ...co,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const membershipId = `${co.companyId}_${CATALOG_SYSTEM_UID}`;
    await setDoc(doc(db, 'companyMembers', membershipId), {
      membershipId,
      companyId: co.companyId,
      companyOwnerUid: CATALOG_SYSTEM_UID,
      uid: CATALOG_SYSTEM_UID,
      role: 'OWNER',
      status: 'active',
      displayName: 'Catalogue Impact Connect',
      email: 'catalog@impactconnect.local',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterProjects = [
    {
      projectId: 'proj_corebank_analytics',
      ownerUid: CATALOG_SYSTEM_UID,
      profileId: 'prof_marie_kengne',
      title: 'Plateforme d’Analytique Trésorerie Multi-Devises',
      description:
        'Architecture et déploiement d’un tableau de bord financier temps réel traitant plus de 180 000 transactions quotidiennes avec traçabilité complète.',
      imageUrls: ['/src/assets/images/project_fintech_platform_1796039475348.jpg'],
      externalUrl: 'https://impactconnect.example.com/projects/treasury',
      technologies: ['Java 21', 'TypeScript', 'Cloud Run', 'Firestore'],
      skillsUsed: ['Java', 'Cloud Architecture'],
      clientName: 'Banque Régionale de Développement',
      contribution: 'Lead Architecte Backend & Sécurité JWT',
      startDate: '2025-02',
      endDate: '2026-01',
      visibility: 'public',
      status: 'published',
      viewsCount: 289,
    },
    {
      projectId: 'proj_campus_solaire',
      ownerUid: CATALOG_SYSTEM_UID,
      profileId: 'prof_jean_mbarga',
      companyId: 'comp_veritas_btp',
      title: 'Campus d’Innovation Bois & Verre Autonome',
      description:
        'Conception bioclimatique et pilotage de chantier d’un ensemble de bureaux de 4 200 m² alimenté à 75 % par énergie photovoltaïque.',
      imageUrls: ['/src/assets/images/project_sustainable_hub_1796039476520.jpg'],
      externalUrl: 'https://impactconnect.example.com/projects/campus',
      technologies: ['BIM Revit', 'Solaire Hybride', 'Acier-Bois'],
      skillsUsed: ['BIM & Génie Civil', 'Ingénierie Solaire'],
      clientName: 'Parc Technologique du Littoral',
      contribution: 'Directeur de Projet & Coordination Technique',
      startDate: '2024-09',
      endDate: '2026-03',
      visibility: 'public',
      status: 'published',
      viewsCount: 241,
    },
  ];

  for (const pr of starterProjects) {
    await setDoc(doc(db, 'projects', pr.projectId), {
      ...pr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterServices = [
    {
      serviceId: 'srv_cloud_audit',
      ownerUid: CATALOG_SYSTEM_UID,
      profileId: 'prof_marie_kengne',
      providerName: 'Marie-Claire Kengne',
      title: 'Audit d’Architecture Cloud & Sécurité Applicative',
      category: 'Ingénierie Logicielle & Cloud',
      description:
        'Revue complète de sécurité JWT, règles d’accès, performance base de données et plan de mise en conformité pour systèmes critiques.',
      pricingModel: 'Forfait dès 1 500 €',
      country: 'Cameroun',
      city: 'Yaoundé',
      visibility: 'public',
      status: 'published',
    },
    {
      serviceId: 'srv_ifrs_advisory',
      ownerUid: CATALOG_SYSTEM_UID,
      profileId: 'prof_nadia_lefebvre',
      providerName: 'Nadia Lefebvre',
      title: 'Structuration Financière & Préparation Levée de Fonds',
      category: 'Finance, Audit & Stratégie',
      description:
        'Modélisation financière sur 5 ans, gouvernance budgétaire et dossier investisseur pour PME et projets à impact.',
      pricingModel: 'Mission mensuelle',
      country: 'France',
      city: 'Lyon',
      visibility: 'public',
      status: 'published',
    },
  ];

  for (const sv of starterServices) {
    await setDoc(doc(db, 'services', sv.serviceId), {
      ...sv,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterJobs = [
    {
      jobId: 'job_java_yaounde',
      companyId: 'comp_horizontech',
      ownerUid: CATALOG_SYSTEM_UID,
      companyName: 'HorizonTech Afrique',
      title: 'Développeur Java / Cloud Senior (H/F)',
      description:
        'Rejoignez l’équipe plateforme d’HorizonTech à Yaoundé pour concevoir des API financières haute disponibilité et accompagner nos clients bancaires.',
      responsibilities:
        'Concevoir des microservices robustes, encadrer les revues de code et sécuriser les flux d’authentification.',
      requirements: 'Minimum 2 ans d’expérience Java en production, maîtrise Cloud & SQL/NoSQL, français courant.',
      requiredSkills: ['Java', 'Cloud Architecture', 'TypeScript'],
      country: 'Cameroun',
      city: 'Yaoundé',
      workMode: 'hybrid',
      employmentType: 'full_time',
      salaryRange: '1 800 000 – 2 600 000 FCFA / mois',
      deadline: '2026-12-31',
      positionsCount: 2,
      status: 'published',
      viewsCount: 184,
      applicationsCount: 0,
    },
    {
      jobId: 'job_ingenieur_bim_douala',
      companyId: 'comp_veritas_btp',
      ownerUid: CATALOG_SYSTEM_UID,
      companyName: 'Veritas Éco-Construction',
      title: 'Ingénieur Structure & Coordination BIM',
      description:
        'Pilotage des maquettes numériques et suivi structurel pour nos chantiers tertiaires durables à Douala et en Afrique centrale.',
      responsibilities: 'Modélisation BIM, vérification des calculs de structure, coordination des sous-traitants.',
      requirements: 'Diplôme d’ingénieur génie civil, 3 ans d’expérience sur ouvrages tertiaires.',
      requiredSkills: ['BIM & Génie Civil', 'Ingénierie Solaire'],
      country: 'Cameroun',
      city: 'Douala',
      workMode: 'onsite',
      employmentType: 'full_time',
      salaryRange: '1 400 000 – 2 100 000 FCFA / mois',
      deadline: '2026-12-20',
      positionsCount: 1,
      status: 'published',
      viewsCount: 129,
      applicationsCount: 0,
    },
  ];

  for (const jb of starterJobs) {
    await setDoc(doc(db, 'jobs', jb.jobId), {
      ...jb,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await recordAuditLog({
    actorUid,
    action: 'SEED_STARTER_CATALOG',
    targetType: 'platform',
    targetId: 'catalog',
    summary: 'Initialisation du catalogue de référence (catégories, compétences, profils, entreprises, projets, services, offres).',
  });
}
