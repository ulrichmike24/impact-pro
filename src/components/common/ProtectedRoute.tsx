import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

export const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  requireAdmin?: boolean;
}> = ({ children, requireAdmin = false }) => {
  const { firebaseUser, userAccount, loading, isAdmin, isEmailVerified } = useAuth();
  const { lang } = useLanguage();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm text-slate-500">
          {lang === 'fr' ? 'Vérification de session…' : 'Checking session…'}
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

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
