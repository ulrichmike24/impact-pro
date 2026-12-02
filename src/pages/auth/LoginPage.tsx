import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Lock, MailCheck, ShieldCheck } from 'lucide-react';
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

type LoginStage = 'credentials' | 'forgot_password';

export const LoginPage: React.FC = () => {
  const { signInWithEmailPassword, signInWithLinkedGoogle, sendPasswordReset } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [stage, setStage] = useState<LoginStage>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetSent, setResetSent] = useState(false);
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

  const mapLoginError = (err: unknown): string => {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
    const msg = err instanceof Error ? err.message : '';
    if (code === 'auth/popup-closed-by-user') return t.auth.popupClosed;
    if (
      msg === 'INVALID_CREDENTIALS' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      return lang === 'fr'
        ? 'Adresse e-mail ou mot de passe incorrect.'
        : 'Invalid email address or password.';
    }
    if (msg === 'ACCOUNT_DISABLED' || code === 'auth/user-disabled') {
      return lang === 'fr'
        ? 'Ce compte a été désactivé.'
        : 'This account has been disabled.';
    }
    if (msg === 'ACCOUNT_SUSPENDED') {
      return lang === 'fr'
        ? 'Votre compte est actuellement suspendu.'
        : 'Your account is currently suspended.';
    }
    if (msg === 'ACCOUNT_CREATION_REQUIRED') {
      return lang === 'fr'
        ? 'Aucun compte trouvé. Créez d’abord votre compte avec votre e-mail et mot de passe.'
        : 'No account found. Create your account with email and password first.';
    }
    if (msg === 'GOOGLE_EMAIL_NOT_VERIFIED') {
      return lang === 'fr'
        ? 'Votre adresse Google n’est pas encore vérifiée.'
        : 'Your Google email is not verified.';
    }
    if (msg === 'FIREBASE_ADMIN_NOT_CONFIGURED') {
      return lang === 'fr'
        ? 'Service d’authentification serveur non configuré.'
        : 'Server authentication service is not configured.';
    }
    if (msg === 'EMAIL_PASSWORD_AUTH_DISABLED' || code === 'auth/operation-not-allowed') {
      return lang === 'fr'
        ? 'La connexion par e-mail et mot de passe doit être activée dans Firebase Authentication.'
        : 'Email and password sign-in must be enabled in Firebase Authentication.';
    }
    if (msg === 'TOO_MANY_REQUESTS' || code === 'auth/too-many-requests') {
      return t.auth.tooManyRequests;
    }
    return msg || (lang === 'fr' ? 'Échec de connexion.' : 'Sign-in failed.');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      const res = await signInWithEmailPassword({ email: email.trim(), password });
      if (!res.emailVerified) {
        navigate('/verify-email', { replace: true });
        return;
      }
      const target = await resolveDestination(res.user.uid);
      navigate(target, { replace: true });
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkedGoogleLogin = async () => {
    setAuthError('');
    setBusy(true);
    try {
      const user = await signInWithLinkedGoogle();
      const target = await resolveDestination(user.uid);
      navigate(target, { replace: true });
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setResetSent(false);
    setBusy(true);
    try {
      await sendPasswordReset(email.trim());
      setResetSent(true);
    } catch (err) {
      setAuthError(mapLoginError(err));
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
            <h1 className="text-2xl font-display font-bold text-[#142B4A]">
              {stage === 'forgot_password'
                ? lang === 'fr'
                  ? 'Réinitialiser le mot de passe'
                  : 'Reset Password'
                : t.auth.loginTitle}
            </h1>
            <p className="text-sm text-slate-700 mt-1">
              {stage === 'forgot_password'
                ? lang === 'fr'
                  ? 'Recevez un lien sécurisé pour définir un nouveau mot de passe.'
                  : 'Receive a secure link to set a new password.'
                : t.auth.loginSubtitle}
            </p>
          </div>
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {authError}
          </div>
        )}

        {stage === 'credentials' ? (
          <div className="space-y-5">
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-800">{t.auth.password}</label>
                  <button
                    type="button"
                    onClick={() => {
                      setStage('forgot_password');
                      setAuthError('');
                      setResetSent(false);
                    }}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    {lang === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[46px]"
              >
                <Lock className="w-4 h-4" />
                <span>{busy ? t.common.loading : t.auth.signInBtn}</span>
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs font-medium text-slate-500">
                {lang === 'fr' ? 'Compte déjà créé et lié ?' : 'Account already created & linked?'}
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleLinkedGoogleLogin}
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-[#142B4A] bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[44px]"
            >
              <span>{t.auth.googleBtn}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            {resetSent && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                <MailCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'fr'
                    ? 'Si un compte correspond à cette adresse, un e-mail de réinitialisation vient d’être envoyé.'
                    : 'If an account matches this address, a password reset email has been sent.'}
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.email}</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy
                ? t.common.loading
                : lang === 'fr'
                ? 'Envoyer le lien de réinitialisation'
                : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStage('credentials');
                setAuthError('');
                setResetSent(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#142B4A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Retour à la connexion' : 'Back to sign in'}
            </button>
          </form>
        )}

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
