import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

const EMPTY_FORM = {
  full_name: '',
  email: '',
  password: '',
  role: 'sales',
  can_manage_leads: false,
  is_active: true,
};

/**
 * ADMIN ONLY: salesperson accounts + individual performance.
 * (The backend also blocks every /api/users call for non-admins.)
 */
export function SalespersonsPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState([]);
  const [performance, setPerformance] = useState({ salespeople: [], company: null, unassignedLeads: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reassignTo, setReassignTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [usersRes, perfRes] = await Promise.all([
        apiClient.get('/users'),
        apiClient.get('/dashboard/salespeople'),
      ]);
      setUsers(usersRes.data.users);
      setPerformance(perfRes.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load salespersons.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (u) => {
    setEditing(u);
    setForm({
      full_name: u.full_name,
      email: u.email,
      password: '',
      role: u.role === 'admin' ? 'admin' : 'sales',
      can_manage_leads: Boolean(u.can_manage_leads),
      is_active: Boolean(u.is_active),
    });
    setFormError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        const body = { ...form };
        if (!body.password) delete body.password;
        await apiClient.put(`/users/${editing.id}`, body);
      } else {
        await apiClient.post('/users', form);
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setFormError(err.response?.data?.error || 'Failed to save the account.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const qs = reassignTo ? `?reassign_to=${reassignTo}` : '';
      await apiClient.delete(`/users/${deleteTarget.id}${qs}`);
      setDeleteTarget(null);
      setReassignTo('');
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete the account.');
      setDeleteTarget(null);
    }
  };

  const toggleActive = async (u) => {
    try {
      await apiClient.put(`/users/${u.id}`, { is_active: !u.is_active });
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update the account.');
    }
  };

  const perfById = Object.fromEntries(performance.salespeople.map((p) => [p.id, p]));
  const chartData = performance.salespeople
    .filter((p) => p.role !== 'admin')
    .map((p) => ({
      name: p.full_name,
      Leads: p.totalLeads,
      Qualified: p.qualifiedLeads,
      Won: p.wonLeads,
      Lost: p.lostLeads,
    }));
  const reassignOptions = users.filter(
    (u) => deleteTarget && u.id !== deleteTarget.id && u.is_active
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Salespersons</h2>
          <p className="text-sm text-slate-500">
            Create and manage accounts, control who may add or delete leads, and compare
            individual performance.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Account
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {performance.unassignedLeads > 0 && (
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
          {performance.unassignedLeads} lead(s) are not assigned to anyone. Assign them from the
          Leads page (Assigned Owner column) so a salesperson can see them.
        </div>
      )}

      {chartData.length > 0 && (
        <div className="card-surface p-5">
          <h3 className="text-sm font-semibold text-slate-900">Performance by Salesperson</h3>
          <p className="mb-4 text-xs text-slate-500">Leads, qualified, won and lost</p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Leads" fill="#0B1E3B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Qualified" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Won" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Lost" fill="#E11D48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">Role</th>
                <th className="px-4 py-3 text-right">Leads</th>
                <th className="px-4 py-3 text-right">Qualified</th>
                <th className="px-4 py-3 text-right">Won</th>
                <th className="px-4 py-3 text-right">Lost</th>
                <th className="px-4 py-3 text-right">Conversion</th>
                <th className="px-4 py-3 text-right">Overdue</th>
                <th className="px-4 py-3 text-left">Add/Delete Leads</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                    Loading accounts...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const p = perfById[u.id];
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3">
                        {u.role !== 'admin' ? (
                          <Link
                            to={`/admin/salespersons/${u.id}`}
                            className="font-semibold text-navy-800 hover:underline"
                          >
                            {u.full_name}
                          </Link>
                        ) : (
                          <span className="font-semibold text-slate-900">{u.full_name}</span>
                        )}
                        <p className="text-[11px] text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {u.role === 'admin' ? 'Admin' : 'Salesperson'}
                      </td>
                      <td className="px-4 py-3 text-right">{p ? p.totalLeads : u.assigned_leads}</td>
                      <td className="px-4 py-3 text-right">{p ? p.qualifiedLeads : 0}</td>
                      <td className="px-4 py-3 text-right text-green-700 font-semibold">
                        {p ? p.wonLeads : 0}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-700">{p ? p.lostLeads : 0}</td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {p ? `${p.conversionRate}%` : '0%'}
                      </td>
                      <td className="px-4 py-3 text-right">{p ? p.overdueFollowUps : 0}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {u.role === 'admin' ? 'Always' : u.can_manage_leads ? 'Allowed' : 'No'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${
                            u.is_active
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          title="Edit account"
                          onClick={() => openEdit(u)}
                          className="p-1.5 text-slate-500 hover:text-sky-700 rounded hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {u.id !== me.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleActive(u)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 rounded hover:bg-slate-100"
                            >
                              {u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              title="Delete account"
                              onClick={() => {
                                setDeleteTarget(u);
                                setReassignTo('');
                              }}
                              className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md my-8">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                {editing ? 'Edit Account' : 'Add Account'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editing ? 'New Password (leave empty to keep the old one)' : 'Password *'}
                </label>
                <input
                  type="password"
                  minLength={6}
                  required={!editing}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={form.role}
                  disabled={editing && editing.id === me.id}
                  onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="sales">Salesperson</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              {form.role !== 'admin' && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.can_manage_leads}
                    onChange={(e) => setForm((f) => ({ ...f, can_manage_leads: e.target.checked }))}
                    className="rounded border-slate-300"
                  />
                  Allow this salesperson to add and delete (their own) leads
                </label>
              )}
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Account"
        message={
          deleteTarget
            ? `Delete ${deleteTarget.full_name}? If this person still has leads, choose below who receives them (or press Cancel and use Deactivate instead).`
            : ''
        }
        confirmLabel="Delete Account"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      >
        <select
          value={reassignTo}
          onChange={(e) => setReassignTo(e.target.value)}
          className="mt-3 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">No leads to reassign / not needed</option>
          {reassignOptions.map((u) => (
            <option key={u.id} value={u.id}>
              Give leads to {u.full_name}
            </option>
          ))}
        </select>
      </ConfirmDialog>
    </div>
  );
}