import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  User,
  Briefcase,
  Building2,
  FolderKanban,
  Wrench,
  Award,
  GraduationCap,
  FileText,
  Bookmark,
  BarChart3,
  Bell,
  Shield,
  Lock,
  Users,
  PlusCircle,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

export type DashboardSpace = 'professional' | 'entrepreneur' | 'company' | 'admin';

export const DashboardLayout: React.FC<{
  activeSpace: DashboardSpace;
}> = ({ activeSpace }) => {
  const { userAccount, firebaseUser, isAdmin, signOut } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const proItems = [
    { to: '/dashboard', label: t.dashboard.overview, icon: LayoutDashboard, end: true },
    { to: '/dashboard/profile', label: t.dashboard.editProfile, icon: User },
    { to: '/dashboard/skills', label: t.dashboard.skills, icon: Award },
    { to: '/dashboard/experience', label: t.dashboard.experience, icon: Briefcase },
    { to: '/dashboard/education', label: t.dashboard.education, icon: GraduationCap },
    { to: '/dashboard/portfolio', label: t.dashboard.portfolio, icon: FolderKanban },
    { to: '/dashboard/services', label: t.dashboard.services, icon: Wrench },
    { to: '/dashboard/applications', label: t.dashboard.applications, icon: FileText },
    { to: '/dashboard/saved', label: t.dashboard.savedJobs, icon: Bookmark },
    { to: '/dashboard/analytics', label: t.dashboard.analytics, icon: BarChart3 },
    { to: '/dashboard/notifications', label: t.dashboard.notifications, icon: Bell },
    { to: '/dashboard/privacy', label: t.dashboard.privacy, icon: Lock },
  ];

  const entrepreneurItems = [
    { to: '/dashboard/entrepreneur', label: t.dashboard.overview, icon: LayoutDashboard, end: true },
    { to: '/dashboard/profile', label: t.dashboard.businessProfile, icon: User },
    { to: '/dashboard/services', label: t.dashboard.services, icon: Wrench },
    { to: '/dashboard/portfolio', label: t.dashboard.portfolio, icon: FolderKanban },
    { to: '/dashboard/saved', label: t.dashboard.savedProfiles, icon: Bookmark },
    { to: '/dashboard/analytics', label: t.dashboard.analytics, icon: BarChart3 },
    { to: '/dashboard/notifications', label: t.dashboard.notifications, icon: Bell },
    { to: '/dashboard/privacy', label: t.dashboard.privacy, icon: Settings },
  ];

  const companyItems = [
    { to: '/dashboard/company', label: t.dashboard.overview, icon: LayoutDashboard, end: true },
    { to: '/dashboard/company/manage', label: t.dashboard.companyProfile, icon: Building2 },
    { to: '/dashboard/company/team', label: t.dashboard.teamMembers, icon: Users },
    { to: '/dashboard/company/jobs/new', label: t.dashboard.publishJob, icon: PlusCircle },
    { to: '/dashboard/company/jobs', label: t.dashboard.manageJobs, icon: Briefcase },
    { to: '/dashboard/company/applications', label: t.dashboard.companyApps, icon: FileText },
    { to: '/professionals', label: t.dashboard.discoverPros, icon: User },
    { to: '/dashboard/notifications', label: t.dashboard.notifications, icon: Bell },
  ];

  const adminItems = [
    { to: '/admin', label: t.dashboard.overview, icon: Shield, end: true },
    { to: '/admin/users', label: lang === 'fr' ? 'Utilisateurs' : 'Users', icon: Users },
    { to: '/admin/moderation', label: lang === 'fr' ? 'Modération & Offres' : 'Moderation & Jobs', icon: Briefcase },
    { to: '/admin/verifications', label: lang === 'fr' ? 'Vérifications & Signalements' : 'Verifications & Reports', icon: Award },
    { to: '/admin/taxonomy', label: lang === 'fr' ? 'Catégories & Compétences' : 'Categories & Skills', icon: FolderKanban },
    { to: '/admin/audit', label: lang === 'fr' ? 'Journal d’audit' : 'Audit Logs', icon: FileText },
  ];

  const navItems =
    activeSpace === 'admin'
      ? adminItems
      : activeSpace === 'company'
      ? companyItems
      : activeSpace === 'entrepreneur'
      ? entrepreneurItems
      : proItems;

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex overflow-x-hidden">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] max-w-[85vw] bg-[#142B4A] text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 sm:px-5 flex items-center justify-between border-b border-white/15">
          <Link
            to="/"
            className="inline-flex items-center bg-white rounded-lg px-2.5 py-1 shadow-xs whitespace-nowrap"
            aria-label={t.brand}
          >
            <img
              src="/assets/aistudio/Impact_Connect_Logo_1f9ddd30.png"
              alt="Impact Connect"
              className="h-9 w-auto object-contain"
            />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-100 hover:bg-white/10"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Space Switcher */}
        <div className="px-4 py-3 border-b border-white/15 space-y-1.5">
          <div className="text-xs font-medium text-slate-200 px-1">
            {lang === 'fr' ? 'Espace actif' : 'Active workspace'}
          </div>
          <div className="grid grid-cols-2 gap-1">
            <Link
              to="/dashboard"
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-center whitespace-nowrap truncate ${
                activeSpace === 'professional'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {lang === 'fr' ? 'Professionnel' : 'Professional'}
            </Link>
            <Link
              to="/dashboard/entrepreneur"
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-center whitespace-nowrap truncate ${
                activeSpace === 'entrepreneur'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              Entrepreneur
            </Link>
            <Link
              to="/dashboard/company"
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-center whitespace-nowrap truncate ${
                activeSpace === 'company'
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {lang === 'fr' ? 'Entreprise' : 'Company'}
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium text-center whitespace-nowrap truncate ${
                  activeSpace === 'admin'
                    ? 'bg-[#D4A64A] text-[#142B4A] font-semibold'
                    : 'bg-white/5 text-[#D4A64A] hover:bg-white/10'
                }`}
              >
                Super Admin
              </Link>
            )}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'text-slate-100 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/15 space-y-3">
          <div className="text-xs font-medium text-slate-100 truncate">
            {userAccount ? `${userAccount.firstName} ${userAccount.lastName}` : firebaseUser?.email}
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
              className="px-3 py-2 text-xs font-semibold bg-white/15 hover:bg-white/20 text-white rounded-md"
            >
              {lang === 'fr' ? 'EN' : 'FR'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-white/10 hover:bg-white/20 rounded-md"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t.nav.signOut}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-300 text-[#142B4A] hover:bg-slate-50 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-[#142B4A] truncate">
              {activeSpace === 'admin'
                ? t.dashboard.adminSpace
                : activeSpace === 'company'
                ? t.dashboard.companySpace
                : activeSpace === 'entrepreneur'
                ? t.dashboard.entrepreneurSpace
                : t.dashboard.proSpace}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#142B4A] border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {lang === 'fr' ? 'Portail public' : 'Public Portal'}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1200px] w-full mx-auto min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
