import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../services/firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getPrimaryDashboardPath, isPathInSpace, getPrimaryAccountSpace } from '../../utils/accountRouting';
import type { UserAccount } from '../../types/domain';

const MEMBER_PORTAL_PREFIXES = [
  '/professionals',
  '/entrepreneurs',
  '/companies',
  '/services',
  '/portfolios',
  '/jobs',
  '/profile/',
  '/company/',
  '/contact',
];

export const LoginPage: React.FC = () => {
  const { signInWithGoogle } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);

  const resolveDestination = async (uid: string) => {
    if (from && MEMBER_PORTAL_PREFIXES.some((prefix) => from.startsWith(prefix))) {
      return from;
    }
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      const data = snap.exists() ? (snap.data() as UserAccount) : null;
      const space = getPrimaryAccountSpace(data?.profileTypes);
      const defaultPath = getPrimaryDashboardPath(data?.profileTypes);
      if (from && !from.startsWith('/admin') && isPathInSpace(from, space)) {
        return from;
      }
      return defaultPath;
    } catch {
      return '/dashboard';
    }
  };

  const handleGoogle = async () => {
    setAuthError('');
    setBusy(true);
    try {
      const user = await signInWithGoogle();
      const target = await resolveDestination(user.uid);
      navigate(target, { replace: true });
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(t.auth.popupClosed);
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#142B4A]">{t.auth.loginTitle}</h1>
            <p className="text-sm text-slate-700 mt-1">{t.auth.loginSubtitle}</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed">
          {lang === 'fr'
            ? 'Pour sécuriser les comptes et empêcher tout accès non autorisé aux données du réseau, la plateforme est protégée par Google Auth.'
            : 'To protect user accounts and prevent unauthorized access to network data, this platform requires verified Google Authentication.'}
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {authError}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[46px]"
        >
          <span>{busy ? t.common.loading : t.auth.googleBtn}</span>
        </button>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
          <span>{t.auth.noAccount}</span>
          <Link to="/register" className="font-semibold text-[#1D4ED8] hover:underline">
            {t.nav.register}
          </Link>
        </div>
      </div>
    </div>
  );
};
