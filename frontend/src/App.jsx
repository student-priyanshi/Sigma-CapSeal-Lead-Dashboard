import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { Layout } from './components/Layout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { CountryDashboardPage } from './pages/CountryDashboardPage.jsx';
import { LeadsPage } from './pages/LeadsPage.jsx';
import { FollowUpsPage } from './pages/FollowUpsPage.jsx';
import { OpportunitiesBlockersPage } from './pages/OpportunitiesBlockersPage.jsx';
import { ReportsPage } from './pages/ReportsPage.jsx';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<OverviewPage />} />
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
