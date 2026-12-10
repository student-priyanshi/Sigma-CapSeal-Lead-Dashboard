import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiClient } from '../api/client.js';

const AuthContext = createContext(null);

/** Where each role lands after login. */
export function homePathFor(user) {
  return user?.role === 'admin' ? '/admin' : '/sales';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('sigma_user');
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('sigma_token');
    if (!token) {
      setLoading(false);
      return;
    }
    apiClient
      .get('/auth/me')
      .then((res) => {
        setUser(res.data.user);
        localStorage.setItem('sigma_user', JSON.stringify(res.data.user));
      })
      .catch(() => {
        localStorage.removeItem('sigma_token');
        localStorage.removeItem('sigma_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await apiClient.post('/auth/login', { email, password });
    localStorage.setItem('sigma_token', res.data.token);
    localStorage.setItem('sigma_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  // Public registration ALWAYS creates a Salesperson. The server ignores any role sent from here.
  const register = async (full_name, email, password) => {
    const res = await apiClient.post('/auth/register', {
      full_name,
      email,
      password,
    });
    localStorage.setItem('sigma_token', res.data.token);
    localStorage.setItem('sigma_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = () => {
    localStorage.removeItem('sigma_token');
    localStorage.removeItem('sigma_user');
    setUser(null);
  };

  const isAdmin = user?.role === 'admin';
  // Everybody can add / import their own leads. Only the Admin can delete leads.
  const canCreateLeads = Boolean(user);
  const canDeleteLeads = isAdmin;

  return (
    <AuthContext.Provider
      value={{ user, loading, login, register, logout, isAdmin, canCreateLeads, canDeleteLeads }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}