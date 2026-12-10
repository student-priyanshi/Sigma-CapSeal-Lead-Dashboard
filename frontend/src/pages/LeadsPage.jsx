import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  Download,
  Edit2,
  History,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiClient, downloadAuthenticatedFile } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  COUNTRIES,
  LEAD_STATUSES,
  PRIORITIES,
  formatShortDate,
} from '../constants/leadConstants.js';
import { DemoBadge, PriorityBadge } from '../components/StatusBadge.jsx';
import { LeadFormModal } from '../components/LeadFormModal.jsx';
import { ImportLeadsModal } from '../components/ImportLeadsModal.jsx';
import { LeadDetailDrawer } from '../components/LeadDetailDrawer.jsx';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';

export function LeadsPage() {
  const { isAdmin, canCreateLeads, canDeleteLeads } = useAuth();
  const [owners, setOwners] = useState([]);
  const [searchParams] = useSearchParams();
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [country, setCountry] = useState(searchParams.get('country') || 'All');
  const [status, setStatus] = useState('All');
  const [priority, setPriority] = useState('All');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [ownerFilter, setOwnerFilter] = useState('All'); // Admin only
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [detailLeadId, setDetailLeadId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/leads', {
        params: {
          search,
          country,
          status,
          priority,
          sortBy,
          sortDir,
          page,
          limit: 15,
          // Only an Admin can filter by user. For users the server always uses their own id.
          ...(isAdmin && ownerFilter !== 'All' ? { owner_id: ownerFilter } : {}),
        },
      });
      setLeads(res.data.leads);
      setPagination(res.data.pagination);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load leads.');
    } finally {
      setLoading(false);
    }
  }, [search, country, status, priority, sortBy, sortDir, page, isAdmin, ownerFilter]);

  // Admin: list of accounts for the "Assigned Owner" drop-down
  useEffect(() => {
    if (!isAdmin) return;
    apiClient
      .get('/users')
      .then((res) => setOwners(res.data.users.filter((u) => u.is_active)))
      .catch(() => setOwners([]));
  }, [isAdmin]);

  const handleAssign = async (leadId, ownerId) => {
    try {
      await apiClient.patch(`/leads/${leadId}/assign`, {
        assigned_owner_id: ownerId === '' ? null : Number(ownerId),
      });
      loadLeads();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to assign the lead.');
    }
  };

  useEffect(() => {
    loadLeads();
    const handler = () => loadLeads();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadLeads]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleInlineStatusChange = async (leadId, newStatus) => {
    try {
      await apiClient.patch(`/leads/${leadId}/status`, { lead_status: newStatus });
      loadLeads();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update lead status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`/leads/${deleteTarget.id}`);
      setDeleteTarget(null);
      loadLeads();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete lead.');
    }
  };

  const handleExport = async (format) => {
    const qs = new URLSearchParams({
      format,
      search,
      country,
      status,
      priority,
      ...(isAdmin && ownerFilter !== 'All' ? { owner_id: ownerFilter } : {}),
    }).toString();
    await downloadAuthenticatedFile(
      `/leads/export?${qs}`,
      `sigma-capseal-leads.${format}`
    );
  };

  const SortHeader = ({ col, label }) => (
    <th
      onClick={() => handleSort(col)}
      className="px-3 py-3 text-left cursor-pointer select-none hover:text-slate-900 whitespace-nowrap"
    >
      <span className="inline-flex items-center gap-1">
        {label}
        <ArrowUpDown className="w-3 h-3 opacity-60" />
      </span>
    </th>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isAdmin ? 'Lead Management — All Leads' : 'My Leads'}
          </h2>
          <p className="text-sm text-slate-500">
            {isAdmin
              ? 'Complete Sigma CapSeal trade show outreach table of every salesperson. Assign leads from the Assigned Owner column.'
              : 'Leads you added yourself, plus leads your Admin assigned to you.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {canCreateLeads && (
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Excel/CSV
          </button>
          )}
          {canCreateLeads && (
          <button
            type="button"
            onClick={() => {
              setEditingLead(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-navy-900 text-white hover:bg-navy-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Lead
          </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className={`card-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 ${isAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search company, contact, email, product, owner..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-navy-700"
          />
        </div>

        <select
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="All">All Countries</option>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="All">All Statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={priority}
          onChange={(e) => {
            setPriority(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="All">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p} Priority
            </option>
          ))}
        </select>

        {isAdmin && (
          <select
            value={ownerFilter}
            onChange={(e) => {
              setOwnerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="All">All Users</option>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name}
              </option>
            ))}
          </select>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* 16-Column Lead Management Table */}
      <div className="card-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-[1650px] divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <SortHeader col="company_name" label="Company Name" />
                <th className="px-3 py-3 text-left whitespace-nowrap">Website</th>
                <SortHeader col="country" label="Country" />
                <SortHeader col="contact_person" label="Contact Person" />
                <th className="px-3 py-3 text-left whitespace-nowrap">Designation</th>
                <th className="px-3 py-3 text-left whitespace-nowrap">Email</th>
                <th className="px-3 py-3 text-left whitespace-nowrap">Phone</th>
                <th className="px-3 py-3 text-left whitespace-nowrap">Product Requirement</th>
                <th className="px-3 py-3 text-left whitespace-nowrap">Lead Source</th>
                <SortHeader col="outreach_date" label="Outreach Date" />
                <th className="px-3 py-3 text-left whitespace-nowrap">Last Response</th>
                <SortHeader col="lead_status" label="Lead Status" />
                <SortHeader col="priority" label="Priority" />
                <SortHeader col="assigned_owner" label="Assigned Owner" />
                <th className="px-3 py-3 text-left whitespace-nowrap">Next Action</th>
                <SortHeader col="next_follow_up_date" label="Next Follow-up Date" />
                <th className="px-3 py-3 text-right whitespace-nowrap sticky right-0 bg-slate-50">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={17} className="px-4 py-10 text-center text-slate-500">
                    Loading leads...
                  </td>
                </tr>
              ) : leads.length === 0 ? (
                <tr>
                  <td colSpan={17} className="px-4 py-10 text-center text-slate-500">
                    No leads match your current filters. Click “Add New Lead” or “Import Excel/CSV” to add your leads
                    {isAdmin ? '.' : ', or wait for your Admin to assign leads to you.'}
                  </td>
                </tr>
              ) : (
                leads.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-3 font-semibold text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setDetailLeadId(l.id)}
                        className="text-left hover:text-navy-700 hover:underline inline-flex items-center gap-1.5"
                      >
                        <span>{l.company_name}</span>
                        {l.is_demo && <DemoBadge />}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-slate-600 max-w-[140px] truncate">
                      {l.website ? (
                        <a
                          href={
                            l.website.startsWith('http')
                              ? l.website
                              : `https://${l.website}`
                          }
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-700 hover:underline"
                        >
                          {l.website.replace(/^https?:\/\//, '')}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                      {l.country_name}
                    </td>
                    <td className="px-3 py-3 text-slate-900 font-medium whitespace-nowrap">
                      {l.contact_person}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {l.designation || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {l.email || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {l.phone || '—'}
                    </td>
                    <td
                      className="px-3 py-3 text-slate-700 max-w-[210px] truncate"
                      title={l.product_requirement}
                    >
                      {l.product_requirement || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {l.lead_source || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {formatShortDate(l.outreach_date)}
                    </td>
                    <td
                      className="px-3 py-3 text-slate-600 max-w-[200px] truncate"
                      title={l.last_response}
                    >
                      {l.last_response || '—'}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <select
                        value={l.lead_status}
                        onChange={(e) =>
                          handleInlineStatusChange(l.id, e.target.value)
                        }
                        className="px-2 py-1 text-xs font-medium border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-navy-700"
                      >
                        {LEAD_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <PriorityBadge priority={l.priority} />
                    </td>
                    <td className="px-3 py-3 text-slate-700 whitespace-nowrap">
                      {isAdmin ? (
                        <select
                          value={l.assigned_owner_id || ''}
                          onChange={(e) => handleAssign(l.id, e.target.value)}
                          className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white max-w-[160px]"
                        >
                          <option value="">Unassigned</option>
                          {owners.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.full_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        l.assigned_owner || '—'
                      )}
                    </td>
                    <td
                      className="px-3 py-3 text-slate-600 max-w-[180px] truncate"
                      title={l.next_action}
                    >
                      {l.next_action || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      {formatShortDate(l.next_follow_up_date)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap sticky right-0 bg-white border-l border-slate-100">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          title="Outreach History & Details"
                          onClick={() => setDetailLeadId(l.id)}
                          className="p-1.5 text-slate-500 hover:text-navy-900 rounded hover:bg-slate-100"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Edit Lead"
                          onClick={() => {
                            setEditingLead(l);
                            setFormOpen(true);
                          }}
                          className="p-1.5 text-slate-500 hover:text-sky-700 rounded hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {canDeleteLeads && (
                        <button
                          type="button"
                          title="Delete Lead"
                          onClick={() => setDeleteTarget(l)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span>
            Showing page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.totalPages}</strong> ({pagination.total} total leads)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white disabled:opacity-40 hover:bg-slate-100"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <LeadFormModal
        open={formOpen}
        initialLead={editingLead}
        onClose={() => setFormOpen(false)}
        onSaved={loadLeads}
      />

      <ImportLeadsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={loadLeads}
      />

      <LeadDetailDrawer
        leadId={detailLeadId}
        onClose={() => setDetailLeadId(null)}
        onUpdated={loadLeads}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Lead"
        message={`Are you sure you want to delete "${deleteTarget?.company_name}" (${deleteTarget?.contact_person})? All outreach history, meetings, and follow-ups for this lead will also be removed.`}
        confirmLabel="Delete Lead"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}