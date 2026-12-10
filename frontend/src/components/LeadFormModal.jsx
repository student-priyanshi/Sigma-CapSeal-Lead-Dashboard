import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  BLOCKER_TYPES,
  COUNTRIES,
  LEAD_STATUSES,
  PRIORITIES,
} from '../constants/leadConstants.js';
import { apiClient } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

const EMPTY_FORM = {
  company_name: '',
  website: '',
  country: 'USA',
  contact_person: '',
  designation: '',
  email: '',
  phone: '',
  product_requirement: '',
  lead_source: '',
  outreach_date: '',
  last_response: '',
  lead_status: 'New',
  is_qualified: false,
  is_decision_maker: true,
  priority: 'Medium',
  assigned_owner_id: '',
  next_action: '',
  next_follow_up_date: '',
  blocker_type: 'none',
  blocker_notes: '',
};

export function LeadFormModal({ open, initialLead, defaultCountry, onClose, onSaved }) {
  const { user, isAdmin } = useAuth();
  const [owners, setOwners] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Only an Admin can choose the owner, so only an Admin loads the account list.
  useEffect(() => {
    if (!open || !isAdmin) return;
    apiClient
      .get('/users')
      .then((res) => setOwners(res.data.users.filter((u) => u.is_active)))
      .catch(() => setOwners([]));
  }, [open, isAdmin]);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialLead) {
      setForm({
        company_name: initialLead.company_name || '',
        website: initialLead.website || '',
        country: initialLead.country_name || initialLead.country || 'USA',
        contact_person: initialLead.contact_person || '',
        designation: initialLead.designation || '',
        email: initialLead.email || '',
        phone: initialLead.phone || '',
        product_requirement: initialLead.product_requirement || '',
        lead_source: initialLead.lead_source || '',
        outreach_date: initialLead.outreach_date
          ? String(initialLead.outreach_date).slice(0, 10)
          : '',
        last_response: initialLead.last_response || '',
        lead_status: initialLead.lead_status || 'New',
        is_qualified: Boolean(initialLead.is_qualified),
        is_decision_maker:
          initialLead.is_decision_maker !== undefined
            ? Boolean(initialLead.is_decision_maker)
            : true,
        priority: initialLead.priority || 'Medium',
        assigned_owner_id: initialLead.assigned_owner_id || '',
        next_action: initialLead.next_action || '',
        next_follow_up_date: initialLead.next_follow_up_date
          ? String(initialLead.next_follow_up_date).slice(0, 10)
          : '',
        blocker_type: initialLead.blocker_type || 'none',
        blocker_notes: initialLead.blocker_notes || '',
      });
    } else {
      setForm({
        ...EMPTY_FORM,
        country: defaultCountry || 'USA',
        assigned_owner_id: user?.id || '',
        outreach_date: new Date().toISOString().slice(0, 10),
      });
    }
  }, [open, initialLead, defaultCountry, user?.id]);

  if (!open) return null;

  const handleChange = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'lead_status') {
        if (value === 'Qualified') next.is_qualified = true;
        if (value === 'Not Interested' || value === 'Lost') next.is_qualified = false;
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      // A salesperson never sends an owner: the server always uses the logged-in user.
      const payload = { ...form };
      if (!isAdmin) delete payload.assigned_owner_id;
      else payload.assigned_owner_id = payload.assigned_owner_id === '' ? null : Number(payload.assigned_owner_id);

      if (initialLead) {
        await apiClient.put(`/leads/${initialLead.id}`, payload);
      } else {
        await apiClient.post('/leads', payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save lead.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl my-8">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            {initialLead ? 'Edit Lead' : 'Add New Trade Show Lead'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Company Name *
              </label>
              <input
                type="text"
                required
                value={form.company_name}
                onChange={handleChange('company_name')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Website
              </label>
              <input
                type="text"
                placeholder="https://company.com"
                value={form.website}
                onChange={handleChange('website')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Country *
              </label>
              <select
                value={form.country}
                onChange={handleChange('country')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-navy-700"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Contact Person *
              </label>
              <input
                type="text"
                required
                value={form.contact_person}
                onChange={handleChange('contact_person')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Designation
              </label>
              <input
                type="text"
                value={form.designation}
                onChange={handleChange('designation')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={form.email}
                onChange={handleChange('email')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={form.phone}
                onChange={handleChange('phone')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lead Source
              </label>
              <input
                type="text"
                placeholder="e.g. PACK EXPO, LinkedIn, Referral"
                value={form.lead_source}
                onChange={handleChange('lead_source')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Product Requirement (Sigma CapSeal Model / Line Speed / Bottle Type)
              </label>
              <input
                type="text"
                value={form.product_requirement}
                onChange={handleChange('product_requirement')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lead Status
              </label>
              <select
                value={form.lead_status}
                onChange={handleChange('lead_status')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-navy-700"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                value={form.priority}
                onChange={handleChange('priority')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-navy-700"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Owner
              </label>
              {isAdmin ? (
                <select
                  value={form.assigned_owner_id}
                  onChange={handleChange('assigned_owner_id')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-navy-700"
                >
                  <option value="">Unassigned</option>
                  {owners.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  readOnly
                  value={initialLead?.assigned_owner || user?.full_name || ''}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Outreach Date
              </label>
              <input
                type="date"
                value={form.outreach_date}
                onChange={handleChange('outreach_date')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Last Response
              </label>
              <input
                type="text"
                value={form.last_response}
                onChange={handleChange('last_response')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Next Action
              </label>
              <input
                type="text"
                value={form.next_action}
                onChange={handleChange('next_action')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Next Follow-up Date
              </label>
              <input
                type="date"
                value={form.next_follow_up_date}
                onChange={handleChange('next_follow_up_date')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Blocker Flag
              </label>
              <select
                value={form.blocker_type}
                onChange={handleChange('blocker_type')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-navy-700"
              >
                {BLOCKER_TYPES.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Blocker Notes
              </label>
              <input
                type="text"
                value={form.blocker_notes}
                onChange={handleChange('blocker_notes')}
                placeholder="Reason for no response / wrong contact / blocker"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
              />
            </div>

            <div className="sm:col-span-2 flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_qualified}
                  onChange={handleChange('is_qualified')}
                  disabled={
                    form.lead_status === 'Not Interested' || form.lead_status === 'Lost'
                  }
                  className="rounded border-slate-300 text-navy-900"
                />
                Mark as Qualified Lead (separate from Total Leads)
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.is_decision_maker}
                  onChange={handleChange('is_decision_maker')}
                  className="rounded border-slate-300 text-navy-900"
                />
                Decision-Maker Contact
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : initialLead ? 'Update Lead' : 'Save Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}