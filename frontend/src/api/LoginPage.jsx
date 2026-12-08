import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

function LoginBrand() {
  return (
    <div className="border-b border-slate-200 bg-white px-5 pb-5 pt-7">
      <div className="mx-auto flex w-full max-w-[350px] items-center justify-center gap-3">
        <img
          src="/edwpl-logo.png"
          alt="Electronics Devices Worldwide Pvt. Ltd."
          className="h-[92px] w-[86px] shrink-0 object-contain"
        />

        <span
          aria-hidden="true"
          className="h-[82px] w-px shrink-0 bg-slate-300"
        />

        <img
          src="/sigma-capsealing-logo.png"
          alt="Sigma CapSealing — Induction Cap Sealing Solutions"
          className="h-[82px] w-[210px] shrink-0 object-contain"
        />
      </div>

      <p className="mt-4 text-center text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">
        Trade Show Lead Generation Dashboard
      </p>

      <div className="mx-auto mt-3 h-[3px] w-20 rounded-full bg-red-700" />
    </div>
  );
}

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('sales');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(fullName, email, password, role);
      }

      navigate('/');
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Authentication failed. Please check your details.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemoCreds = () => {
    setMode('login');
    setEmail('demo@sigmacapseal.com');
    setPassword('Demo@1234');
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
        {/* Both original company logos */}
        <LoginBrand />

        <div className="p-6">
          <div className="mb-5 flex rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Sign In
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-700"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Team Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-navy-700"
                >
                  <option value="sales">Sales Representative</option>
                  <option value="manager">Regional Manager</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-navy-900 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {submitting
                ? 'Authenticating...'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="mt-5 space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-500">
            <p>
              Optional demo account (available after running{' '}
              <code className="rounded bg-slate-100 px-1">npm run db:seed</code>
              ):
            </p>

            <button
              type="button"
              onClick={fillDemoCreds}
              className="font-medium text-navy-800 hover:underline"
            >
              Fill demo manager credentials (demo@sigmacapseal.com)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
