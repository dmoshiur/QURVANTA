import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  CheckCheck,
  CloudOff,
  Download,
  Globe,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { NotificationEntity } from '@qurvanta/shared';
import { useAuth } from '../../contexts/AuthContext';
import { useAudio } from '../../contexts/AudioContext';
import { useOffline } from '../../contexts/OfflineContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { BrandLogo } from '../brand/BrandLogo';
import { PersistentAudioBar } from '../audio/PersistentAudioBar';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: string | number;
}

export function AppShell() {
  const { user, logout, updateProfile } = useAuth();
  const { language, setLanguage, languages, t } = useI18n();
  const { resolved: theme, toggle: toggleTheme } = useTheme();
  const { online, syncing, stats, syncNow } = useOffline();
  const { currentTrack } = useAudio();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationEntity[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user || !online) return;
    let active = true;
    api
      .get<{ notifications: NotificationEntity[]; unreadCount: number }>('/api/notifications')
      .then((res) => {
        if (active) {
          setNotifications(res.notifications);
          setUnreadCount(res.unreadCount);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, online]);

  const markAllRead = async () => {
    try {
      await api.post('/api/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleLanguageChange = async (code: typeof language) => {
    setLanguage(code);
    setLangOpen(false);
    if (user && online) {
      await updateProfile({ preferredLanguage: code }).catch(() => undefined);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const primaryNav: NavItem[] = [
    ...(user
      ? [{ to: '/dashboard', label: t.nav.dashboard, icon: <LayoutDashboard className="h-4 w-4" /> }]
      : []),
    { to: '/courses', label: t.nav.courses, icon: <BookOpen className="h-4 w-4" /> },
    { to: '/alphabet', label: t.nav.alphabet, icon: <Sparkles className="h-4 w-4" /> },
    { to: '/quran', label: t.nav.quran, icon: <BookMarked className="h-4 w-4" /> },
    { to: '/tajweed', label: t.nav.tajweed, icon: <Award className="h-4 w-4" /> },
    { to: '/quizzes', label: t.nav.quizzes, icon: <HelpCircle className="h-4 w-4" /> },
    { to: '/recordings', label: t.nav.recordings, icon: <Mic className="h-4 w-4" /> },
    {
      to: '/offline',
      label: t.nav.offline,
      icon: <Download className="h-4 w-4" />,
      badge: stats.pendingSyncCount > 0 ? stats.pendingSyncCount : undefined,
    },
  ];

  const portalNav: NavItem[] = [];
  if (user && ['teacher', 'admin', 'super_admin'].includes(user.role)) {
    portalNav.push({ to: '/teacher', label: t.nav.teacher, icon: <GraduationCap className="h-4 w-4" /> });
  }
  if (user && ['parent', 'admin', 'super_admin'].includes(user.role)) {
    portalNav.push({ to: '/parent', label: t.nav.parent, icon: <Users className="h-4 w-4" /> });
  }
  if (user && ['admin', 'super_admin'].includes(user.role)) {
    portalNav.push({ to: '/admin', label: t.nav.admin, icon: <ShieldCheck className="h-4 w-4" /> });
  }

  const renderLinks = (items: NavItem[], onSelect?: () => void) =>
    items.map((item) => (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={onSelect}
        className={({ isActive }) =>
          `flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
            isActive
              ? 'border border-[#c89b3c]/35 bg-[#0a543d] text-[#f8f5ee] shadow-sm'
              : 'border border-transparent text-emerald-100/80 hover:bg-white/8 hover:text-white'
          }`
        }
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 text-[#e2be69]">{item.icon}</span>
          <span className="truncate">{item.label}</span>
        </span>
        {item.badge !== undefined && (
          <span className="rounded-full bg-[#c89b3c] px-1.5 py-0.5 text-[10px] font-bold text-[#05271c]">
            {item.badge}
          </span>
        )}
      </NavLink>
    ));

  return (
    <div className="min-h-screen w-full min-w-0 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop fixed emerald sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#c89b3c]/20 bg-[#063b2b] text-[#f8f5ee] xl:flex">
        <div className="pattern-islamic border-b border-[#c89b3c]/20 px-4 py-4">
          <Link to={user ? '/dashboard' : '/'}>
            <BrandLogo size="md" showTagline inverted />
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {renderLinks(primaryNav)}
          {portalNav.length > 0 && (
            <div className="pt-4">
              <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#e2be69]/75">
                Portals & Management
              </div>
              <div className="space-y-1">{renderLinks(portalNav)}</div>
            </div>
          )}
        </nav>

        <div className="border-t border-white/10 p-3">
          {user ? (
            <div className="space-y-1.5">
              <NavLink
                to="/settings"
                className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs hover:bg-white/8"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#c89b3c]/50 bg-[#0b6b4f] font-bold text-[#f8f5ee]">
                  {user.displayName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">{user.displayName}</div>
                  <div className="truncate text-[11px] capitalize text-emerald-200/75">
                    {user.role.replace('_', ' ')}
                  </div>
                </div>
                <Settings className="h-4 w-4 text-emerald-200/70" />
              </NavLink>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-emerald-100/80 hover:bg-white/8 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t.nav.signOut}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Link
                to="/auth?mode=register"
                className="rounded-xl bg-[#c89b3c] px-3 py-2 text-center text-sm font-semibold text-[#05271c] hover:bg-[#d7aa4c]"
              >
                {t.nav.getStarted}
              </Link>
              <Link
                to="/auth?mode=login"
                className="rounded-xl border border-white/20 px-3 py-2 text-center text-xs font-medium text-emerald-50 hover:bg-white/10"
              >
                {t.nav.signIn}
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 xl:hidden">
          <div
            className="fixed inset-0 bg-black/55"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside id="app-mobile-navigation" aria-label="Main navigation" className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-[#063b2b] text-[#f8f5ee] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
              <BrandLogo size="sm" showTagline inverted />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-emerald-100 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {renderLinks(primaryNav, () => setMobileMenuOpen(false))}
              {portalNav.length > 0 && (
                <div className="pt-4">
                  <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#e2be69]/75">
                    Portals
                  </div>
                  {renderLinks(portalNav, () => setMobileMenuOpen(false))}
                </div>
              )}
              {user && (
                <div className="pt-4">
                  <NavLink
                    to="/settings"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-emerald-100/85 hover:bg-white/10"
                  >
                    <Settings className="h-4 w-4 text-[#e2be69]" />
                    {t.nav.settings}
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleLogout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-emerald-100/85 hover:bg-white/10"
                  >
                    <LogOut className="h-4 w-4 text-[#e2be69]" />
                    {t.nav.signOut}
                  </button>
                </div>
              )}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="xl:pl-64">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 flex min-h-14 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-2 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
              aria-controls="app-mobile-navigation"
              className="rounded-lg p-2 text-[#233830] hover:bg-[#f2ede2] xl:hidden dark:text-emerald-100 dark:hover:bg-[#112a22]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to={user ? '/dashboard' : '/'} className="min-w-0 xl:hidden">
              <BrandLogo size="sm" />
            </Link>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Online / Offline Sync Pill */}
            <button
              type="button"
              onClick={() => (online && user ? void syncNow(false) : navigate('/offline'))}
              title={online ? t.offline.syncNow : t.offline.offlineMode}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                online
                  ? stats.pendingSyncCount > 0
                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-200'
                    : 'border-emerald-700/20 bg-emerald-700/8 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              }`}
            >
              {syncing ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <CloudOff className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {syncing
                  ? t.offline.syncing
                  : !online
                    ? t.offline.offlineMode
                    : stats.pendingSyncCount > 0
                      ? `${stats.pendingSyncCount} ${t.offline.pendingChanges}`
                      : t.offline.online}
              </span>
            </button>

            {/* 6-Language Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLangOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-label="Select interface language"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
              >
                <Globe className="h-3.5 w-3.5 text-[#0b6b4f] dark:text-[#e2be69]" />
                <span>{languages.find((l) => l.code === language)?.native || 'English'}</span>
              </button>
              {langOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLangOpen(false)} />
                  <div className="surface-card absolute left-0 right-auto z-50 mt-1.5 w-48 rounded-xl p-1.5 shadow-xl md:left-auto md:right-0">
                    {languages.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => void handleLanguageChange(l.code)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                          l.code === language
                            ? 'bg-[#063b2b] font-semibold text-[#f8f5ee] dark:bg-[#0d6f52]'
                            : 'hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <span>{l.native}</span>
                        <span className="opacity-70">{l.english}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle dark or light theme"
              className="rounded-xl border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-subtle)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[#e2be69]" />
              ) : (
                <Moon className="h-4 w-4 text-[#063b2b]" />
              )}
            </button>

            {/* Notifications */}
            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setLangOpen(false);
                  }}
                  aria-label="Notifications"
                  className="relative rounded-xl border border-[var(--border-subtle)] p-1.5 hover:bg-[var(--bg-subtle)]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c89b3c] px-1 text-[10px] font-bold text-[#05271c]">
                      {unreadCount}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                    <div className="surface-card absolute right-0 z-50 mt-1.5 w-80 max-w-[90vw] rounded-2xl p-3 shadow-xl">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-xs font-semibold">Notifications</span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllRead}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0b6b4f] hover:underline dark:text-[#e2be69]"
                          >
                            <CheckCheck className="h-3 w-3" /> Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 space-y-1.5 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <div className="py-6 text-center text-xs text-[var(--text-secondary)]">
                            No notifications yet.
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                if (n.link) navigate(n.link);
                              }}
                              className={`block w-full rounded-xl p-2.5 text-left text-xs transition-colors hover:bg-[var(--bg-subtle)] ${
                                n.read ? 'opacity-70' : 'bg-[#0b6b4f]/8 dark:bg-emerald-500/10'
                              }`}
                            >
                              <div className="font-semibold">{n.title}</div>
                              <div className="mt-0.5 text-[var(--text-secondary)]">{n.message}</div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {!user && (
              <Link
                to="/auth?mode=login"
                className="rounded-xl bg-[#063b2b] px-3 py-1.5 text-xs font-semibold text-[#f8f5ee] hover:bg-[#084e39] dark:bg-[#0d6f52]"
              >
                {t.nav.signIn}
              </Link>
            )}
          </div>
        </header>

        {/* Page Container */}
        <main
          className={`mx-auto w-full min-w-0 max-w-6xl px-3 py-5 sm:px-6 sm:py-7 ${
            currentTrack ? 'pb-40 xl:pb-24' : 'pb-24 xl:pb-10'
          }`}
        >
          <Outlet />
        </main>
      </div>

      {/* Persistent Global Audio Player Bar */}
      <PersistentAudioBar />

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-1 backdrop-blur-sm xl:hidden">
        {[
          { to: user ? '/dashboard' : '/courses', label: user ? t.nav.dashboard : t.nav.courses, icon: <LayoutDashboard className="h-4 w-4" /> },
          { to: '/alphabet', label: t.nav.alphabet, icon: <Sparkles className="h-4 w-4" /> },
          { to: '/quran', label: t.nav.quran, icon: <BookMarked className="h-4 w-4" /> },
          { to: '/quizzes', label: t.nav.quizzes, icon: <HelpCircle className="h-4 w-4" /> },
          { to: '/offline', label: t.nav.offline, icon: <Download className="h-4 w-4" /> },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            aria-label={item.label}
            title={item.label}
            className={({ isActive }) =>
              `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[9px] font-medium leading-tight ${
                isActive ? 'text-[#063b2b] dark:text-[#e5c169]' : 'text-[var(--text-secondary)]'
              }`
            }
          >
            {item.icon}
            <span className="w-full max-w-full whitespace-normal break-words text-center leading-tight">{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
