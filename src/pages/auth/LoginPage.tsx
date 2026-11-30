import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { loginSchema } from '../../schemas/validation';
import type { z } from 'zod';

type LoginForm = z.infer<typeof loginSchema>;

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, signInWithEmail, resetPassword } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [authError, setAuthError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const handleGoogle = async () => {
    setAuthError('');
    setBusy(true);
    try {
      await signInWithGoogle();
      navigate(from, { replace: true });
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

  const onSubmit = async (data: LoginForm) => {
    setAuthError('');
    setBusy(true);
    try {
      const user = await signInWithEmail(data.email, data.password);
      if (!user.emailVerified) {
        navigate('/verify-email', { replace: true });
      } else {
        navigate(from, { replace: true });
      }
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      const msg = err instanceof Error ? err.message : 'Sign in failed';
      if (code === 'auth/operation-not-allowed' || msg.includes('operation-not-allowed')) {
        setAuthError(t.auth.emailProviderHint);
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        msg.includes('invalid-credential')
      ) {
        setAuthError(t.auth.invalidCredentials);
      } else if (code === 'auth/too-many-requests' || msg.includes('too-many-requests')) {
        setAuthError(t.auth.tooManyRequests);
      } else {
        setAuthError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    const email = getValues('email');
    if (!email) {
      setAuthError(
        lang === 'fr'
          ? 'Saisissez votre adresse e-mail pour réinitialiser le mot de passe.'
          : 'Enter your email address first to reset your password.',
      );
      return;
    }
    setAuthError('');
    try {
      await resetPassword(email);
      setResetMessage(t.auth.resetSent);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Reset failed');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-8 sm:py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-6">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#142B4A]">{t.auth.loginTitle}</h1>
          <p className="text-sm text-slate-700 mt-1">{t.auth.loginSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full py-2.5 px-4 text-sm font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-[#0F172A] transition-colors flex items-center justify-center gap-2 disabled:opacity-60 min-h-[44px]"
        >
          <span>{t.auth.googleBtn}</span>
        </button>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-200 w-full" />
          <span className="bg-white px-3 text-xs font-medium text-slate-600 whitespace-nowrap">
            {t.auth.orEmail}
          </span>
          <div className="border-t border-slate-200 w-full" />
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-800 mb-1">
              {t.auth.email}
            </label>
            <input
              type="email"
              {...register('email')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
            {errors.email && <p className="text-xs font-medium text-red-700 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-xs font-semibold text-slate-800">{t.auth.password}</label>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                {t.auth.forgotPassword}
              </button>
            </div>
            <input
              type="password"
              {...register('password')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            />
            {errors.password && (
              <p className="text-xs font-medium text-red-700 mt-1">{errors.password.message}</p>
            )}
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {authError}
            </div>
          )}
          {resetMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800">
              {resetMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#142B4A] hover:bg-[#1e3d68] rounded-lg transition-colors disabled:opacity-60 min-h-[44px]"
          >
            {busy ? t.common.loading : t.auth.signInBtn}
          </button>
        </form>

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
