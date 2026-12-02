import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { useAuth } from '../contexts/AuthContext';
import { GlobalHeaderSearch } from '../components/search/GlobalHeaderSearch';

export const PublicLayout: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const { firebaseUser, isEmailVerified, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { to: '/professionals', label: t.nav.professionals },
    { to: '/entrepreneurs', label: t.nav.entrepreneurs },
    { to: '/companies', label: t.nav.companies },
    { to: '/services', label: t.nav.services },
    { to: '/jobs', label: t.nav.jobs },
  ];

  const isAuthenticated = Boolean(firebaseUser && isEmailVerified);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172033]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 xl:gap-6">
          <Link
            to="/"
            className="inline-flex items-center whitespace-nowrap shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            aria-label={t.brand}
          >
            <img
              src="/assets/aistudio/Impact_Connect_Logo_1f9ddd30.png"
              alt="Impact Connect"
              className="h-10 sm:h-11 w-auto object-contain"
            />
          </Link>

          <GlobalHeaderSearch
            idSuffix="desktop"
            className="hidden lg:block flex-1 max-w-[260px] xl:max-w-[340px]"
          />

          <nav className="hidden md:flex items-center gap-4 xl:gap-5 text-[13px] xl:text-sm font-semibold text-slate-800">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
                    isActive
                      ? 'text-[#142B4A] border-[#2563EB]'
                      : 'border-transparent text-slate-700 hover:text-[#142B4A]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => void signOut()}
                className="hidden md:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.signOut}
              </button>
            ) : (
              <Link
                to="/login"
                className="hidden md:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#142B4A] rounded-lg hover:bg-[#1e3d68] transition-colors whitespace-nowrap shrink-0"
              >
                {t.nav.login}
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-300 text-[#142B4A] hover:bg-slate-50"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Inline Global Search Bar for Mobile & Tablet */}
        <div className="lg:hidden border-t border-slate-100 bg-white/95 px-4 sm:px-6 py-2">
          <div className="max-w-[1280px] mx-auto">
            <GlobalHeaderSearch idSuffix="compact" className="w-full" />
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 py-4 space-y-1">
            <Link
              to="/"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.home}
            </Link>
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
              >
                {item.label}
              </Link>
            ))}
            <Link
              to="/portfolios"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.portfolios}
            </Link>
            <Link
              to="/about"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.about}
            </Link>
            <Link
              to="/contact"
              onClick={() => setMobileOpen(false)}
              className="flex items-center min-h-[44px] px-2 text-base font-medium text-slate-900 rounded-lg hover:bg-slate-50"
            >
              {t.nav.contact}
            </Link>
            <div className="pt-3 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLang('fr')}
                  className={`px-3 py-2 text-xs font-semibold rounded-md ${
                    lang === 'fr' ? 'bg-white text-[#142B4A] shadow-xs' : 'text-slate-700'
                  }`}
                >
                  FR
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-3 py-2 text-xs font-semibold rounded-md ${
                    lang === 'en' ? 'bg-white text-[#142B4A] shadow-xs' : 'text-slate-700'
                  }`}
                >
                  EN
                </button>
              </div>
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut();
                  }}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg"
                >
                  {t.nav.signOut}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-semibold text-[#142B4A] border border-slate-300 bg-white rounded-lg"
                  >
                    {t.nav.login}
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-semibold text-white bg-[#142B4A] rounded-lg"
                  >
                    {t.nav.register}
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-[#142B4A] text-slate-100 border-t border-slate-800 mt-16 sm:mt-20">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 sm:py-12 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
          <div className="space-y-3">
            <Link
              to="/"
              className="inline-flex items-center bg-white rounded-xl px-3.5 py-2 shadow-sm"
              aria-label={t.brand}
            >
              <img
                src="/assets/aistudio/Impact_Connect_Logo_1f9ddd30.png"
                alt="Impact Connect"
                className="h-11 w-auto object-contain"
              />
            </Link>
            <p className="text-sm text-slate-200 leading-relaxed">
              {lang === 'fr'
                ? 'Réseau professionnel international dédié aux talents, entrepreneurs, entreprises et membres de communautés.'
                : 'International professional network connecting verified talent, founders, companies, and community members.'}
            </p>
            <div className="inline-flex items-center gap-1 p-1 bg-white/15 rounded-lg">
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  lang === 'fr' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                }`}
              >
                Français
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  lang === 'en' ? 'bg-white text-[#142B4A]' : 'text-slate-100 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Répertoires' : 'Directories'}
            </div>
            <Link to="/professionals" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.professionals}
            </Link>
            <Link to="/entrepreneurs" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.entrepreneurs}
            </Link>
            <Link to="/companies" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.companies}
            </Link>
            <Link to="/services" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.services}
            </Link>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Opportunités & Projets' : 'Opportunities & Work'}
            </div>
            <Link to="/portfolios" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.portfolios}
            </Link>
            <Link to="/jobs" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.jobs}
            </Link>
            <Link to="/register" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.register}
            </Link>
            <Link to="/login" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.login}
            </Link>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="font-semibold text-white mb-3">
              {lang === 'fr' ? 'Institutionnel' : 'Platform'}
            </div>
            <Link to="/about" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.about}
            </Link>
            <Link to="/contact" className="block text-slate-100 hover:text-white hover:underline">
              {t.nav.contact}
            </Link>
            <Link to="/admin/login" className="block text-[#FCD34D] font-medium hover:underline">
              {t.nav.admin}
            </Link>
          </div>
        </div>
        <div className="border-t border-white/15">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex items-center justify-between text-xs text-slate-200">
            <span>© {new Date().getFullYear()} Impact Connect.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
