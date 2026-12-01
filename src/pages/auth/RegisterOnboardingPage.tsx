import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, Copy, KeyRound, Lock, Plus, ShieldCheck, Smartphone, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { evaluatePasswordStrength } from '../../services/auth/jwtAuthService';
import {
  fetchMyProfiles,
  saveProfile,
  upsertProfileSkill,
  upsertExperience,
  upsertEducation,
  upsertCertification,
  savePortfolioProject,
  uploadProfileAvatar,
  uploadProjectImage,
} from '../../services/profiles/profileService';
import { saveCompany } from '../../services/companies/companyService';
import type {
  AvailabilityType,
  EmploymentType,
  LanguageCode,
  ProfileLinks,
  ProfileType,
  SkillLevel,
  VisibilityLevel,
} from '../../types/domain';
import { calculateProfileCompletion, generateId, slugify } from '../../utils/helpers';
import { getPrimaryDashboardPath } from '../../utils/accountRouting';
import { SafeImage } from '../../components/common/SafeImage';

interface DraftSkill {
  name: string;
  category: string;
  level: SkillLevel;
  years: number;
}

interface DraftExp {
  companyName: string;
  jobTitle: string;
  employmentType: string;
  startDate: string;
  endDate: string;
  currentPosition: boolean;
  responsibilities: string;
  achievements: string;
}

interface DraftEdu {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate: string;
}

interface DraftCert {
  name: string;
  issuer: string;
  issueDate: string;
  credentialUrl: string;
}

interface DraftProject {
  title: string;
  description: string;
  imageUrl: string;
  externalUrl: string;
  technologies: string;
  skillsUsed: string;
  clientName: string;
  contribution: string;
  startDate: string;
  endDate: string;
}

