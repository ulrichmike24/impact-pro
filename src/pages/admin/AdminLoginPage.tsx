import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, KeyRound, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

export const AdminLoginPage: React.FC = () => {
  const {
    firebaseUser,
    isAdmin,
    adminCredentialConfigured,
    isEmailVerified,
    signInWithGoogle,
    verifyAndUnlockAdmin,
    setupAndUnlockAdminPassphrase,
    lockAdminSession,
    signOut,
  } = useAuth();
  const { lang } = useLanguage();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    lockAdminSession();
  }, [lockAdminSession]);

  const mapAdminError = (err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : '';

    if (msg === 'ADMIN_NOT_AUTHORIZED') {
      return lang === 'fr'
        ? 'Accès refusé : ce compte Google ne dispose pas des privilèges Super Admin.'
        : 'Access denied: this Google account does not have Super Admin privileges.';
    }
    if (msg === 'ADMIN_INVALID_PASSWORD') {
      return lang === 'fr'
        ? 'Identifiants ou mot de passe chiffré Super Admin incorrect.'
        : 'Incorrect Super Admin credentials or encrypted password.';
    }
    if (msg === 'ADMIN_EMAIL_MISMATCH') {
      return lang === 'fr'
        ? 'L’adresse e-mail saisie ne correspond pas au compte administrateur authentifié.'
        : 'Entered email does not match the authenticated administrator account.';
    }
    if (msg === 'ADMIN_PASSPHRASE_TOO_SHORT') {
      return lang === 'fr'
        ? 'Le mot de passe Super Admin doit contenir au moins 8 caractères.'
        : 'Super Admin password must be at least 8 characters long.';
    }
    if (msg === 'ADMIN_EMAIL_UNVERIFIED' || msg === 'ADMIN_GOOGLE_AUTH_REQUIRED') {
      return lang === 'fr'
        ? 'Veuillez d’abord vérifier votre compte Google Administrateur.'
        : 'Please verify your administrator Google account first.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return lang === 'fr'
        ? 'La fenêtre de vérification Google a été fermée.'
        : 'Google verification popup was closed.';
    }
    return msg || (lang === 'fr' ? 'Échec de la vérification.' : 'Verification failed.');
  };

  const handleVerifyUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password) {
      setErrorMsg(
        lang === 'fr'
          ? 'Veuillez saisir votre e-mail administrateur et votre mot de passe.'
          : 'Please enter your administrator email and password.',
      );
      return;
    }
    setBusy(true);
    try {
      await verifyAndUnlockAdmin({ email: email.trim(), password });
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSetupPassphrase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim()) {
      setErrorMsg(lang === 'fr' ? 'Confirmez votre adresse e-mail administrateur.' : 'Confirm your administrator email.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg(
        lang === 'fr'
          ? 'Le mot de passe Super Admin doit contenir au moins 8 caractères.'
          : 'Super Admin password must be at least 8 characters.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(
        lang === 'fr'
          ? 'Les deux mots de passe ne correspondent pas.'
          : 'Passwords do not match.',
      );
      return;
    }
    setBusy(true);
    try {
      await setupAndUnlockAdminPassphrase({ email: email.trim(), passphrase: password });
      navigate('/admin', { replace: true });
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAdminIdentity = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(mapAdminError(err));
    } finally {
      setBusy(false);
    }
  };

  const isGoogleVerifiedAdmin = Boolean(firebaseUser && isEmailVerified && isAdmin);
  const showFirstRunSetup = Boolean(isGoogleVerifiedAdmin && adminCredentialConfigured === false);
  const showAdminPasswordUnlock = Boolean(isGoogleVerifiedAdmin && adminCredentialConfigured === true);

  return (
    <div className="max-w-md mx-auto px-4 py-10 sm:py-16">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#142B4A] text-[#FCD34D] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#142B4A]">
              {lang === 'fr' ? 'Accès sécurisé Super Admin' : 'Super Admin Security Gate'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-700 mt-1">
              {lang === 'fr'
                ? 'Vérification Google Auth et contrôle chiffré PBKDF2-SHA-256 requis avant tout accès.'
                : 'Google Auth verification and PBKDF2-SHA-256 encrypted credential check required.'}
            </p>
          </div>
        </div>

        {firebaseUser && isEmailVerified && !isAdmin && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
            <div className="font-semibold">
              {lang === 'fr'
                ? 'Compte connecté non autorisé pour l’espace Super Admin.'
                : 'Signed-in account is not authorized for Super Admin access.'}
            </div>
            <p>
              {lang === 'fr'
                ? 'Déconnectez-vous ou authentifiez-vous avec le compte Google Super Admin autorisé.'
                : 'Sign out or authenticate with an authorized Super Admin Google account.'}
            </p>
            <button
              type="button"
              onClick={() => void signOut()}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 rounded-lg text-[#142B4A] hover:bg-amber-100"
            >
              {lang === 'fr' ? 'Changer de compte' : 'Switch account'}
            </button>
          </div>
        )}

        {!isGoogleVerifiedAdmin ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed">
              {lang === 'fr'
                ? 'Étape 1/2 : Vérifiez votre identité administrateur via Google Auth avant de saisir vos identifiants chiffrés Super Admin.'
                : 'Step 1/2: Verify your administrator identity with Google Auth before entering your encrypted Super Admin credentials.'}
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleAdminIdentity}
              disabled={busy}
              className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[46px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Vérification Google…'
                  : 'Verifying Google…'
                : lang === 'fr'
                ? 'Continuer avec Google (Administrateur)'
                : 'Continue with Google (Administrator)'}
            </button>
          </div>
        ) : showFirstRunSetup ? (
          <form onSubmit={handleSetupPassphrase} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-[#1D4ED8]" />
                {lang === 'fr'
                  ? 'Configuration initiale du mot de passe chiffré'
                  : 'Initial encrypted Super Admin password setup'}
              </div>
              <p>
                {lang === 'fr'
                  ? 'Identité Google vérifiée. Saisissez votre e-mail administrateur et définissez le mot de passe d’accès chiffré qui protégera l’interface Super Admin.'
                  : 'Google identity verified. Enter your administrator email and set the encrypted access password protecting the Super Admin console.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Adresse e-mail Super Admin' : 'Super Admin Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Nouveau mot de passe Super Admin (min. 8 caractères)' : 'New Super Admin Password (min. 8 chars)'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Confirmer le mot de passe' : 'Confirm Password'}
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Chiffrement et vérification…'
                  : 'Encrypting & verifying…'
                : lang === 'fr'
                ? 'Enregistrer la clé et accéder'
                : 'Save encrypted key & enter'}
            </button>
          </form>
        ) : showAdminPasswordUnlock ? (
          <form onSubmit={handleVerifyUnlock} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#142B4A] shrink-0" />
              <span>
                {lang === 'fr'
                  ? 'Étape 2/2 : Confirmez vos identifiants Super Admin pour déverrouiller cette session.'
                  : 'Step 2/2: Confirm your Super Admin credentials to unlock this session.'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'E-mail Super Admin' : 'Super Admin Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1">
                {lang === 'fr' ? 'Mot de passe Super Admin' : 'Super Admin Password'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                required
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {busy
                ? lang === 'fr'
                  ? 'Vérification chiffrée…'
                  : 'Verifying credentials…'
                : lang === 'fr'
                ? 'Vérifier et déverrouiller Super Admin'
                : 'Verify & Unlock Super Admin'}
            </button>
          </form>
        ) : (
          <div className="text-xs text-slate-600">
            {lang === 'fr' ? 'Chargement de la vérification administrateur…' : 'Loading administrator verification…'}
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-[#142B4A]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {lang === 'fr' ? 'Retour à l’accueil' : 'Back to home'}
          </Link>
          <span className="text-slate-500 font-mono">PBKDF2-SHA256</span>
        </div>
      </div>
    </div>
  );
};
