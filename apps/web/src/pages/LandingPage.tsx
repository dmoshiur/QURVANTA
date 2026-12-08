import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Globe,
  GraduationCap,
  Mic,
  Moon,
  Menu,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useI18n } from '../i18n';
import { BrandLogo } from '../components/brand/BrandLogo';
import { Badge, Button, Card } from '../components/ui/Primitives';

const LEVELS_PREVIEW = [
  { num: '01', en: 'Arabic Alphabet', ar: 'ا ب ت ث', desc: 'All 28 letters, names & Makharij cues' },
  { num: '02', en: 'Letter Forms', ar: 'عـ ـعـ ـع', desc: 'Initial, medial, final & non-connectors' },
  { num: '03', en: 'Harakat & Madd', ar: 'بَ بِ بُ بٌ', desc: 'Fatha, Kasra, Damma, Tanween, Sukoon, Shaddah' },
  { num: '04', en: 'Word Formation', ar: 'خَلَقَ • نُورٌ', desc: 'Two- & three-letter connected reading' },
  { num: '05', en: 'Sentence Reading', ar: 'ٱلشَّمۡسُ', desc: 'Sun/Moon Al- & word-by-word fluency' },
  { num: '06', en: 'Quran Reading', ar: 'ٱلۡفَاتِحَة', desc: 'Verified Uthmani verses & short Surahs' },
  { num: '07', en: 'Tajweed & Makharij', ar: 'إِظْهَار • مَدّ', desc: 'Classical rules with scholar review workflow' },
  { num: '08', en: 'Advanced Recitation', ar: 'ٱلۡمُلۡك', desc: 'Continuous Surahs & teacher rubric review' },
];

