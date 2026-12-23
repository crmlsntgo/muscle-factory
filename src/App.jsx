import { BrowserRouter, Routes, Route, Navigate, useLocation, matchPath } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ActiveUserProvider } from './context/ActiveUserContext';
import { LockdownProvider } from './context/LockdownContext';
import { useLockdown } from './context/useLockdown';
import { useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { useTheme } from './context/useTheme';
import { Toaster } from 'react-hot-toast';

import AppLayout from './components/Layout/AppLayout';
import ProtectedRoute from './components/Auth/ProtectedRoute';

import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AboutYouPage from './pages/AboutYouPage';
import LegalTermsPage from './pages/LegalTermsPage';
import LandingPage from './pages/LandingPage';
import DashboardPage from './pages/DashboardPage';
import CalculatorPage from './pages/CalculatorPage';
import ProgressPage from './pages/ProgressPage';
import NutritionPage from './pages/NutritionPage';
import FoodLogPage from './pages/FoodLogPage';
import ClientPage from './pages/ClientPage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';
import OnboardingPage from './pages/OnboardingPage';
import AuthActionPage from './pages/AuthActionPage';
import MembershipPage from './pages/MembershipPage';
import AdminUsersPage from './pages/AdminUsersPage';
import GymLogsPage from './pages/GymLogsPage';
import AdminControlPage from './pages/AdminControlPage';
import LockdownUnlockPage from './pages/LockdownUnlockPage';
import { UNLOCK_ROUTE_PATTERN } from './utils/lockdownConfig';

function AppToaster() {
  const location = useLocation();
  const { theme } = useTheme();
  const isMarketingRoute =
    location.pathname === '/' ||
    location.pathname === '/login' ||
    location.pathname === '/about-you' ||
    location.pathname === '/register' ||
    location.pathname === '/legal/terms-and-privacy';

  const isDark = theme === 'dark';

  return (
    <Toaster
      position="top-right"
      containerStyle={{
        top: isMarketingRoute ? 'clamp(5.5rem, 8vw, 7rem)' : '4.5rem',
        right: '1rem',
        zIndex: 110,
      }}
      toastOptions={{
        style: isDark
          ? { background: '#111827', color: '#f8fafc', border: '1px solid #334155', boxShadow: '0 4px 12px -2px rgba(0, 0, 0, 0.4)' }
          : { background: '#ffffff', color: '#0f172a', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px -2px rgba(0, 0, 0, 0.08)' },
      }}
    />
  );
}

function LockdownGuard() {
  const location = useLocation();
  const { lockdownActive } = useLockdown();
  const { user, isAdmin, loading } = useAuth();

  if (!lockdownActive) return null;
  if (loading) return null;
  if (!user || !isAdmin) return null;

  const isGymLogs = location.pathname === '/gym-logs';
  const isUnlockRoute = Boolean(matchPath(UNLOCK_ROUTE_PATTERN, location.pathname));
  const isAuthAction = location.pathname === '/auth/action';
  if (isGymLogs || isUnlockRoute || isAuthAction) return null;

  return <Navigate to="/gym-logs" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <ActiveUserProvider>
        <LockdownProvider>
          <ThemeProvider>
            <BrowserRouter>
              <AppToaster />
              <LockdownGuard />
              <Routes>
              {/* Public */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/about-you"
                element={
                  <ProtectedRoute>
                    <AboutYouPage />
                  </ProtectedRoute>
                }
              />
              <Route path="/legal/terms-and-privacy" element={<LegalTermsPage />} />
              <Route path="/auth/action" element={<AuthActionPage />} />
              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <OnboardingPage />
                  </ProtectedRoute>
                }
              />

              {/* Protected */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/calculator" element={<CalculatorPage />} />
                <Route path="/progress" element={<ProgressPage />} />
                <Route path="/nutrition" element={<NutritionPage />} />
                <Route path="/food-log" element={<FoodLogPage />} />
                <Route
                  path="/client"
                  element={
                    <ProtectedRoute requireAdmin>
                      <ClientPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/memberships"
                  element={
                    <ProtectedRoute requireAdmin>
                      <MembershipPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-users"
                  element={
                    <ProtectedRoute requireSuperAdmin>
                      <AdminUsersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/gym-logs"
                  element={
                    <ProtectedRoute requireAdmin>
                      <GymLogsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin-control"
                  element={
                    <ProtectedRoute requireAdmin>
                      <AdminControlPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path={UNLOCK_ROUTE_PATTERN}
                  element={
                    <ProtectedRoute requireAdmin>
                      <LockdownUnlockPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/profile" element={<ProfilePage />} />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <SettingsPage />
                    </ProtectedRoute>
                  }
                />
              </Route>

              {/* Catch-all */}
              <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </ThemeProvider>
        </LockdownProvider>
      </ActiveUserProvider>
    </AuthProvider>
  );
}
