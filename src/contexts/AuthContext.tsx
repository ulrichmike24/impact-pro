import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  runTransaction,
  updateDoc,
  serverTimestamp,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../services/firebase/config';
import type { UserAccount, LanguageCode, ProfileType } from '../types/domain';
import { BOOTSTRAP_ADMIN_EMAIL } from '../utils/i18n';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  loading: boolean;
  isAdmin: boolean;
  isEmailVerified: boolean;
  signInWithGoogle: () => Promise<User>;
  signInWithEmail: (email: string, password: string) => Promise<User>;
  registerWithEmail: (params: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage: LanguageCode;
    termsAccepted: boolean;
  }) => Promise<User>;
  sendVerificationEmail: () => Promise<void>;
  reloadUser: () => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  ensureUserAccountDoc: (
    user: User,
    overrides?: Partial<Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>>,
  ) => Promise<void>;
  updateOnboardingProgress: (step: number, completed: boolean, profileTypes?: ProfileType[]) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [loading, setLoading] = useState(true);
  const pendingEnsureRef = useRef<Map<string, Promise<void>>>(new Map());

  const ensureUserAccountDoc = useCallback(
    async (
      user: User,
      overrides?: Partial<Pick<UserAccount, 'firstName' | 'lastName' | 'phone' | 'preferredLanguage' | 'profileTypes'>>,
    ) => {
      if (!user.emailVerified) return;

      const inflight = pendingEnsureRef.current.get(user.uid);
      if (inflight) {
        return inflight;
      }

      const userPath = `users/${user.uid}`;
      const task = (async () => {
        try {
          const ref = doc(db, 'users', user.uid);
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) {
              const nameParts = (user.displayName || '').trim().split(/\s+/);
              const firstName = (overrides?.firstName || nameParts[0] || 'Membre').slice(0, 80);
              const lastName = (overrides?.lastName || nameParts.slice(1).join(' ') || 'Impact Connect').slice(0, 80);
              tx.set(ref, {
                uid: user.uid,
                firstName,
                lastName,
                email: (user.email || 'user@impactconnect.local').slice(0, 160),
                phone: (overrides?.phone || '').slice(0, 40),
                preferredLanguage: overrides?.preferredLanguage || 'fr',
                accountStatus: 'active',
                profileTypes: overrides?.profileTypes && overrides.profileTypes.length > 0 ? overrides.profileTypes : ['professional'],
                onboardingStep: 1,
                onboardingCompleted: false,
                termsAccepted: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          });

          if (user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
            const adminRef = doc(db, 'admins', user.uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                uid: user.uid,
                email: user.email.slice(0, 160),
                role: 'SUPER_ADMIN',
                createdAt: serverTimestamp(),
              });
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, userPath);
        } finally {
          pendingEnsureRef.current.delete(user.uid);
        }
      })();

      pendingEnsureRef.current.set(user.uid, task);
      return task;
    },
    [],
  );

  useEffect(() => {
    let unsubUserDoc: (() => void) | undefined;
    let unsubAdminDoc: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = undefined;
      }
      if (unsubAdminDoc) {
        unsubAdminDoc();
        unsubAdminDoc = undefined;
      }

      if (!user) {
        setUserAccount(null);
        setIsAdminDoc(false);
        setLoading(false);
        return;
      }

      if (user.emailVerified) {
        try {
          await ensureUserAccountDoc(user);
        } catch {
          // handled inside ensureUserAccountDoc
        }
      }

      const userPath = `users/${user.uid}`;
      unsubUserDoc = onSnapshot(
        doc(db, 'users', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            setUserAccount(snapshot.data() as UserAccount);
          } else {
            setUserAccount(null);
          }
          setLoading(false);
        },
        (error) => {
          setLoading(false);
          if (user.emailVerified) {
            handleFirestoreError(error, OperationType.GET, userPath);
          }
        },
      );

      unsubAdminDoc = onSnapshot(
        doc(db, 'admins', user.uid),
        (snapshot) => {
          setIsAdminDoc(snapshot.exists());
        },
        () => {
          setIsAdminDoc(false);
        },
      );
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
      if (unsubAdminDoc) unsubAdminDoc();
    };
  }, [ensureUserAccountDoc]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    if (cred.user.emailVerified) {
      await ensureUserAccountDoc(cred.user);
    }
    return cred.user;
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    if (cred.user.emailVerified) {
      await ensureUserAccountDoc(cred.user);
    }
    return cred.user;
  };

  const registerWithEmail = async (params: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage: LanguageCode;
    termsAccepted: boolean;
  }) => {
    const cred = await createUserWithEmailAndPassword(auth, params.email, params.password);
    await updateProfile(cred.user, {
      displayName: `${params.firstName} ${params.lastName}`.trim(),
    });
    await sendEmailVerification(cred.user);
    try {
      window.localStorage.setItem(
        'alliancepro_pending_user',
        JSON.stringify({
          firstName: params.firstName,
          lastName: params.lastName,
          phone: params.phone || '',
          preferredLanguage: params.preferredLanguage,
        }),
      );
    } catch {
      // ignore storage error
    }
    return cred.user;
  };

  const sendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const reloadUser = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setFirebaseUser({ ...refreshed } as User);
    if (refreshed.emailVerified) {
      let pending: Partial<UserAccount> = {};
      try {
        const raw = window.localStorage.getItem('alliancepro_pending_user');
        if (raw) {
          pending = JSON.parse(raw) as Partial<UserAccount>;
          window.localStorage.removeItem('alliancepro_pending_user');
        }
      } catch {
        // ignore
      }
      await ensureUserAccountDoc(refreshed, pending);
    }
    return refreshed.emailVerified;
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const updateOnboardingProgress = async (
    step: number,
    completed: boolean,
    profileTypes?: ProfileType[],
  ) => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const userPath = `users/${firebaseUser.uid}`;
    try {
      if (!userAccount || userAccount.uid !== firebaseUser.uid) {
        await ensureUserAccountDoc(firebaseUser);
      }
      const payload: Record<string, unknown> = {
        onboardingStep: Math.min(10, Math.max(1, step)),
        onboardingCompleted: completed,
        updatedAt: serverTimestamp(),
      };
      if (profileTypes && profileTypes.length > 0) {
        payload.profileTypes = profileTypes;
      }
      await updateDoc(doc(db, 'users', firebaseUser.uid), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  };

  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = Boolean(
    isEmailVerified &&
      ((firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) || isAdminDoc),
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        loading,
        isAdmin,
        isEmailVerified,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendVerificationEmail,
        reloadUser,
        resetPassword,
        signOut,
        ensureUserAccountDoc,
        updateOnboardingProgress,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
