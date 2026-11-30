import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage, handleFirestoreError, OperationType } from '../firebase/config';
import type {
  PublicProfile,
  ProfileSkill,
  ExperienceItem,
  EducationItem,
  CertificationItem,
  PortfolioProject,
  ServiceOffering,
} from '../../types/domain';
import { compressImageFile, generateId } from '../../utils/helpers';
import { evaluateProfileVerificationEligibility } from '../../utils/verification';
import {
  filterPersonalProfiles,
  filterPersonalProjects,
  filterPersonalServices,
} from '../../utils/starterCatalogIds';

export async function fetchPublicProfiles(filters?: {
  profileType?: string;
  country?: string;
  city?: string;
  industry?: string;
  skill?: string;
  availability?: string;
  employmentType?: string;
  minExperience?: number;
  churchOnly?: boolean;
  maxResults?: number;
}): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const constraints = [
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
    ];
    if (filters?.profileType) {
      constraints.push(where('profileTypes', 'array-contains', filters.profileType));
    } else if (filters?.skill) {
      constraints.push(where('skillsList', 'array-contains', filters.skill));
    }
    if (filters?.country) {
      constraints.push(where('country', '==', filters.country));
    }
    if (filters?.availability) {
      constraints.push(where('availability', '==', filters.availability));
    }
    const q = query(collection(db, 'profiles'), ...constraints, limit(filters?.maxResults ?? 60));
    const snap = await getDocs(q);
    let items = snap.docs.map((d) => d.data() as PublicProfile);

    if (filters?.city) {
      const c = filters.city.toLowerCase();
      items = items.filter((p) => p.city?.toLowerCase().includes(c));
    }
    if (filters?.industry) {
      const ind = filters.industry.toLowerCase();
      items = items.filter((p) => p.industry?.toLowerCase().includes(ind));
    }
    if (filters?.skill && filters?.profileType) {
      const sk = filters.skill.toLowerCase();
      items = items.filter((p) => p.skillsList?.some((s) => s.toLowerCase().includes(sk)));
    }
    if (filters?.employmentType) {
      items = items.filter((p) => p.preferredEmploymentType === filters.employmentType);
    }
    if (typeof filters?.minExperience === 'number' && filters.minExperience > 0) {
      items = items.filter((p) => (p.experienceYears ?? 0) >= filters.minExperience!);
    }
    if (filters?.churchOnly) {
      items = items.filter((p) => Boolean(p.isChurchMember));
    }

    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyProfiles(uid: string): Promise<PublicProfile[]> {
  const path = 'profiles';
  try {
    const q = query(collection(db, 'profiles'), where('ownerUid', '==', uid), limit(20));
    const snap = await getDocs(q);
    return filterPersonalProfiles(snap.docs.map((d) => d.data() as PublicProfile), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProfileById(profileId: string): Promise<PublicProfile | null> {
  const path = `profiles/${profileId}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', profileId));
    return snap.exists() ? (snap.data() as PublicProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveProfile(
  profileId: string,
  data: Omit<PublicProfile, 'profileId' | 'createdAt' | 'updatedAt' | 'verified' | 'viewsCount'>,
  isNew: boolean,
): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    const docRef = doc(db, 'profiles', profileId);
    if (isNew) {
      await setDoc(docRef, {
        ...data,
        profileId,
        verified: false,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _owner, ...updatable } = data;
      await updateDoc(docRef, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProfileRecord(profileId: string): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    await deleteDoc(doc(db, 'profiles', profileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncProfileCompletionAndSkills(
  profileId: string,
  updates: { completionScore: number; skillsList?: string[] },
): Promise<void> {
  const path = `profiles/${profileId}`;
  try {
    const payload: Record<string, unknown> = {
      completionScore: Math.min(100, Math.max(0, Math.round(updates.completionScore))),
      updatedAt: serverTimestamp(),
    };
    if (updates.skillsList) {
      payload.skillsList = updates.skillsList.slice(0, 40);
    }
    await updateDoc(doc(db, 'profiles', profileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function autoVerifyProfile(params: {
  profile: PublicProfile;
  isEmailVerified: boolean;
  skillsCount: number;
  experiencesCount: number;
  educationsCount: number;
  projectsCount: number;
  skillNames?: string[];
}) {
  const { profile, isEmailVerified, skillsCount, experiencesCount, educationsCount, projectsCount, skillNames } = params;
  const mergedSkills = skillNames && skillNames.length > 0 ? skillNames.slice(0, 40) : profile.skillsList || [];
  const profileForEval: PublicProfile = {
    ...profile,
    skillsList: mergedSkills,
  };

  const evaluation = evaluateProfileVerificationEligibility({
    profile: profileForEval,
    isEmailVerified,
    skillsCount,
    experiencesCount,
    educationsCount,
    projectsCount,
  });

  if (!evaluation.eligible) {
    throw new Error('VERIFICATION_CRITERIA_NOT_MET');
  }

  const requestId = generateId('ver');
  const notificationId = generateId('notif');
  const batch = writeBatch(db);

  batch.update(doc(db, 'profiles', profile.profileId), {
    verified: true,
    completionScore: evaluation.computedScore,
    skillsList: mergedSkills,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'verificationRequests', requestId), {
    requestId,
    ownerUid: profile.ownerUid,
    targetType: 'profile',
    targetId: profile.profileId,
    targetName: profile.displayName.slice(0, 140),
    notes: `Vérification automatique validée (${evaluation.passedCount}/${evaluation.totalCount} critères · score ${evaluation.computedScore}%)`,
    status: 'approved',
    reviewedBy: 'auto_verifier',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notificationId), {
    notificationId,
    recipientUid: profile.ownerUid,
    type: 'verification_approved',
    title: 'Profil vérifié Impact Connect',
    message: `Félicitations ! Votre profil ${profile.displayName} a satisfait toutes les conditions et obtenu le badge vérifié.`,
    read: false,
    link: `/profile/${profile.profileId}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { evaluation, requestId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${profile.profileId}`);
  }
}

// Profile Sub-Collections
export async function fetchProfileSkills(profileId: string, ownerUid?: string): Promise<ProfileSkill[]> {
  const path = 'profileSkills';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'profileSkills'), ...constraints, limit(40)));
    return snap.docs.map((d) => d.data() as ProfileSkill);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertProfileSkill(
  recordId: string,
  data: Omit<ProfileSkill, 'recordId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `profileSkills/${recordId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'profileSkills', recordId), {
        ...data,
        recordId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'profileSkills', recordId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteProfileSkill(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'profileSkills', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `profileSkills/${recordId}`);
  }
}

export async function fetchExperiences(profileId: string, ownerUid?: string): Promise<ExperienceItem[]> {
  const path = 'experiences';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'experiences'), ...constraints, limit(30)));
    return snap.docs.map((d) => d.data() as ExperienceItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertExperience(
  experienceId: string,
  data: Omit<ExperienceItem, 'experienceId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `experiences/${experienceId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'experiences', experienceId), {
        ...data,
        experienceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'experiences', experienceId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteExperience(experienceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'experiences', experienceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `experiences/${experienceId}`);
  }
}

export async function fetchEducations(profileId: string, ownerUid?: string): Promise<EducationItem[]> {
  const path = 'educations';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'educations'), ...constraints, limit(20)));
    return snap.docs.map((d) => d.data() as EducationItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertEducation(
  educationId: string,
  data: Omit<EducationItem, 'educationId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `educations/${educationId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'educations', educationId), {
        ...data,
        educationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'educations', educationId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteEducation(educationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'educations', educationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `educations/${educationId}`);
  }
}

