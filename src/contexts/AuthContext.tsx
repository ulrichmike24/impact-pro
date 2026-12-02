import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  linkWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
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
import type { UserAccount, ProfileType } from '../types/domain';
import { BOOTSTRAP_ADMIN_EMAIL } from '../utils/i18n';
import { hashAdminPassphrase, verifyAdminPassphrase } from '../utils/adminCrypto';
import {
  linkGoogleApi,
  loginWithGoogleApi,
  loginWithPasswordApi,
  logoutApi,
  registerWithPasswordApi,
  requestPasswordResetApi,
} from '../services/auth/jwtAuthService';

interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  loading: boolean;
  isAdmin: boolean;
  isAdminSessionUnlocked: boolean;
  adminCredentialConfigured: boolean | null;
  isEmailVerified: boolean;
  signInWithGoogle: () => Promise<User>;
  registerWithEmailPassword: (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage?: 'fr' | 'en';
    termsAccepted: true;
  }) => Promise<{ user: User; emailVerificationSent: boolean }>;
  signInWithEmailPassword: (input: {
    email: string;
    password: string;
  }) => Promise<{ user: User; emailVerified: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  linkGoogleToAccount: () => Promise<User>;
  signInWithLinkedGoogle: () => Promise<User>;
  reloadUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  verifyAndUnlockAdmin: (params: { email: string; password: string }) => Promise<void>;
  setupAndUnlockAdminPassphrase: (params: { email: string; passphrase: string }) => Promise<void>;
  lockAdminSession: () => void;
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
  const [adminDocData, setAdminDocData] = useState<{
    accessHash?: string;
    accessSalt?: string;
    accessIterations?: number;
  } | null>(null);
  const [adminUnlockedUid, setAdminUnlockedUid] = useState<string | null>(null);
  const [emailVerifiedState, setEmailVerifiedState] = useState(false);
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
      setEmailVerifiedState(Boolean(user?.emailVerified));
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
        setAdminDocData(null);
        setAdminUnlockedUid(null);
        setEmailVerifiedState(false);
        setLoading(false);
        return;
      }

      setAdminUnlockedUid((prev) => (prev === user.uid ? prev : null));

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
          if (snapshot.exists()) {
            const data = snapshot.data() as {
              accessHash?: string;
              accessSalt?: string;
              accessIterations?: number;
            };
            setIsAdminDoc(true);
            setAdminDocData(data);
          } else {
            setIsAdminDoc(false);
            setAdminDocData(null);
          }
        },
        () => {
          setIsAdminDoc(false);
          setAdminDocData(null);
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

  const registerWithEmailPassword = async (input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
    preferredLanguage?: 'fr' | 'en';
    termsAccepted: true;
  }) => {
    const res = await registerWithPasswordApi(input);
    const cred = await signInWithCustomToken(auth, res.customToken);

    let emailVerificationSent = false;
    try {
      await sendEmailVerification(cred.user);
      emailVerificationSent = true;
    } catch {
      // Verification email can still be re-requested or user can verify with Google
    }

    setFirebaseUser(cred.user);
    setEmailVerifiedState(Boolean(cred.user.emailVerified));

    return {
      user: cred.user,
      emailVerificationSent,
    };
  };

  const signInWithEmailPassword = async (input: { email: string; password: string }) => {
    const normalizedEmail = input.email.trim().toLowerCase();
    try {
      const res = await loginWithPasswordApi({ email: normalizedEmail, password: input.password });
      if (res.customToken) {
        const cred = await signInWithCustomToken(auth, res.customToken);
        setFirebaseUser(cred.user);
        setEmailVerifiedState(Boolean(cred.user.emailVerified));
        if (cred.user.emailVerified) {
          await ensureUserAccountDoc(cred.user);
        }
        return {
          user: cred.user,
          emailVerified: Boolean(cred.user.emailVerified),
        };
      }
    } catch (apiErr) {
      const apiMsg = apiErr instanceof Error ? apiErr.message : '';
      if (
        apiMsg === 'INVALID_CREDENTIALS' ||
        apiMsg === 'ACCOUNT_DISABLED' ||
        apiMsg === 'ACCOUNT_SUSPENDED' ||
        apiMsg === 'TOO_MANY_REQUESTS'
      ) {
        throw apiErr;
      }
      // Fallback to Firebase Client SDK sign-in if server endpoint is unavailable
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, input.password);
      try {
        const idToken = await cred.user.getIdToken();
        await loginWithPasswordApi({ firebaseIdToken: idToken });
      } catch (sessionErr) {
        const msg = sessionErr instanceof Error ? sessionErr.message : '';
        if (msg === 'ACCOUNT_SUSPENDED') {
          await firebaseSignOut(auth);
          throw sessionErr;
        }
      }
      setFirebaseUser(cred.user);
      setEmailVerifiedState(Boolean(cred.user.emailVerified));
      if (cred.user.emailVerified) {
        await ensureUserAccountDoc(cred.user);
      }
      return {
        user: cred.user,
        emailVerified: Boolean(cred.user.emailVerified),
      };
    }

    const cred = await signInWithEmailAndPassword(auth, normalizedEmail, input.password);
    setFirebaseUser(cred.user);
    setEmailVerifiedState(Boolean(cred.user.emailVerified));
    return {
      user: cred.user,
      emailVerified: Boolean(cred.user.emailVerified),
    };
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) {
      throw new Error('AUTH_REQUIRED');
    }
    await sendEmailVerification(auth.currentUser);
  };

  const sendPasswordReset = async (email: string) => {
    const normalized = email.trim().toLowerCase();
    try {
      await sendPasswordResetEmail(auth, normalized);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/invalid-email') {
        throw new Error('INVALID_EMAIL');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('TOO_MANY_REQUESTS');
      }
      // Fallback to server password reset route if client provider returns generic issue
      await requestPasswordResetApi(normalized);
    }
  };

  const linkGoogleToAccount = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    const current = auth.currentUser;
    const cred = current
      ? await linkWithPopup(current, provider)
      : await signInWithPopup(auth, provider);

    await cred.user.reload();
    const idToken = await cred.user.getIdToken(true);
    try {
      await linkGoogleApi(idToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ACCOUNT_SUSPENDED' || msg === 'GOOGLE_EMAIL_NOT_VERIFIED') {
        await firebaseSignOut(auth);
        throw err;
      }
    }

    setFirebaseUser(cred.user);
    setEmailVerifiedState(Boolean(cred.user.emailVerified));
    if (cred.user.emailVerified) {
      await ensureUserAccountDoc(cred.user);
    }
    return cred.user;
  };

  const signInWithLinkedGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    try {
      const idToken = await cred.user.getIdToken();
      await loginWithGoogleApi(idToken);
      setFirebaseUser(cred.user);
      setEmailVerifiedState(Boolean(cred.user.emailVerified));
      if (cred.user.emailVerified) {
        await ensureUserAccountDoc(cred.user);
      }
      return cred.user;
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg === 'ACCOUNT_CREATION_REQUIRED' || msg === 'ACCOUNT_SUSPENDED' || msg === 'GOOGLE_EMAIL_NOT_VERIFIED') {
        await firebaseSignOut(auth);
        throw error;
      }
      if (cred.user.emailVerified) {
        await ensureUserAccountDoc(cred.user);
      }
      return cred.user;
    }
  };

  const reloadUser = async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed.emailVerified) {
      await refreshed.getIdToken(true);
    }
    setEmailVerifiedState(Boolean(refreshed.emailVerified));
    setFirebaseUser(refreshed);
    if (refreshed.emailVerified) {
      await ensureUserAccountDoc(refreshed);
    }
    return refreshed.emailVerified;
  };

  const signOut = async () => {
    setAdminUnlockedUid(null);
    let token: string | null = null;
    try {
      token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
    } catch {
      token = null;
    }
    await Promise.allSettled([logoutApi(token), firebaseSignOut(auth)]);
  };

  const lockAdminSession = useCallback(() => {
    setAdminUnlockedUid(null);
  }, []);

  const verifyAndUnlockAdmin = async ({ email, password }: { email: string; password: string }) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      throw new Error('ADMIN_CREDENTIALS_REQUIRED');
    }

    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new Error('ADMIN_GOOGLE_AUTH_REQUIRED');
    }

    if ((currentUser.email || '').toLowerCase() !== normalizedEmail) {
      throw new Error('ADMIN_EMAIL_MISMATCH');
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new Error('ADMIN_NOT_AUTHORIZED');
    }

    const existingData = adminSnap.exists()
      ? (adminSnap.data() as { accessHash?: string; accessSalt?: string; accessIterations?: number })
      : null;

    if (!existingData?.accessHash || !existingData?.accessSalt) {
      throw new Error('ADMIN_SETUP_REQUIRED');
    }

    const valid = await verifyAdminPassphrase(
      password,
      existingData.accessSalt,
      existingData.accessHash,
      existingData.accessIterations,
    );
    if (!valid) {
      throw new Error('ADMIN_INVALID_PASSWORD');
    }

    setAdminUnlockedUid(currentUser.uid);
  };

  const setupAndUnlockAdminPassphrase = async ({
    email,
    passphrase,
  }: {
    email: string;
    passphrase: string;
  }) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.emailVerified) {
      throw new Error('ADMIN_AUTH_REQUIRED');
    }
    if ((currentUser.email || '').toLowerCase() !== email.trim().toLowerCase()) {
      throw new Error('ADMIN_EMAIL_MISMATCH');
    }
    if (passphrase.length < 8) {
      throw new Error('ADMIN_PASSPHRASE_TOO_SHORT');
    }

    const adminRef = doc(db, 'admins', currentUser.uid);
    const adminSnap = await getDoc(adminRef);
    const isBootstrap = (currentUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

    if (!adminSnap.exists() && !isBootstrap) {
      throw new Error('ADMIN_NOT_AUTHORIZED');
    }

    const existingData = adminSnap.exists()
      ? (adminSnap.data() as { accessHash?: string; accessSalt?: string })
      : null;
    if (existingData?.accessHash && existingData?.accessSalt) {
      throw new Error('ADMIN_ALREADY_CONFIGURED');
    }

    const creds = await hashAdminPassphrase(passphrase);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid: currentUser.uid,
        email: (currentUser.email || email.trim()).slice(0, 160),
        role: 'SUPER_ADMIN',
        ...creds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(adminRef, {
        ...creds,
        updatedAt: serverTimestamp(),
      });
    }

    setAdminUnlockedUid(currentUser.uid);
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

  const isEmailVerified = Boolean(firebaseUser?.emailVerified || emailVerifiedState);
  const isAdmin = Boolean(
    isEmailVerified &&
      ((firebaseUser?.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) || isAdminDoc),
  );
  const isAdminSessionUnlocked = Boolean(
    isAdmin && firebaseUser && adminUnlockedUid === firebaseUser.uid,
  );
  const adminCredentialConfigured = isAdmin
    ? Boolean(adminDocData?.accessHash && adminDocData?.accessSalt)
    : null;

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userAccount,
        loading,
        isAdmin,
        isAdminSessionUnlocked,
        adminCredentialConfigured,
        isEmailVerified,
        signInWithGoogle,
        registerWithEmailPassword,
        signInWithEmailPassword,
        resendVerificationEmail,
        sendPasswordReset,
        linkGoogleToAccount,
        signInWithLinkedGoogle,
        reloadUser,
        signOut,
        verifyAndUnlockAdmin,
        setupAndUnlockAdminPassphrase,
        lockAdminSession,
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
