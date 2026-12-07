import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AudioProvider } from './contexts/AudioContext';
import { AuthProvider } from './contexts/AuthContext';
import { OfflineProvider } from './contexts/OfflineContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { I18nProvider } from './i18n';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { Skeleton } from './components/ui/Primitives';

const LandingPage = lazy(() => import('./pages/LandingPage'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const CoursesPage = lazy(() => import('./pages/CoursesPage'));
const LessonPage = lazy(() => import('./pages/LessonPage'));
const AlphabetPage = lazy(() => import('./pages/AlphabetPage'));
const QuranPage = lazy(() => import('./pages/QuranPage'));
const TajweedPage = lazy(() => import('./pages/TajweedPage'));
const QuizzesPage = lazy(() => import('./pages/QuizzesPage'));
const RecordingsPage = lazy(() => import('./pages/RecordingsPage'));
const OfflinePage = lazy(() => import('./pages/OfflinePage'));
const TeacherPage = lazy(() => import('./pages/TeacherPage'));
const ParentPage = lazy(() => import('./pages/ParentPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function RouteLoader() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <Skeleton className="h-32 w-full rounded-3xl" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
        <Skeleton className="h-36 rounded-2xl" />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <I18nProvider>
          <ToastProvider>
            <AuthProvider>
              <OfflineProvider>
                <AudioProvider>
                  <Suspense fallback={<RouteLoader />}>
                    <Routes>
                      {/* Public standalone landing & auth routes */}
                      <Route path="/" element={<LandingPage />} />
                      <Route path="/auth" element={<AuthPage />} />
                      <Route path="/login" element={<Navigate to="/auth" replace />} />
                      <Route path="/register" element={<Navigate to="/auth?mode=register" replace />} />
                      <Route path="/setup-admin" element={<Navigate to="/auth?mode=setup-admin" replace />} />

                      {/* Main application shell */}
                      <Route element={<AppShell />}>
                        {/* Open learning routes (also support signed-in tracking & offline cache) */}
                        <Route path="/courses" element={<CoursesPage />} />
                        <Route path="/lessons/:lessonId" element={<LessonPage />} />
                        <Route path="/alphabet" element={<AlphabetPage />} />
                        <Route path="/quran" element={<QuranPage />} />
                        <Route path="/tajweed" element={<TajweedPage />} />
                        <Route path="/quizzes" element={<QuizzesPage />} />
                        <Route path="/recordings" element={<RecordingsPage />} />
                        <Route path="/offline" element={<OfflinePage />} />

                        {/* Authenticated personal & role-gated routes */}
                        <Route
                          path="/dashboard"
                          element={
                            <ProtectedRoute>
                              <DashboardPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/settings"
                          element={
                            <ProtectedRoute>
                              <SettingsPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/teacher"
                          element={
                            <ProtectedRoute roles={['teacher', 'admin', 'super_admin']}>
                              <TeacherPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/parent"
                          element={
                            <ProtectedRoute roles={['parent', 'admin', 'super_admin']}>
                              <ParentPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/admin"
                          element={
                            <ProtectedRoute roles={['admin', 'super_admin']}>
                              <AdminPage />
                            </ProtectedRoute>
                          }
                        />
                      </Route>

                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </AudioProvider>
              </OfflineProvider>
            </AuthProvider>
          </ToastProvider>
        </I18nProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
