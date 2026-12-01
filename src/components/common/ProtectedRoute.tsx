import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  getPrimaryAccountSpace,
  getPrimaryDashboardPath,
  type PrimaryAccountSpace,
} from '../../utils/accountRouting';

export const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  requireAdmin?: boolean;
  allowedSpace?: PrimaryAccountSpace;
}> = ({ children, requireAdmin = false, allowedSpace }) => {
  const {
    firebaseUser,
    userAccount,
    jwtUser,
    loading,
    isAdmin,
    isAdminSessionUnlocked,
    isEmailVerified,
    linkGoogleToCurrentJwt,
    signOut,
  } = useAuth();
  const { lang, t } = useLanguage();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [linkError, setLinkError] = useState('');

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm text-slate-500">
          {lang === 'fr' ? 'Vérification de session…' : 'Checking session…'}
        </div>
      </div>
    );
  }

  if (requireAdmin) {
    if (!firebaseUser || !isEmailVerified || !isAdmin || !isAdminSessionUnlocked) {
      return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
    }
    return <>{children}</>;
  }

  if (!firebaseUser && !jwtUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (jwtUser && (!firebaseUser || !isEmailVerified)) {
    const handleLink = async () => {
      setLinkError('');
      setBusy(true);
      try {
        await linkGoogleToCurrentJwt();
      } catch (err) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
        if (code === 'auth/popup-closed-by-user') {
          setLinkError(t.auth.popupClosed);
        } else {
          setLinkError(err instanceof Error ? err.message : 'Google Sign-In failed');
        }
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="max-w-lg mx-auto my-12 px-4">
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-display font-bold text-[#142B4A]">
                {lang === 'fr' ? 'Liaison Google requise pour Cloud Firestore' : 'Google Link Required for Cloud Firestore'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 mt-1">
                {lang === 'fr'
                  ? `Votre session JWT + 2FA (${jwtUser.email}) est active. Cliquez ci-dessous pour lier votre session Google et accéder aux données protégées.`
                  : `Your JWT + 2FA session (${jwtUser.email}) is active. Click below to link your Google session and unlock protected data.`}
              </p>
            </div>
          </div>
          {linkError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {linkError}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleLink}
              disabled={busy}
              className="flex-1 py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg disabled:opacity-60 min-h-[44px]"
            >
              {busy ? t.common.loading : t.auth.googleBtn}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="py-2.5 px-4 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[44px]"
            >
              {t.nav.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!isEmailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (userAccount?.accountStatus === 'suspended') {
    return (
      <div className="max-w-xl mx-auto my-16 bg-white border border-red-200 rounded-xl p-8 text-center">
        <h2 className="text-xl font-display font-semibold text-slate-900 mb-2">
          {lang === 'fr' ? 'Compte suspendu' : 'Account Suspended'}
        </h2>
        <p className="text-sm text-slate-600">
          {lang === 'fr'
            ? 'Votre compte a été suspendu par la modération. Contactez l’administration pour plus d’informations.'
            : 'Your account has been suspended by moderation. Contact administration for details.'}
        </p>
      </div>
    );
  }

  if (allowedSpace && !userAccount) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm text-slate-500">
          {lang === 'fr' ? 'Chargement de votre espace…' : 'Loading your workspace…'}
        </div>
      </div>
    );
  }

  if (allowedSpace && userAccount) {
    const userPrimarySpace = getPrimaryAccountSpace(userAccount.profileTypes);
    if (userPrimarySpace !== allowedSpace) {
      return <Navigate to={getPrimaryDashboardPath(userAccount.profileTypes)} replace />;
    }
  }

  return <>{children}</>;
};