export async function fetchCertifications(profileId: string, ownerUid?: string): Promise<CertificationItem[]> {
  const path = 'certifications';
  try {
    const constraints = ownerUid
      ? [where('profileId', '==', profileId), where('ownerUid', '==', ownerUid)]
      : [where('profileId', '==', profileId), where('visibility', '==', 'public')];
    const snap = await getDocs(query(collection(db, 'certifications'), ...constraints, limit(20)));
    return snap.docs.map((d) => d.data() as CertificationItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertCertification(
  certificationId: string,
  data: Omit<CertificationItem, 'certificationId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `certifications/${certificationId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'certifications', certificationId), {
        ...data,
        certificationId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { profileId: _p, ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'certifications', certificationId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteCertification(certificationId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'certifications', certificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `certifications/${certificationId}`);
  }
}

// Portfolio Projects
export async function fetchPublicProjects(maxResults = 40): Promise<PortfolioProject[]> {
  try {
    const q = query(
      collection(db, 'projects'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PortfolioProject);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function fetchMyProjects(uid: string): Promise<PortfolioProject[]> {
  try {
    const snap = await getDocs(query(collection(db, 'projects'), where('ownerUid', '==', uid), limit(30)));
    return filterPersonalProjects(snap.docs.map((d) => d.data() as PortfolioProject), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'projects');
  }
}

export async function savePortfolioProject(
  projectId: string,
  data: Omit<PortfolioProject, 'projectId' | 'createdAt' | 'updatedAt' | 'viewsCount'>,
  isNew: boolean,
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'projects', projectId), {
        ...data,
        projectId,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'projects', projectId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deletePortfolioProject(projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `projects/${projectId}`);
  }
}

// Services
export async function fetchPublicServices(maxResults = 40): Promise<ServiceOffering[]> {
  try {
    const q = query(
      collection(db, 'services'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ServiceOffering);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'services');
  }
}

export async function fetchMyServices(uid: string): Promise<ServiceOffering[]> {
  try {
    const snap = await getDocs(query(collection(db, 'services'), where('ownerUid', '==', uid), limit(30)));
    return filterPersonalServices(snap.docs.map((d) => d.data() as ServiceOffering), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'services');
  }
}

export async function saveServiceOffering(
  serviceId: string,
  data: Omit<ServiceOffering, 'serviceId' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `services/${serviceId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'services', serviceId), {
        ...data,
        serviceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'services', serviceId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteServiceOffering(serviceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', serviceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `services/${serviceId}`);
  }
}

// Saved Profiles
export async function fetchSavedProfileIds(uid: string): Promise<string[]> {
  try {
    const snap = await getDocs(query(collection(db, 'savedProfiles'), where('ownerUid', '==', uid), limit(100)));
    return snap.docs.map((d) => (d.data() as { profileId: string }).profileId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'savedProfiles');
  }
}

export async function toggleSavedProfile(uid: string, profileId: string, currentlySaved: boolean): Promise<boolean> {
  const recordId = `${uid}_${profileId}`;
  const path = `savedProfiles/${recordId}`;
  try {
    if (currentlySaved) {
      await deleteDoc(doc(db, 'savedProfiles', recordId));
      return false;
    } else {
      await setDoc(doc(db, 'savedProfiles', recordId), {
        recordId,
        ownerUid: uid,
        profileId,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Storage Uploads
async function withUploadTimeout<T>(promise: Promise<T>, ms = 7000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('STORAGE_UNAVAILABLE'));
    }, ms);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

export async function uploadProfileAvatar(uid: string, file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image exceeds 5 MB limit.');
  }
  const compressed = await compressImageFile(file, 640, 0.85);
  const path = `users/${uid}/profile/avatar_${Date.now()}.jpg`;
  const storageRef = ref(storage, path);
  await withUploadTimeout(uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' }));
  return withUploadTimeout(getDownloadURL(storageRef));
}

export async function uploadProjectImage(uid: string, projectId: string, file: File): Promise<string> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image exceeds 8 MB limit.');
  }
  const compressed = await compressImageFile(file, 1400, 0.84);
  const path = `users/${uid}/portfolio/${projectId}/${generateId('img')}.jpg`;
  const storageRef = ref(storage, path);
  await withUploadTimeout(uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' }));
  return withUploadTimeout(getDownloadURL(storageRef));
}

export async function uploadPrivateCv(uid: string, file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('File exceeds 10 MB limit.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `users/${uid}/documents/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, path);
  await withUploadTimeout(uploadBytes(storageRef, file, { contentType: file.type || 'application/pdf' }));
  return path; // Return private storage path rather than public URL
}