export default function LandingPage() {
  const { user, authConfig } = useAuth();
  const { t, language, setLanguage, languages } = useI18n();
  const { resolved: theme, toggle: toggleTheme } = useTheme();
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2 sm:px-6 lg:flex-nowrap lg:gap-x-3">
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <Link to="/" aria-label="QURVANTA home" className="min-w-0">
              <BrandLogo size="md" showTagline taglineClassName="hidden lg:block" />
            </Link>
            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileNavOpen}
              aria-controls="landing-mobile-navigation"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] lg:hidden"
            >
              {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>

          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-2 text-sm font-medium text-[var(--text-secondary)] lg:flex lg:gap-4 xl:gap-6">
            <Link to="/courses" className="hover:text-[#063b2b] dark:hover:text-[#e5c169]">
              {t.nav.courses}
            </Link>
            <Link to="/alphabet" className="hover:text-[#063b2b] dark:hover:text-[#e5c169]">
              {t.nav.alphabet}
            </Link>
            <Link to="/quran" className="hover:text-[#063b2b] dark:hover:text-[#e5c169]">
              {t.nav.quran}
            </Link>
            <Link to="/tajweed" className="hover:text-[#063b2b] dark:hover:text-[#e5c169]">
              {t.nav.tajweed}
            </Link>
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="h-9 w-20 max-w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-medium"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.native}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[#e2be69]" />
              ) : (
                <Moon className="h-4 w-4 text-[#063b2b]" />
              )}
            </button>
            {user ? (
              <Link to="/dashboard" className="min-w-0">
                <Button size="sm" className="max-w-32 px-2.5 text-center leading-tight">
                  {t.nav.dashboard}
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/auth?mode=login" className="hidden min-w-0 sm:inline-flex">
                  <Button variant="outline" size="sm" className="px-2.5">
                    {t.nav.signIn}
                  </Button>
                </Link>
                <Link to="/auth?mode=register" className="min-w-0">
                  <Button size="sm" className="max-w-28 px-2.5 text-center leading-tight">
                    {t.nav.getStarted}
                  </Button>
                </Link>
              </>
            )}
          </div>

          {mobileNavOpen && (
            <nav
              id="landing-mobile-navigation"
              aria-label="Main navigation"
              className="flex basis-full flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-subtle)] pt-2 text-sm font-medium text-[var(--text-secondary)] lg:hidden"
            >
              <Link to="/courses" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#063b2b] dark:hover:text-[#e5c169]">
                {t.nav.courses}
              </Link>
              <Link to="/alphabet" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#063b2b] dark:hover:text-[#e5c169]">
                {t.nav.alphabet}
              </Link>
              <Link to="/quran" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#063b2b] dark:hover:text-[#e5c169]">
                {t.nav.quran}
              </Link>
              <Link to="/tajweed" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#063b2b] dark:hover:text-[#e5c169]">
                {t.nav.tajweed}
              </Link>
              {!user && (
                <Link to="/auth?mode=login" onClick={() => setMobileNavOpen(false)} className="py-1 hover:text-[#063b2b] dark:hover:text-[#e5c169]">
                  {t.nav.signIn}
                </Link>
              )}
            </nav>
          )}
        </div>
      </header>

      {/* Hero Section */}
      <section className="pattern-islamic relative border-b border-[#c89b3c]/25 bg-[#063b2b] text-[#f8f5ee]">
        <div className="mx-auto grid min-w-0 max-w-6xl items-center gap-8 px-4 py-10 sm:gap-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:py-20">
          <div className="min-w-0 space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#c89b3c]/40 bg-[#04281d]/70 px-3.5 py-1 text-[11px] font-semibold tracking-[0.12em] text-[#e5c169]">
              <Sparkles className="h-3.5 w-3.5" />
              {t.hero.eyebrow}
            </div>

            <h1 className="w-full max-w-3xl break-words text-[clamp(1.875rem,5vw,3rem)] font-bold leading-[1.08] tracking-tight">
              {t.hero.title}
            </h1>

            <p className="w-full max-w-2xl break-words text-base leading-relaxed text-emerald-100/85 sm:text-lg">
              {t.hero.subtitle}
            </p>

            {/* Quick 6-language pill bar */}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {languages.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setLanguage(l.code)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    language === l.code
                      ? 'border-[#e5c169] bg-[#c89b3c] text-[#05271c]'
                      : 'border-white/15 bg-white/5 text-emerald-100 hover:bg-white/12'
                  }`}
                >
                  {l.native}
                </button>
              ))}
            </div>

            <div className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link to={user ? '/dashboard' : '/lessons/lesson-01-01'} className="w-full min-w-0 sm:w-auto">
                <Button variant="gold" size="lg" className="w-full sm:w-auto">
                  {t.hero.ctaPrimary}
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Button>
              </Link>
              <Link to="/quran" className="w-full min-w-0 sm:w-auto">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full border-white/25 text-[#f8f5ee] hover:bg-white/10 sm:w-auto"
                >
                  <BookMarked className="h-4 w-4 shrink-0" />
                  {t.hero.ctaSecondary}
                </Button>
              </Link>
              {authConfig.setupFirstAdminAvailable && (
                <Link to="/auth?mode=setup-admin" className="w-full min-w-0 sm:w-auto">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-[#e5c169] hover:bg-white/10 sm:w-auto"
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Setup Admin
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Right Crest Card featuring authentic user-supplied QURVANTA logo */}
          <div className="flex min-w-0 flex-col items-center lg:col-span-5">
            <div className="w-full max-w-sm overflow-hidden rounded-3xl border-2 border-[#c89b3c]/50 bg-[#04281d] shadow-2xl">
              <img
                src="/brand/qurvanta-logo.png"
                alt="QURVANTA — Learn • Recite • Understand"
                className="block aspect-square h-auto w-full max-w-full object-contain"
              />
              <div className="border-t border-[#c89b3c]/30 bg-[#052c20] px-5 py-4 text-center">
                <div className="font-arabic text-xl text-[#f4e4b8]">
                  بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-100/75">
                  Surah Al-Fatihah 1:1 • Verified Uthmani Script (QuranEnc.com)
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Crisp Stats Strip */}
        <div className="border-t border-white/10 bg-[#04281d]/65">
          <div className="mx-auto grid max-w-6xl grid-cols-2 divide-x divide-y divide-white/10 sm:grid-cols-4 sm:divide-y-0">
            {[
              { val: '08', label: t.hero.statLevels },
              { val: '28', label: t.hero.statLetters },
              { val: '30 / 114', label: t.hero.statSurahs },
              { val: '06', label: t.hero.statLanguages },
            ].map((s) => (
              <div key={s.label} className="px-4 py-4 text-center">
                <div className="text-2xl font-bold text-[#e5c169]">{s.val}</div>
                <div className="mt-0.5 text-xs text-emerald-100/80">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 8-Level Structured Curriculum */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Badge tone="gold">STRUCTURED PATHWAY</Badge>
            <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Eight Progressive Levels for Complete Mastery
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
              Designed for absolute beginners who have never read an Arabic letter, building steadily to fluent Tajweed-verified recitation.
            </p>
          </div>
          <Link to="/courses">
            <Button variant="secondary">
              {t.nav.courses} <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LEVELS_PREVIEW.map((lvl) => (
            <Link key={lvl.num} to="/courses" className="group block">
              <Card className="h-full transition-colors group-hover:border-[#0b6b4f]/50 dark:group-hover:border-[#c89b3c]/50">
                <div className="flex items-center justify-between">
                  <span className="rounded-lg bg-[#063b2b] px-2 py-0.5 text-[11px] font-bold tracking-wider text-[#e5c169]">
                    LEVEL {lvl.num}
                  </span>
                  <span className="font-arabic-compact text-lg text-[#063b2b] dark:text-[#e5c169]">
                    {lvl.ar}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-semibold">{lvl.en}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {lvl.desc}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Core Platform Capabilities */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <h2 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
            Built for Authentic Quranic Accuracy & Real-World Study
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: <BookOpen className="h-5 w-5" />,
                title: 'Verified Uthmani Text & Translations',
                desc: 'Arabic verses sourced verbatim from QuranEnc.com paired with scholarly Bengali, English, Chinese, Japanese, Hindi, and Turkish editions—never generated by AI.',
              },
              {
                icon: <WifiOff className="h-5 w-5" />,
                title: 'True Offline-First Architecture',
                desc: 'Download entire levels, verified Surahs, quizzes, and audio into IndexedDB. Track progress offline and synchronize automatically when connectivity returns.',
              },
              {
                icon: <Mic className="h-5 w-5" />,
                title: 'Recitation Studio & Teacher Review',
                desc: 'Record verses with microphone level feedback and submit directly to qualified teachers for Makharij, Harakat, Tajweed, and Fluency rubric scoring.',
              },
              {
                icon: <GraduationCap className="h-5 w-5" />,
                title: 'Student, Teacher, Parent & Admin Portals',
                desc: 'Role-based access enforced server-side and in Firestore Security Rules, with homework assignments, child progress tracking, and a complete CMS.',
              },
              {
                icon: <Smartphone className="h-5 w-5" />,
                title: 'Web PWA & Native Tauri 2 Android App',
                desc: 'One shared TypeScript codebase serving responsive browsers, installable PWAs, local Windows PC servers via Cloudflare Tunnel, and signed Android APKs.',
              },
              {
                icon: <Globe className="h-5 w-5" />,
                title: 'Six Complete Interface Languages',
                desc: 'Switch seamlessly between বাংলা, English, 简体中文, 日本語, हिन्दी, and Türkçe while authentic Arabic script remains faithfully preserved.',
              },
            ].map((f) => (
              <Card key={f.title}>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#063b2b] text-[#e5c169]">
                  {f.icon}
                </div>
                <h3 className="mt-4 text-base font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {f.desc}
                </p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Footer with Data Attribution */}
      <footer className="mx-auto max-w-6xl px-4 py-10 text-xs text-[var(--text-secondary)] sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 border-b border-[var(--border-subtle)] pb-6 sm:flex-row sm:items-center">
          <BrandLogo size="sm" showTagline />
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/courses" className="hover:underline">{t.nav.courses}</Link>
            <Link to="/alphabet" className="hover:underline">{t.nav.alphabet}</Link>
            <Link to="/quran" className="hover:underline">{t.nav.quran}</Link>
            <Link to="/tajweed" className="hover:underline">{t.nav.tajweed}</Link>
            <Link to="/quizzes" className="hover:underline">{t.nav.quizzes}</Link>
            <Link to="/offline" className="hover:underline">{t.nav.offline}</Link>
          </div>
        </div>
        <div className="mt-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <p className="flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#0b6b4f]" />
            Quran text: QuranEnc.com (Uthmani, CC-BY-SA 4.0) &bull; Translations: Tanzil.net scholarly editions.
          </p>
          <p>&copy; {new Date().getFullYear()} QURVANTA. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
