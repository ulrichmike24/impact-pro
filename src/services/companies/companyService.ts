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
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/config';
import type { Company, CompanyMember, CompanyRole, VerificationRequest } from '../../types/domain';
import { generateId } from '../../utils/helpers';
import {
  filterPersonalCompanies,
  filterPersonalVerificationRequests,
} from '../../utils/starterCatalogIds';

export async function fetchPublicCompanies(maxResults = 40): Promise<Company[]> {
  try {
    const q = query(
      collection(db, 'companies'),
      where('visibility', '==', 'public'),
      where('status', '==', 'published'),
      limit(maxResults),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Company);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companies');
  }
}

export async function fetchMyCompanies(uid: string): Promise<Company[]> {
  try {
    const snap = await getDocs(query(collection(db, 'companies'), where('ownerUid', '==', uid), limit(20)));
    return filterPersonalCompanies(snap.docs.map((d) => d.data() as Company), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companies');
  }
}

export async function fetchCompanyById(companyId: string): Promise<Company | null> {
  const path = `companies/${companyId}`;
  try {
    const snap = await getDoc(doc(db, 'companies', companyId));
    return snap.exists() ? (snap.data() as Company) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompany(
  companyId: string,
  data: Omit<Company, 'companyId' | 'createdAt' | 'updatedAt' | 'verified' | 'viewsCount'>,
  isNew: boolean,
  ownerDisplayName?: string,
  ownerEmail?: string,
): Promise<void> {
  const path = `companies/${companyId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'companies', companyId), {
        ...data,
        companyId,
        verified: false,
        viewsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const membershipId = `${companyId}_${data.ownerUid}`;
      await setDoc(doc(db, 'companyMembers', membershipId), {
        membershipId,
        companyId,
        companyOwnerUid: data.ownerUid,
        uid: data.ownerUid,
        role: 'OWNER',
        status: 'active',
        displayName: (ownerDisplayName || '').slice(0, 120),
        email: (ownerEmail || '').slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const { ownerUid: _o, ...updatable } = data;
      await updateDoc(doc(db, 'companies', companyId), {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function fetchCompanyMembers(companyId: string, ownerUid: string): Promise<CompanyMember[]> {
  try {
    const q = query(
      collection(db, 'companyMembers'),
      where('companyId', '==', companyId),
      where('companyOwnerUid', '==', ownerUid),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CompanyMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'companyMembers');
  }
}

export async function addCompanyMember(params: {
  companyId: string;
  companyOwnerUid: string;
  uid: string;
  role: CompanyRole;
  displayName?: string;
  email?: string;
}): Promise<void> {
  const membershipId = `${params.companyId}_${params.uid}`;
  try {
    await setDoc(doc(db, 'companyMembers', membershipId), {
      membershipId,
      companyId: params.companyId,
      companyOwnerUid: params.companyOwnerUid,
      uid: params.uid,
      role: params.role,
      status: 'active',
      displayName: (params.displayName || '').slice(0, 120),
      email: (params.email || '').slice(0, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `companyMembers/${membershipId}`);
  }
}

export async function removeCompanyMember(membershipId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'companyMembers', membershipId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `companyMembers/${membershipId}`);
  }
}

export async function submitVerificationRequest(params: {
  ownerUid: string;
  targetType: 'profile' | 'company';
  targetId: string;
  targetName: string;
  notes?: string;
}): Promise<string> {
  const requestId = generateId('ver');
  try {
    await setDoc(doc(db, 'verificationRequests', requestId), {
      requestId,
      ownerUid: params.ownerUid,
      targetType: params.targetType,
      targetId: params.targetId,
      targetName: params.targetName.slice(0, 140),
      notes: (params.notes || '').slice(0, 1500),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return requestId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `verificationRequests/${requestId}`);
  }
}

export async function fetchMyVerificationRequests(uid: string): Promise<VerificationRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'verificationRequests'), where('ownerUid', '==', uid), limit(20)),
    );
    return filterPersonalVerificationRequests(snap.docs.map((d) => d.data() as VerificationRequest), uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'verificationRequests');
  }
}