export const RegisterOnboardingPage: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    jwtUser,
    isEmailVerified,
    registerJwtAccount,
    verifyJwt2FASetup,
    linkGoogleToCurrentJwt,
    updateOnboardingProgress,
  } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();

  const [step, setStep] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingProjImg, setUploadingProjImg] = useState(false);
  const [photoUploadError, setPhotoUploadError] = useState('');
  const [projUploadError, setProjUploadError] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const hydratedProfileUidRef = useRef<string | null>(null);
  const hydratedAccountUidRef = useRef<string | null>(null);

  // Step 1: Account creation + 2FA + Google linking
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [setupToken, setSetupToken] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [manualKey, setManualKey] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoverySaved, setRecoverySaved] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [totpCode, setTotpCode] = useState('');

  // Step 2
  const [profileTypes, setProfileTypes] = useState<ProfileType[]>(['professional']);
  const [isChurchMember, setIsChurchMember] = useState(false);
  const [churchCommunity, setChurchCommunity] = useState('');
  const [companyNameDraft, setCompanyNameDraft] = useState('');

  // Step 3
  const [displayName, setDisplayName] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [country, setCountry] = useState('Cameroun');
  const [city, setCity] = useState('Yaoundé');
  const [headline, setHeadline] = useState('');
  const [biography, setBiography] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>('fr');

  // Step 4
  const [profession, setProfession] = useState('');
  const [industry, setIndustry] = useState('Ingénierie Logicielle & Cloud');
  const [specialization, setSpecialization] = useState('');
  const [experienceYears, setExperienceYears] = useState<number>(2);
  const [educationLevel, setEducationLevel] = useState('Master');
  const [employmentStatus, setEmploymentStatus] = useState('En recherche active');
  const [availability, setAvailability] = useState<AvailabilityType>('immediate');
  const [preferredEmploymentType, setPreferredEmploymentType] = useState<EmploymentType>('full_time');
  const [languagesText, setLanguagesText] = useState('Français, Anglais');

  // Step 5: Skills
  const [skills, setSkills] = useState<DraftSkill[]>([]);
  const [skillInput, setSkillInput] = useState<DraftSkill>({
    name: '',
    category: 'Ingénierie',
    level: 'intermediate',
    years: 2,
  });

  // Step 6: Experiences
  const [experiences, setExperiences] = useState<DraftExp[]>([]);
  const [expInput, setExpInput] = useState<DraftExp>({
    companyName: '',
    jobTitle: '',
    employmentType: 'full_time',
    startDate: '2023-01',
    endDate: '',
    currentPosition: true,
    responsibilities: '',
    achievements: '',
  });

  // Step 7: Education & Certifications
  const [educations, setEducations] = useState<DraftEdu[]>([]);
  const [eduInput, setEduInput] = useState<DraftEdu>({
    institution: '',
    degree: '',
    fieldOfStudy: '',
    startDate: '2018-09',
    endDate: '2022-06',
  });
  const [certifications, setCertifications] = useState<DraftCert[]>([]);
  const [certInput, setCertInput] = useState<DraftCert>({
    name: '',
    issuer: '',
    issueDate: '2025-05',
    credentialUrl: '',
  });

  // Step 8: Portfolio
  const [projects, setProjects] = useState<DraftProject[]>([]);
  const [projInput, setProjInput] = useState<DraftProject>({
    title: '',
    description: '',
    imageUrl: '',
    externalUrl: '',
    technologies: '',
    skillsUsed: '',
    clientName: '',
    contribution: '',
    startDate: '',
    endDate: '',
  });

  // Step 9: Links
  const [links, setLinks] = useState<ProfileLinks>({});

  // Step 10: Visibility
  const [visibility, setVisibility] = useState<VisibilityLevel>('public');
  const [contactVisibility, setContactVisibility] = useState<VisibilityLevel>('private');
  const [portfolioVisibility, setPortfolioVisibility] = useState<VisibilityLevel>('public');
  const [availabilityVisibility, setAvailabilityVisibility] = useState<VisibilityLevel>('public');
  const [publicEmail, setPublicEmail] = useState('');
  const [publicPhone, setPublicPhone] = useState('');
  const [publishNow, setPublishNow] = useState(true);

  // Hydrate account metadata once when userAccount arrives
  useEffect(() => {
    if (!firebaseUser) {
      hydratedAccountUidRef.current = null;
      return;
    }
    if (!isEmailVerified || !userAccount) return;
    if (hydratedAccountUidRef.current === firebaseUser.uid) return;
    hydratedAccountUidRef.current = firebaseUser.uid;

    setDisplayName((prev) => prev || `${userAccount.firstName} ${userAccount.lastName}`.trim());
    if (userAccount.profileTypes?.length) {
      setProfileTypes(userAccount.profileTypes);
    }
    setStep((prev) => (prev <= 2 && userAccount.onboardingStep > 1 ? Math.min(10, userAccount.onboardingStep) : prev));
  }, [firebaseUser, isEmailVerified, userAccount]);

  // Resume saved profile draft once per signed-in & verified user so step updates don't overwrite active edits
  useEffect(() => {
    if (!firebaseUser) {
      hydratedProfileUidRef.current = null;
      return;
    }
    if (!isEmailVerified) {
      return;
    }
    if (hydratedProfileUidRef.current === firebaseUser.uid) {
      return;
    }
    hydratedProfileUidRef.current = firebaseUser.uid;

    const resume = async () => {
      if (firebaseUser.displayName) {
        setDisplayName((prev) => prev || firebaseUser.displayName || '');
      }
      const existing = await fetchMyProfiles(firebaseUser.uid);
      if (existing[0]) {
        const p = existing[0];
        setActiveProfileId(p.profileId);
        setDisplayName(p.displayName);
        setPhotoUrl(p.photoUrl || '');
        setCountry(p.country);
        setCity(p.city);
        setHeadline(p.headline);
        setBiography(p.biography || '');
        setProfession(p.profession || '');
        setIndustry(p.industry || '');
        setSpecialization(p.specialization || '');
        setExperienceYears(p.experienceYears ?? 2);
        setEducationLevel(p.educationLevel || '');
        setEmploymentStatus(p.employmentStatus || '');
        if (p.availability) setAvailability(p.availability);
        if (p.preferredEmploymentType) setPreferredEmploymentType(p.preferredEmploymentType);
        if (p.languages?.length) setLanguagesText(p.languages.join(', '));
        setIsChurchMember(Boolean(p.isChurchMember));
        setChurchCommunity(p.churchCommunity || '');
        if (p.links) setLinks(p.links);
        setVisibility(p.visibility);
        setContactVisibility(p.contactVisibility);
        setPortfolioVisibility(p.portfolioVisibility);
        setAvailabilityVisibility(p.availabilityVisibility);
        setPublicEmail(p.publicEmail || '');
        setPublicPhone(p.publicPhone || '');
      }
      setStep((prev) => (prev === 1 ? 2 : prev));
    };
    void resume();
  }, [firebaseUser, isEmailVerified]);

  const selectPrimaryAccountType = (type: 'professional' | 'entrepreneur' | 'company') => {
    setProfileTypes((prev) => {
      const hasChurch = prev.includes('church_member') || isChurchMember;
      return hasChurch ? [type, 'church_member'] : [type];
    });
  };

  const toggleChurchAffiliation = () => {
    setIsChurchMember((prev) => {
      const next = !prev;
      setProfileTypes((curr) => {
        const primary = curr.find((t) => t !== 'church_member') || 'professional';
        return next ? [primary, 'church_member'] : [primary];
      });
      return next;
    });
  };

  const passwordStrength = evaluatePasswordStrength(regPassword);

  const mapRegError = (err: unknown): string => {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
    const msg = err instanceof Error ? err.message : '';
    if (code === 'auth/popup-closed-by-user') return t.auth.popupClosed;
    if (msg === 'EMAIL_ALREADY_EXISTS') {
      return lang === 'fr'
        ? 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous pour continuer.'
        : 'An account already exists with this email address. Please sign in instead.';
    }
    if (msg === 'WEAK_PASSWORD') {
      return lang === 'fr'
        ? 'Le mot de passe doit contenir au moins 10 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.'
        : 'Password must be at least 10 characters with uppercase, lowercase, digit, and special character.';
    }
    if (msg === 'INVALID_2FA_CODE') {
      return lang === 'fr'
        ? 'Code 2FA invalide. Vérifiez le code à 6 chiffres dans votre application d’authentification.'
        : 'Invalid 2FA code. Check the 6-digit code in your authenticator app.';
    }
    if (msg === 'INVALID_OR_EXPIRED_SETUP_TOKEN') {
      return lang === 'fr'
        ? 'La session de configuration 2FA a expiré. Veuillez recommencer.'
        : '2FA setup session expired. Please restart.';
    }
    if (msg === 'GOOGLE_ALREADY_LINKED_TO_OTHER') {
      return lang === 'fr'
        ? 'Ce compte Google est déjà associé à un autre utilisateur Impact Connect.'
        : 'This Google account is already linked to another Impact Connect user.';
    }
    if (msg === 'TOO_MANY_REQUESTS') return t.auth.tooManyRequests;
    return msg || (lang === 'fr' ? 'Erreur lors de l’inscription.' : 'Registration error.');
  };

  const handleCreateJwtAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!firstName.trim() || !lastName.trim() || !regEmail.trim()) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez renseigner votre prénom, votre nom et votre adresse e-mail.'
          : 'Please enter your first name, last name, and email address.',
      );
      return;
    }
    if (!passwordStrength.valid) {
      setErrorMsg(
        lang === 'fr'
          ? 'Le mot de passe ne respecte pas encore tous les critères de sécurité.'
          : 'Password does not meet all security requirements yet.',
      );
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg(
        lang === 'fr'
          ? 'Les deux mots de passe ne correspondent pas.'
          : 'Passwords do not match.',
      );
      return;
    }
    if (!termsAccepted) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez accepter les conditions d’utilisation pour créer votre compte.'
          : 'Please accept the terms of service to create your account.',
      );
      return;
    }

    setBusy(true);
    try {
      const res = await registerJwtAccount({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
        termsAccepted: true,
      });
      setSetupToken(res.setupToken);
      setQrCodeDataUrl(res.qrCodeDataUrl);
      setManualKey(res.manualKey);
      setRecoveryCodes(res.recoveryCodes);
      setDisplayName(`${res.user.firstName} ${res.user.lastName}`.trim());
    } catch (err) {
      setErrorMsg(mapRegError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm2FASetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!recoverySaved) {
      setErrorMsg(
        lang === 'fr'
          ? 'Confirmez que vous avez bien conservé vos codes de récupération.'
          : 'Confirm that you have safely saved your recovery codes.',
      );
      return;
    }
    setBusy(true);
    try {
      const user = await verifyJwt2FASetup({ setupToken, code: totpCode });
      setDisplayName(`${user.firstName} ${user.lastName}`.trim());
      setSetupToken('');
      setTotpCode('');
    } catch (err) {
      setErrorMsg(mapRegError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOnboarding = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      const res = await linkGoogleToCurrentJwt();
      setDisplayName((prev) => prev || `${res.jwtUser.firstName} ${res.jwtUser.lastName}`.trim());
      setStep(2);
    } catch (err) {
      setErrorMsg(mapRegError(err));
    } finally {
      setBusy(false);
    }
  };

  const persistProgressiveDraft = async (nextStep: number, complete = false) => {
    if (!firebaseUser || !isEmailVerified) return;
    const isNewProfile = !activeProfileId;
    const pid = activeProfileId || generateId('prof');

    const rawName = displayName.trim() || firebaseUser.displayName || 'Profil Impact Connect';
    const safeName = rawName.length >= 2 ? rawName.slice(0, 120) : `${rawName} Impact Connect`.trim();
    const rawHeadline = headline.trim() || profession.trim() || 'Professionnel Impact Connect';
    const safeHeadline = rawHeadline.length >= 2 ? rawHeadline.slice(0, 180) : 'Professionnel Impact Connect';
    const safeCountry = country.trim().length >= 2 ? country.trim().slice(0, 80) : 'Cameroun';
    const safeCity = city.trim().length >= 2 ? city.trim().slice(0, 80) : 'Yaoundé';
    const trimmedPhoto = photoUrl.trim();
    const safePhotoUrl =
      trimmedPhoto && /^https?:\/\//i.test(trimmedPhoto) && trimmedPhoto.length <= 500
        ? trimmedPhoto
        : '';

    const completionScore = calculateProfileCompletion(
      {
        displayName: safeName,
        headline: safeHeadline,
        biography,
        country: safeCountry,
        city: safeCity,
        profession,
        industry,
        availability,
        preferredEmploymentType,
        skillsList: skills.map((s) => s.name),
      },
      {
        skills: skills.length,
        experiences: experiences.length,
        educations: educations.length,
        projects: projects.length,
      },
    );

    const finalVisibility = complete ? visibility : 'private';
    const finalStatus = complete && publishNow && visibility === 'public' ? 'published' : 'draft';

    await Promise.all([
      saveProfile(
        pid,
        {
          ownerUid: firebaseUser.uid,
          slug: `${slugify(safeName) || 'profil'}-${pid.slice(-5)}`,
          displayName: safeName,
          photoUrl: safePhotoUrl,
          headline: safeHeadline,
          biography: biography.slice(0, 4000),
          profileTypes,
          country: safeCountry,
          city: safeCity,
          profession: profession.slice(0, 120),
          industry: industry.slice(0, 120),
          specialization: specialization.slice(0, 160),
          experienceYears: Number(experienceYears) || 0,
          educationLevel: educationLevel.slice(0, 80),
          employmentStatus: employmentStatus.slice(0, 80),
          availability,
          preferredEmploymentType,
          languages: languagesText
            .split(',')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 15),
          skillsList: skills.map((s) => s.name).slice(0, 40),
          servicesTags: [],
          isChurchMember: isChurchMember || profileTypes.includes('church_member'),
          churchCommunity: churchCommunity.slice(0, 160),
          links,
          visibility: finalVisibility,
          contactVisibility,
          portfolioVisibility,
          availabilityVisibility,
          publicEmail: contactVisibility === 'public' ? publicEmail.trim().slice(0, 160) : '',
          publicPhone: contactVisibility === 'public' ? publicPhone.trim().slice(0, 40) : '',
          status: finalStatus,
          completionScore,
        },
        isNewProfile,
      ),
      updateOnboardingProgress(nextStep, complete, profileTypes),
    ]);
    if (isNewProfile) setActiveProfileId(pid);
    return pid;
  };

  const handleNextStep = async () => {
    setErrorMsg('');
    if (step === 3 && photoUrl.trim() && !/^https?:\/\//i.test(photoUrl.trim())) {
      setErrorMsg(
        lang === 'fr'
          ? 'Le lien de la photo doit commencer par https:// ou http://.'
          : 'The photo URL must start with https:// or http://.',
      );
      return;
    }
    setBusy(true);
    try {
      const next = Math.min(10, step + 1);
      await persistProgressiveDraft(next, false);
      setStep(next);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de sauvegarde');
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    if (!firebaseUser || !isEmailVerified) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const pid = await persistProgressiveDraft(10, true);
      if (pid) {
        const subWrites: Array<Promise<unknown>> = [
          ...skills.map((sk) =>
            upsertProfileSkill(
              generateId('sk'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                name: sk.name,
                category: sk.category,
                level: sk.level,
                years: sk.years,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...experiences.map((ex) =>
            upsertExperience(
              generateId('exp'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                companyName: ex.companyName,
                jobTitle: ex.jobTitle,
                employmentType: ex.employmentType,
                startDate: ex.startDate,
                endDate: ex.currentPosition ? '' : ex.endDate,
                currentPosition: ex.currentPosition,
                responsibilities: ex.responsibilities,
                achievements: ex.achievements,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...educations.map((ed) =>
            upsertEducation(
              generateId('edu'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                institution: ed.institution,
                degree: ed.degree,
                fieldOfStudy: ed.fieldOfStudy,
                startDate: ed.startDate,
                endDate: ed.endDate,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...certifications.map((ct) =>
            upsertCertification(
              generateId('cert'),
              {
                profileId: pid,
                ownerUid: firebaseUser.uid,
                name: ct.name,
                issuer: ct.issuer,
                issueDate: ct.issueDate,
                credentialUrl: ct.credentialUrl,
                visibility: 'public',
              },
              true,
            ),
          ),
          ...projects.map((pr) =>
            savePortfolioProject(
              generateId('proj'),
              {
                ownerUid: firebaseUser.uid,
                profileId: pid,
                title: pr.title,
                description: pr.description,
                imageUrls: pr.imageUrl ? [pr.imageUrl] : [],
                externalUrl: pr.externalUrl,
                technologies: pr.technologies
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
                skillsUsed: pr.skillsUsed
                  .split(',')
                  .map((x) => x.trim())
                  .filter(Boolean),
                clientName: pr.clientName,
                contribution: pr.contribution,
                startDate: pr.startDate,
                endDate: pr.endDate,
                visibility: portfolioVisibility,
                status: publishNow ? 'published' : 'draft',
              },
              true,
            ),
          ),
        ];

        if (profileTypes.includes('company') && companyNameDraft.trim().length >= 2) {
          const cid = generateId('comp');
          subWrites.push(
            saveCompany(
              cid,
              {
                ownerUid: firebaseUser.uid,
                name: companyNameDraft.trim(),
                slug: `${slugify(companyNameDraft)}-${cid.slice(-4)}`,
                industry: industry || 'Services',
                country: country.trim().length >= 2 ? country.trim() : 'Cameroun',
                city: city.trim().length >= 2 ? city.trim() : 'Yaoundé',
                description: biography,
                visibility,
                status: publishNow ? 'published' : 'draft',
              },
              true,
              displayName,
              firebaseUser.email || '',
            ),
          );
        }

        await Promise.all(subWrites);
      }
      navigate(getPrimaryDashboardPath(profileTypes));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la finalisation');
    } finally {
      setBusy(false);
    }
  };

  const formatUploadError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'STORAGE_UNAVAILABLE' || msg.includes('storage/') || msg.includes('network') || msg.includes('retry-limit')) {
      return lang === 'fr'
        ? 'Le téléversement direct nécessite Firebase Cloud Storage (plan Blaze dans la console Firebase). Vous pouvez coller un lien https:// ci-dessous ou continuer sans photo.'
        : 'Direct file upload requires Firebase Cloud Storage (Blaze plan in Firebase Console). You can paste an https:// image URL below or continue without a photo.';
    }
    return msg || (lang === 'fr' ? 'Échec du téléversement.' : 'Upload failed.');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setPhotoUploadError('');
    setUploadingPhoto(true);
    try {
      const url = await uploadProfileAvatar(firebaseUser.uid, file);
      setPhotoUrl(url);
    } catch (err) {
      setPhotoUploadError(formatUploadError(err));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleProjectImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    setProjUploadError('');
    setUploadingProjImg(true);
    try {
      const url = await uploadProjectImage(firebaseUser.uid, 'draft_onboarding', file);
      setProjInput((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setProjUploadError(formatUploadError(err));
    } finally {
      setUploadingProjImg(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#142B4A]">
            {t.onboarding.title}
          </h1>
          <p className="text-sm text-slate-700 mt-1">{t.onboarding.resumeBanner}</p>
        </div>
        <div className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
          {t.onboarding.stepLabel} {step} {t.onboarding.of} 10
        </div>
      </div>

      {/* Stepper Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3">
        <div className="sm:hidden space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#142B4A]">
            <span>{step}. {t.onboarding.steps[step - 1]}</span>
            <span className="tabular-nums text-slate-700">{step}/10</span>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1D4ED8] transition-all duration-300"
              style={{ width: `${(step / 10) * 100}%` }}
            />
          </div>
        </div>
        <div className="overflow-x-auto pb-0.5">
          <div className="flex items-center justify-between gap-2 min-w-[680px]">
            {t.onboarding.steps.map((label, idx) => {
              const num = idx + 1;
              const active = step === num;
              const done = step > num;
              return (
                <button
                  key={label}
                  type="button"
                  disabled={!isEmailVerified && num > 1}
                  onClick={() => isEmailVerified && setStep(num)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#142B4A] text-white'
                      : done
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'text-slate-700 hover:bg-slate-100 disabled:opacity-50'
                  }`}
                >
                  <span className="tabular-nums">
                    {done ? <Check className="w-3.5 h-3.5" /> : `${num}.`}
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-8 space-y-6">
        {/* STEP 1: Strong Account Creation (Email + Password + 2FA JWT) then Google Link */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                  {t.auth.registerTitle}
                </h2>
                <p className="text-sm text-slate-700 mt-1">{t.auth.registerSubtitle}</p>
              </div>
            </div>

            {firebaseUser && isEmailVerified ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-sm font-medium text-emerald-900 break-all">
                  {lang === 'fr' ? 'Compte sécurisé & Google vérifié :' : 'Secured account & verified Google:'}{' '}
                  {jwtUser?.email || firebaseUser.email}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="w-full sm:w-auto px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
                >
                  {t.onboarding.saveContinue}
                </button>
              </div>
            ) : jwtUser ? (
              <div className="space-y-5">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-950 space-y-1.5">
                  <div className="font-semibold flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    {lang === 'fr'
                      ? 'Compte créé avec mot de passe chiffré, 2FA TOTP activée et session JWT signée.'
                      : 'Account created with encrypted password, active TOTP 2FA, and signed JWT session.'}
                  </div>
                  <p className="text-emerald-900">
                    {lang === 'fr'
                      ? `Identifiant : ${jwtUser.email}. Liez maintenant votre compte Google pour activer la sauvegarde de votre profil dans Cloud Firestore et passer à l’étape 2.`
                      : `Account: ${jwtUser.email}. Now link your Google account to unlock Cloud Firestore profile storage and continue to step 2.`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleOnboarding}
                  disabled={busy}
                  className="w-full py-3 px-4 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
                >
                  {busy ? t.common.loading : t.auth.googleBtn}
                </button>
              </div>
            ) : setupToken ? (
              <form onSubmit={handleConfirm2FASetup} className="space-y-5">
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs sm:text-sm text-blue-950 space-y-1">
                  <div className="font-semibold flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[#1D4ED8]" />
                    {lang === 'fr'
                      ? 'Activation obligatoire de la double authentification (2FA TOTP)'
                      : 'Mandatory Two-Factor Authentication (TOTP 2FA) Setup'}
                  </div>
                  <p>
                    {lang === 'fr'
                      ? 'Scannez ce QR code avec Google Authenticator, Authy ou Microsoft Authenticator, puis saisissez le code à 6 chiffres.'
                      : 'Scan this QR code with Google Authenticator, Authy, or Microsoft Authenticator, then enter the 6-digit code.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center gap-3">
                    {qrCodeDataUrl && (
                      <img
                        src={qrCodeDataUrl}
                        alt="QR Code 2FA"
                        className="w-44 h-44 rounded-lg border border-slate-200 bg-white p-1"
                      />
                    )}
                    <div className="w-full text-center space-y-1">
                      <div className="text-[11px] font-semibold text-slate-700">
                        {lang === 'fr' ? 'Clé secrète manuelle :' : 'Manual secret key:'}
                      </div>
                      <div className="text-xs font-mono bg-white border border-slate-200 rounded px-2 py-1.5 break-all select-all text-[#142B4A]">
                        {manualKey}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" />
                          {lang === 'fr' ? 'Codes de récupération (usage unique)' : 'One-time recovery codes'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(recoveryCodes.join('\n'));
                            setCopiedRecovery(true);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#142B4A] hover:underline"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedRecovery ? (lang === 'fr' ? 'Copié' : 'Copied') : lang === 'fr' ? 'Copier' : 'Copy'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 font-mono text-xs text-slate-900">
                        {recoveryCodes.map((code) => (
                          <div key={code} className="bg-white border border-amber-200 rounded px-2 py-1 text-center">
                            {code}
                          </div>
                        ))}
                      </div>
                      <label className="flex items-start gap-2 text-xs text-amber-950 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={recoverySaved}
                          onChange={(e) => setRecoverySaved(e.target.checked)}
                          className="mt-0.5 rounded border-amber-400"
                        />
                        <span>
                          {lang === 'fr'
                            ? 'J’ai enregistré ces codes de récupération en lieu sûr.'
                            : 'I have stored these recovery codes securely.'}
                        </span>
                      </label>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        {lang === 'fr' ? 'Code 2FA à 6 chiffres' : '6-digit 2FA code'}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                        placeholder="000000"
                        className="w-full px-3 py-2.5 text-center font-mono text-lg tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        required
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-3 px-4 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
                    >
                      {busy
                        ? t.common.loading
                        : lang === 'fr'
                        ? 'Activer la 2FA et valider le compte'
                        : 'Enable 2FA & Verify Account'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCreateJwtAccount} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[#142B4A] shrink-0 mt-0.5" />
                  <span>
                    {lang === 'fr'
                      ? 'Sécurité forte : chaque compte est protégé par hachage scrypt, authentification 2FA (TOTP) et jeton JWT signé avant de pouvoir utiliser la connexion Google.'
                      : 'Strong security: every account is protected by scrypt password hashing, TOTP 2FA, and signed JWT before linking Google sign-in.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.firstName}</label>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.lastName}</label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      autoComplete="email"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">
                      {t.auth.phone} ({lang === 'fr' ? 'optionnel' : 'optional'})
                    </label>
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.password}</label>
                    <input
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.confirmPassword}</label>
                    <input
                      type="password"
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                </div>

                {/* Strong Password Checklist */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {[
                    { ok: passwordStrength.checks.minLength, labelFr: '10 caractères minimum', labelEn: 'At least 10 characters' },
                    { ok: passwordStrength.checks.hasUppercase, labelFr: '1 majuscule (A-Z)', labelEn: '1 uppercase letter' },
                    { ok: passwordStrength.checks.hasLowercase, labelFr: '1 minuscule (a-z)', labelEn: '1 lowercase letter' },
                    { ok: passwordStrength.checks.hasDigit, labelFr: '1 chiffre (0-9)', labelEn: '1 number (0-9)' },
                    { ok: passwordStrength.checks.hasSpecial, labelFr: '1 caractère spécial (!@#$…)', labelEn: '1 special character (!@#$…)' },
                  ].map((item) => (
                    <div
                      key={item.labelEn}
                      className={`flex items-center gap-1.5 ${item.ok ? 'text-emerald-700 font-medium' : 'text-slate-600'}`}
                    >
                      <Check className={`w-3.5 h-3.5 shrink-0 ${item.ok ? 'text-emerald-600' : 'text-slate-400'}`} />
                      <span>{lang === 'fr' ? item.labelFr : item.labelEn}</span>
                    </div>
                  ))}
                </div>

                <label className="flex items-start gap-2.5 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => {
                      setTermsAccepted(e.target.checked);
                      if (e.target.checked && errorMsg) setErrorMsg('');
                    }}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 shrink-0"
                  />
                  <span>{t.auth.terms}</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 px-4 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
                >
                  {busy ? t.common.loading : t.auth.createAccountBtn}
                </button>

                <div className="pt-2 border-t border-slate-100 text-xs text-slate-700 flex items-center justify-between gap-2">
                  <span>{t.auth.hasAccount}</span>
                  <Link to="/login" className="font-semibold text-[#1D4ED8] hover:underline">
                    {t.nav.login}
                  </Link>
                </div>
              </form>
            )}
          </div>
        )}

        {/* STEP 2: Profile Types */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {lang === 'fr'
                  ? 'Sélectionnez votre type de compte'
                  : 'Select your account type'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {lang === 'fr'
                  ? 'Votre tableau de bord sera configuré exclusivement pour ce type de compte.'
                  : 'Your dashboard will be dedicated exclusively to this account type.'}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(['professional', 'entrepreneur', 'company'] as const).map((pt) => {
                const selected = profileTypes.includes(pt);
                return (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => selectPrimaryAccountType(pt)}
                    className={`text-left p-4 rounded-xl border transition-colors ${
                      selected
                        ? 'border-[#2563EB] bg-[#2563EB]/5 ring-1 ring-[#2563EB]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="font-semibold text-sm text-[#142B4A]">
                      {t.profileTypes[pt]}
                    </div>
                  </button>
                );
              })}
            </div>

            <label className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={isChurchMember || profileTypes.includes('church_member')}
                onChange={toggleChurchAffiliation}
                className="rounded border-slate-300"
              />
              <span className="text-sm font-medium text-[#142B4A]">
                {t.profileTypes.church_member}
              </span>
            </label>

            {profileTypes.includes('company') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Nom de votre entreprise / organisation' : 'Company / Organization name'}
                </label>
                <input
                  type="text"
                  value={companyNameDraft}
                  onChange={(e) => setCompanyNameDraft(e.target.value)}
                  placeholder="Ex. HorizonTech SARL"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            )}

            {(isChurchMember || profileTypes.includes('church_member')) && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr'
                    ? 'Communauté / Église (optionnel)'
                    : 'Church / Community affiliation (optional)'}
                </label>
                <input
                  type="text"
                  value={churchCommunity}
                  onChange={(e) => setChurchCommunity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            )}
          </div>
        )}

        {/* STEP 3: Personal Identity */}
        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Informations personnelles' : 'Personal Information'}
            </h2>
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <SafeImage
                  src={photoUrl}
                  alt={displayName || 'Avatar'}
                  fallbackText={displayName || 'AP'}
                  variant="avatar"
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-300"
                />
                <div className="w-full sm:flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[40px] ${
                        uploadingPhoto
                          ? 'bg-slate-100 text-slate-600 cursor-wait'
                          : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <Upload className="w-4 h-4" />
                      <span>
                        {uploadingPhoto
                          ? lang === 'fr'
                            ? 'Importation…'
                            : 'Uploading…'
                          : lang === 'fr'
                          ? 'Importer une photo'
                          : 'Upload photo'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPhoto}
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl('')}
                        className="px-2.5 py-2 text-xs font-semibold text-slate-700 hover:text-red-700"
                      >
                        {lang === 'fr' ? 'Retirer' : 'Remove'}
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    maxLength={500}
                    value={photoUrl}
                    onChange={(e) => {
                      setPhotoUrl(e.target.value);
                      if (photoUploadError) setPhotoUploadError('');
                    }}
                    placeholder={
                      lang === 'fr'
                        ? 'Ou collez un lien image https://… (optionnel)'
                        : 'Or paste an https:// image URL (optional)'
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              {photoUploadError && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 text-xs font-medium text-amber-900">
                  {photoUploadError}
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Nom affiché' : 'Display name'}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Langue préférée' : 'Preferred language'}
                </label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => {
                    const v = e.target.value as LanguageCode;
                    setPreferredLanguage(v);
                    setLang(v);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.country}
                </label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.city}
                </label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'fr' ? 'Titre professionnel' : 'Professional headline'}
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Ex. Développeur Full-Stack Java / React"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'fr' ? 'Biographie' : 'Biography'}
              </label>
              <textarea
                rows={4}
                value={biography}
                onChange={(e) => setBiography(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* STEP 4: Professional Information */}
        {step === 4 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Informations professionnelles' : 'Career Information'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Profession' : 'Profession'}
                </label>
                <input
                  type="text"
                  value={profession}
                  onChange={(e) => setProfession(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.industry}
                </label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Spécialisation' : 'Specialization'}
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.minExperience}
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.education}
                </label>
                <input
                  type="text"
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Statut actuel' : 'Employment status'}
                </label>
                <input
                  type="text"
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.availability}
                </label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityType)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="immediate">{t.status.immediate}</option>
                  <option value="within_1_month">{t.status.within_1_month}</option>
                  <option value="within_3_months">{t.status.within_3_months}</option>
                  <option value="open_to_offers">{t.status.open_to_offers}</option>
                  <option value="not_available">{t.status.not_available}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.directories.employmentType}
                </label>
                <select
                  value={preferredEmploymentType}
                  onChange={(e) => setPreferredEmploymentType(e.target.value as EmploymentType)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="full_time">{t.status.full_time}</option>
                  <option value="part_time">{t.status.part_time}</option>
                  <option value="freelance">{t.status.freelance}</option>
                  <option value="contract">{t.status.contract}</option>
                  <option value="internship">{t.status.internship}</option>
                  <option value="partnership">{t.status.partnership}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'fr' ? 'Langues parlées (séparées par virgule)' : 'Languages (comma-separated)'}
              </label>
              <input
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        )}

        {/* STEP 5: Skills */}
        {step === 5 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {t.dashboard.skills}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Compétence (ex. Java)' : 'Skill name'}
                value={skillInput.name}
                onChange={(e) => setSkillInput((p) => ({ ...p, name: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Catégorie' : 'Category'}
                value={skillInput.category}
                onChange={(e) => setSkillInput((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={skillInput.level}
                onChange={(e) => setSkillInput((p) => ({ ...p, level: e.target.value as SkillLevel }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="beginner">{t.status.beginner}</option>
                <option value="intermediate">{t.status.intermediate}</option>
                <option value="advanced">{t.status.advanced}</option>
                <option value="expert">{t.status.expert}</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={skillInput.years}
                  onChange={(e) => setSkillInput((p) => ({ ...p, years: Number(e.target.value) }))}
                  className="w-20 px-2 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!skillInput.name.trim()) return;
                    setSkills((prev) => [...prev, { ...skillInput, name: skillInput.name.trim() }]);
                    setSkillInput((p) => ({ ...p, name: '' }));
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  {t.common.add}
                </button>
              </div>
            </div>

            {skills.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {skills.map((sk, idx) => (
                  <div key={`${sk.name}-${idx}`} className="px-4 py-2.5 flex items-center justify-between gap-2 text-sm text-[#0F172A]">
                    <span>
                      <strong>{sk.name}</strong> · {sk.category} · {t.status[sk.level]} · {sk.years} ans
                    </span>
                    <button
                      type="button"
                      onClick={() => setSkills((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-600 hover:text-red-700 p-1 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 6: Experiences */}
        {step === 6 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {t.dashboard.experience}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Entreprise' : 'Company name'}
                value={expInput.companyName}
                onChange={(e) => setExpInput((p) => ({ ...p, companyName: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Poste occupé' : 'Job title'}
                value={expInput.jobTitle}
                onChange={(e) => setExpInput((p) => ({ ...p, jobTitle: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder="YYYY-MM"
                value={expInput.startDate}
                onChange={(e) => setExpInput((p) => ({ ...p, startDate: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  placeholder="YYYY-MM"
                  disabled={expInput.currentPosition}
                  value={expInput.endDate}
                  onChange={(e) => setExpInput((p) => ({ ...p, endDate: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
                <label className="text-xs flex items-center gap-1.5 whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={expInput.currentPosition}
                    onChange={(e) => setExpInput((p) => ({ ...p, currentPosition: e.target.checked }))}
                  />
                  <span>{lang === 'fr' ? 'Poste actuel' : 'Current'}</span>
                </label>
              </div>
            </div>
            <textarea
              rows={2}
              placeholder={lang === 'fr' ? 'Responsabilités et réalisations…' : 'Responsibilities & achievements…'}
              value={expInput.responsibilities}
              onChange={(e) => setExpInput((p) => ({ ...p, responsibilities: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <button
              type="button"
              onClick={() => {
                if (!expInput.companyName.trim() || !expInput.jobTitle.trim()) return;
                setExperiences((prev) => [...prev, expInput]);
                setExpInput({
                  companyName: '',
                  jobTitle: '',
                  employmentType: 'full_time',
                  startDate: '2024-01',
                  endDate: '',
                  currentPosition: false,
                  responsibilities: '',
                  achievements: '',
                });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {lang === 'fr' ? 'Ajouter cette expérience' : 'Add experience'}
            </button>

            {experiences.length > 0 && (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {experiences.map((ex, idx) => (
                  <div key={idx} className="px-4 py-3 flex items-center justify-between text-sm">
                    <div>
                      <strong>{ex.jobTitle}</strong> · {ex.companyName} ({ex.startDate} –{' '}
                      {ex.currentPosition ? 'Présent' : ex.endDate})
                    </div>
                    <button
                      type="button"
                      onClick={() => setExperiences((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 7: Education & Certifications */}
        {step === 7 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <h2 className="text-lg font-display font-semibold text-[#142B4A]">
                {t.dashboard.education}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Établissement / Université' : 'Institution'}
                  value={eduInput.institution}
                  onChange={(e) => setEduInput((p) => ({ ...p, institution: e.target.value }))}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Diplôme' : 'Degree'}
                  value={eduInput.degree}
                  onChange={(e) => setEduInput((p) => ({ ...p, degree: e.target.value }))}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!eduInput.institution.trim() || !eduInput.degree.trim()) return;
                  setEducations((prev) => [...prev, eduInput]);
                  setEduInput((p) => ({ ...p, institution: '', degree: '' }));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Ajouter formation' : 'Add education'}
              </button>
              {educations.map((ed, idx) => (
                <div key={idx} className="text-xs text-slate-700 flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg">
                  <span>
                    {ed.degree} — {ed.institution}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEducations((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="text-sm font-display font-semibold text-[#142B4A]">
                {lang === 'fr' ? 'Certifications' : 'Certifications'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Nom de la certification' : 'Certification name'}
                  value={certInput.name}
                  onChange={(e) => setCertInput((p) => ({ ...p, name: e.target.value }))}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder={lang === 'fr' ? 'Organisme émetteur' : 'Issuer'}
                  value={certInput.issuer}
                  onChange={(e) => setCertInput((p) => ({ ...p, issuer: e.target.value }))}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!certInput.name.trim() || !certInput.issuer.trim()) return;
                  setCertifications((prev) => [...prev, certInput]);
                  setCertInput((p) => ({ ...p, name: '', issuer: '' }));
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-800 text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                {lang === 'fr' ? 'Ajouter certification' : 'Add certification'}
              </button>
              {certifications.map((c, idx) => (
                <div key={idx} className="text-xs text-slate-700 flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg">
                  <span>
                    {c.name} · {c.issuer}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCertifications((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 8: Portfolio */}
        {step === 8 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {t.dashboard.portfolio}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Titre du projet' : 'Project title'}
                value={projInput.title}
                onChange={(e) => setProjInput((p) => ({ ...p, title: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="text"
                placeholder={lang === 'fr' ? 'Technologies (virgule)' : 'Technologies (comma-separated)'}
                value={projInput.technologies}
                onChange={(e) => setProjInput((p) => ({ ...p, technologies: e.target.value }))}
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              placeholder={lang === 'fr' ? 'Description du projet (min 10 caractères)…' : 'Project description…'}
              value={projInput.description}
              onChange={(e) => setProjInput((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3">
                <label
                  className={`inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold border border-slate-300 rounded-lg transition-colors min-h-[40px] ${
                    uploadingProjImg
                      ? 'bg-slate-100 text-slate-600 cursor-wait'
                      : 'cursor-pointer hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingProjImg
                      ? lang === 'fr'
                        ? 'Importation…'
                        : 'Uploading…'
                      : projInput.imageUrl
                      ? lang === 'fr'
                        ? 'Image prête'
                        : 'Image ready'
                      : lang === 'fr'
                      ? 'Image du projet'
                      : 'Project image'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingProjImg}
                    onChange={handleProjectImageUpload}
                    className="hidden"
                  />
                </label>
                <input
                  type="url"
                  maxLength={500}
                  value={projInput.imageUrl}
                  onChange={(e) => {
                    setProjInput((p) => ({ ...p, imageUrl: e.target.value }));
                    if (projUploadError) setProjUploadError('');
                  }}
                  placeholder={
                    lang === 'fr'
                      ? 'Ou lien image https://… (optionnel)'
                      : 'Or https:// image URL (optional)'
                  }
                  className="w-full sm:flex-1 sm:min-w-[200px] px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (projInput.title.trim().length < 2 || projInput.description.trim().length < 10) return;
                    setProjects((prev) => [...prev, projInput]);
                    setProjInput({
                      title: '',
                      description: '',
                      imageUrl: '',
                      externalUrl: '',
                      technologies: '',
                      skillsUsed: '',
                      clientName: '',
                      contribution: '',
                      startDate: '',
                      endDate: '',
                    });
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-4 py-2.5 text-xs font-semibold bg-[#142B4A] text-white rounded-lg min-h-[40px]"
                >
                  <Plus className="w-4 h-4" />
                  {lang === 'fr' ? 'Ajouter au portfolio' : 'Add project'}
                </button>
              </div>
              {projUploadError && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 text-xs font-medium text-amber-900">
                  {projUploadError}
                </div>
              )}
            </div>
            {projects.map((pr, idx) => (
              <div key={idx} className="text-xs font-medium text-slate-800 flex items-center justify-between bg-slate-50 px-3 py-2 rounded-lg">
                <span>{pr.title}</span>
                <button
                  type="button"
                  onClick={() => setProjects((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-600 hover:text-red-700 p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* STEP 9: Professional Links */}
        {step === 9 && (
          <div className="space-y-4">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Liens professionnels' : 'Professional Links'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(['website', 'linkedin', 'github', 'facebook', 'instagram', 'other'] as const).map(
                (field) => (
                  <div key={field}>
                    <label className="block text-xs font-medium text-slate-700 mb-1 capitalize">
                      {field}
                    </label>
                    <input
                      type="url"
                      value={links[field] || ''}
                      onChange={(e) => setLinks((p) => ({ ...p, [field]: e.target.value }))}
                      placeholder="https://…"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {/* STEP 10: Visibility & Completion */}
        {step === 10 && (
          <div className="space-y-5">
            <h2 className="text-lg font-display font-semibold text-[#142B4A]">
              {lang === 'fr' ? 'Paramètres de visibilité & publication' : 'Visibility & Publication'}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Visibilité du profil' : 'Profile visibility'}
                </label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as VisibilityLevel)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="public">{t.common.public}</option>
                  <option value="private">{t.common.private}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Visibilité des coordonnées' : 'Contact visibility'}
                </label>
                <select
                  value={contactVisibility}
                  onChange={(e) => setContactVisibility(e.target.value as VisibilityLevel)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="private">{t.common.private}</option>
                  <option value="public">{t.common.public}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Visibilité du portfolio' : 'Portfolio visibility'}
                </label>
                <select
                  value={portfolioVisibility}
                  onChange={(e) => setPortfolioVisibility(e.target.value as VisibilityLevel)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="public">{t.common.public}</option>
                  <option value="private">{t.common.private}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'fr' ? 'Visibilité de disponibilité' : 'Availability visibility'}
                </label>
                <select
                  value={availabilityVisibility}
                  onChange={(e) => setAvailabilityVisibility(e.target.value as VisibilityLevel)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="public">{t.common.public}</option>
                  <option value="private">{t.common.private}</option>
                </select>
              </div>
            </div>

            {contactVisibility === 'public' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'fr' ? 'E-mail professionnel public' : 'Public contact email'}
                  </label>
                  <input
                    type="email"
                    value={publicEmail}
                    onChange={(e) => setPublicEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'fr' ? 'Téléphone professionnel public' : 'Public contact phone'}
                  </label>
                  <input
                    type="tel"
                    value={publicPhone}
                    onChange={(e) => setPublicPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={publishNow}
                onChange={(e) => setPublishNow(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                {lang === 'fr'
                  ? 'Publier mon profil dans le répertoire public dès maintenant (si visibilité publique)'
                  : 'Publish my profile to the public directory now (when visibility is public)'}
              </span>
            </label>
          </div>
        )}

        {/* Step Navigation */}
        {step > 1 && (
          <div className="pt-6 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(2, s - 1))}
              className="w-full sm:w-auto px-4 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50 min-h-[44px]"
            >
              {t.onboarding.previous}
            </button>
            {step < 10 ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleNextStep}
                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#142B4A] hover:bg-[#1e3d68] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[44px]"
              >
                {busy
                  ? lang === 'fr'
                    ? 'Enregistrement…'
                    : 'Saving…'
                  : t.onboarding.saveContinue}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleFinish}
                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold bg-[#2563EB] hover:bg-[#1d4ed8] text-white rounded-lg disabled:opacity-60 transition-colors min-h-[44px]"
              >
                {busy ? (lang === 'fr' ? 'Finalisation…' : 'Finishing…') : t.onboarding.finish}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
