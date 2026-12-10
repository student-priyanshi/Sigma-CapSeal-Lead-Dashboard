import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, homePathFor, useAuth } from './context/AuthContext.jsx';
import { Layout } from './components/Layout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { SalespersonDashboardPage } from './pages/SalespersonDashboardPage.jsx';
import { SalespersonsPage } from './pages/SalespersonsPage.jsx';
import { CountryDashboardPage } from './pages/CountryDashboardPage.jsx';
import { LeadsPage } from './pages/LeadsPage.jsx';
import { FollowUpsPage } from './pages/FollowUpsPage.jsx';
import { OpportunitiesBlockersPage } from './pages/OpportunitiesBlockersPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';

function FullScreenMessage({ children }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
      {children}
    </div>
  );
}

// Any signed-in user.
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <FullScreenMessage>Verifying session...</FullScreenMessage>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

// Only the listed roles. Everybody else is sent to their own dashboard.
// (The backend enforces the same rules - this only hides pages from the user.)
function RoleRoute({ allow, children }) {
  const { user } = useAuth();
  if (!allow.includes(user?.role === 'admin' ? 'admin' : 'sales')) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return children;
}

// "/" -> automatically open the right dashboard for the logged-in role.
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user)} replace />;
}

// Login page: if already signed in, skip it.
function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return <FullScreenMessage>Verifying session...</FullScreenMessage>;
  }
  if (user) {
    return <Navigate to={homePathFor(user)} replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<HomeRedirect />} />

            {/* ---------- Admin only ---------- */}
            <Route
              path="admin"
              element={
                <RoleRoute allow={['admin']}>
                  <OverviewPage />
                </RoleRoute>
              }
            />
            <Route
              path="admin/salespersons"
              element={
                <RoleRoute allow={['admin']}>
                  <SalespersonsPage />
                </RoleRoute>
              }
            />
            <Route
              path="admin/salespersons/:userId"
              element={
                <RoleRoute allow={['admin']}>
                  <SalespersonDashboardPage />
                </RoleRoute>
              }
            />

            {/* ---------- Salesperson ---------- */}
            <Route
              path="sales"
              element={
                <RoleRoute allow={['sales']}>
                  <SalespersonDashboardPage />
                </RoleRoute>
              }
            />

            {/* ---------- Shared pages (the API returns only the data each role may see) ---------- */}
            <Route path="country/:countryName" element={<CountryDashboardPage />} />
            <Route path="leads" element={<LeadsPage />} />
            <Route path="follow-ups" element={<FollowUpsPage />} />
            <Route
              path="opportunities-blockers"
              element={<OpportunitiesBlockersPage />}
            />
            <Route path="reports" element={<ReportsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}