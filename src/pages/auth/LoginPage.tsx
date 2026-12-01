import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, KeyRound, Lock, ShieldCheck, Smartphone } from 'lucide-react';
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

type LoginStage = 'credentials' | 'totp_verify' | 'totp_setup' | 'link_google';

export const LoginPage: React.FC = () => {
  const {
    firebaseUser,
    jwtUser,
    isEmailVerified,
    loginJwtAccount,
    verifyJwt2FAChallenge,
    verifyJwt2FASetup,
    linkGoogleToCurrentJwt,
    signInWithLinkedGoogle,
  } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [stage, setStage] = useState<LoginStage>(
    jwtUser && (!firebaseUser || !isEmailVerified) ? 'link_google' : 'credentials',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [manualKey, setManualKey] = useState('');
  const [totpCode, setTotpCode] = useState('');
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
    if (msg === 'INVALID_CREDENTIALS') {
      return lang === 'fr'
        ? 'Adresse e-mail ou mot de passe incorrect.'
        : 'Invalid email address or password.';
    }
    if (msg === 'ACCOUNT_TEMPORARILY_LOCKED') {
      return lang === 'fr'
        ? 'Compte temporairement verrouillé après plusieurs tentatives échouées. Réessayez dans 15 minutes.'
        : 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.';
    }
    if (msg === 'INVALID_2FA_CODE') {
      return lang === 'fr'
        ? 'Code 2FA ou code de récupération invalide.'
        : 'Invalid 2FA or recovery code.';
    }
    if (msg === 'INVALID_OR_EXPIRED_CHALLENGE' || msg === 'INVALID_OR_EXPIRED_SETUP_TOKEN') {
      return lang === 'fr'
        ? 'La vérification 2FA a expiré. Reconnectez-vous.'
        : '2FA verification expired. Please sign in again.';
    }
    if (msg === 'ACCOUNT_CREATION_REQUIRED') {
      return lang === 'fr'
        ? 'Aucun compte trouvé. Créez d’abord votre compte avec e-mail, mot de passe fort et 2FA avant d’utiliser Google.'
        : 'No account found. Create your account with email, strong password, and 2FA before using Google.';
    }
    if (msg === 'TWO_FACTOR_SETUP_REQUIRED') {
      return lang === 'fr'
        ? 'Connectez-vous d’abord par e-mail et mot de passe pour finaliser la configuration 2FA.'
        : 'Please sign in with email and password first to complete 2FA setup.';
    }
    if (msg === 'GOOGLE_ALREADY_LINKED_TO_OTHER') {
      return lang === 'fr'
        ? 'Ce compte Google est déjà associé à un autre utilisateur.'
        : 'This Google account is already linked to another user.';
    }
    if (msg === 'TOO_MANY_REQUESTS') return t.auth.tooManyRequests;
    return msg || (lang === 'fr' ? 'Échec de connexion.' : 'Sign-in failed.');
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      const res = await loginJwtAccount({ email: email.trim(), password });
      if ('requires2FASetup' in res) {
        setSetupToken(res.setupToken);
        setQrCodeDataUrl(res.qrCodeDataUrl);
        setManualKey(res.manualKey);
        setStage('totp_setup');
      } else {
        setChallengeToken(res.challengeToken);
        setStage('totp_verify');
      }
      setTotpCode('');
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      await verifyJwt2FAChallenge({ challengeToken, code: totpCode });
      if (firebaseUser && isEmailVerified) {
        const target = await resolveDestination(firebaseUser.uid);
        navigate(target, { replace: true });
      } else {
        setStage('link_google');
      }
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerify2FASetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setBusy(true);
    try {
      await verifyJwt2FASetup({ setupToken, code: totpCode });
      if (firebaseUser && isEmailVerified) {
        const target = await resolveDestination(firebaseUser.uid);
        navigate(target, { replace: true });
      } else {
        setStage('link_google');
      }
    } catch (err) {
      setAuthError(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGoogleAfterJwt = async () => {
    setAuthError('');
    setBusy(true);
    try {
      const res = await linkGoogleToCurrentJwt();
      const target = await resolveDestination(res.firebaseUser.uid);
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
      const res = await signInWithLinkedGoogle();
      if (res.status === 'requires_2fa') {
        setChallengeToken(res.challengeToken);
        setStage('totp_verify');
        setTotpCode('');
        return;
      }
      const target = await resolveDestination(res.firebaseUser.uid);
      navigate(target, { replace: true });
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
            <h1 className="text-2xl font-display font-bold text-[#142B4A]">{t.auth.loginTitle}</h1>
            <p className="text-sm text-slate-700 mt-1">{t.auth.loginSubtitle}</p>
          </div>
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
            {authError}
          </div>
        )}

        {stage === 'credentials' && (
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
                <label className="block text-xs font-semibold text-slate-800 mb-1">{t.auth.password}</label>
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
        )}

        {stage === 'totp_verify' && (
          <form onSubmit={handleVerify2FA} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[#1D4ED8]" />
                {lang === 'fr' ? 'Vérification 2FA (JWT) requise' : '2FA (JWT) Verification Required'}
              </div>
              <p>
                {lang === 'fr'
                  ? 'Saisissez le code à 6 chiffres de votre application d’authentification ou un code de récupération.'
                  : 'Enter the 6-digit code from your authenticator app or a recovery code.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Code 2FA ou code de récupération' : '2FA or recovery code'}
              </label>
              <input
                type="text"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000 / ABCD-EFGH"
                className="w-full px-3 py-2.5 text-center font-mono text-base tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
                autoFocus
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy ? t.common.loading : lang === 'fr' ? 'Valider le code 2FA' : 'Verify 2FA Code'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStage('credentials');
                setAuthError('');
                setTotpCode('');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#142B4A]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Revenir à la saisie e-mail / mot de passe' : 'Back to email & password'}
            </button>
          </form>
        )}

        {stage === 'totp_setup' && (
          <form onSubmit={handleVerify2FASetup} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
                {lang === 'fr' ? 'Finalisez l’activation 2FA' : 'Complete 2FA Activation'}
              </div>
              <p>
                {lang === 'fr'
                  ? 'Scannez ce QR code puis saisissez le code à 6 chiffres pour obtenir votre session JWT.'
                  : 'Scan this QR code and enter the 6-digit code to obtain your JWT session.'}
              </p>
            </div>

            {qrCodeDataUrl && (
              <div className="flex flex-col items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <img src={qrCodeDataUrl} alt="QR Code 2FA" className="w-40 h-40 rounded bg-white p-1 border" />
                <div className="text-[11px] font-mono text-slate-700 break-all">{manualKey}</div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Code à 6 chiffres' : '6-digit code'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full px-3 py-2.5 text-center font-mono text-lg tracking-widest border border-slate-300 rounded-lg"
                required
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg disabled:opacity-60 min-h-[46px]"
            >
              {busy ? t.common.loading : lang === 'fr' ? 'Activer la 2FA et continuer' : 'Activate 2FA & Continue'}
            </button>
          </form>
        )}

        {stage === 'link_google' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-950 space-y-1.5">
              <div className="font-semibold flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-700" />
                {lang === 'fr' ? 'Authentification JWT + 2FA validée' : 'JWT + 2FA Authentication Verified'}
              </div>
              <p>
                {lang === 'fr'
                  ? 'Cliquez ci-dessous pour ouvrir votre session Google sécurisée et accéder aux répertoires et à votre tableau de bord Cloud Firestore.'
                  : 'Click below to link your verified Google session and open Cloud Firestore directories and your dashboard.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleLinkGoogleAfterJwt}
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy ? t.common.loading : t.auth.googleBtn}
            </button>
          </div>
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
