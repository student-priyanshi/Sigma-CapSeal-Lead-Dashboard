import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { apiClient, downloadAuthenticatedFile } from '../api/client.js';
import { COUNTRIES, formatShortDate } from '../constants/leadConstants.js';
import { DemoBadge } from '../components/StatusBadge.jsx';

function getDefaultMondayOrThursday() {
  const d = new Date();
  for (let i = 0; i < 7; i += 1) {
    const check = new Date(d);
    check.setDate(d.getDate() - i);
    const dow = check.getDay();
    if (dow === 1 || dow === 4) {
      return check.toISOString().slice(0, 10);
    }
  }
  return d.toISOString().slice(0, 10);
}

export function ReportsPage() {
  const [reports, setReports] = useState([]);
  const [scheduleDates, setScheduleDates] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState('');

  // Generate form
  const [reportDate, setReportDate] = useState(getDefaultMondayOrThursday);
  const [countryScope, setCountryScope] = useState('All');
  const [assignedOwner, setAssignedOwner] = useState(() => {
    const u = JSON.parse(localStorage.getItem('sigma_user') || '{}');
    return u.full_name || '';
  });
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [summaryNotes, setSummaryNotes] = useState('');

  // Editable detail fields for selected report
  const [editForm, setEditForm] = useState(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [repRes, schedRes] = await Promise.all([
        apiClient.get('/reports'),
        apiClient.get('/reports/schedule'),
      ]);
      setReports(repRes.data.reports);
      setScheduleDates(schedRes.data.scheduleDates);
      if (repRes.data.reports.length > 0 && !selectedReport) {
        selectReport(repRes.data.reports[0]);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
    const handler = () => loadReports();
    window.addEventListener('sigma:data-changed', handler);
    return () => window.removeEventListener('sigma:data-changed', handler);
  }, [loadReports]);

  const selectReport = (r) => {
    setSelectedReport(r);
    setEditForm({
      priority_opportunities: Array.isArray(r.priority_opportunities)
        ? r.priority_opportunities.join('\n')
        : '',
      blockers: Array.isArray(r.blockers) ? r.blockers.join('\n') : '',
      next_steps: Array.isArray(r.next_steps) ? r.next_steps.join('\n') : '',
      assigned_owner: r.assigned_owner || '',
      due_date: r.due_date ? String(r.due_date).slice(0, 10) : '',
      summary_notes: r.summary_notes || '',
    });
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setGenerating(true);
    setError('');
    try {
      const res = await apiClient.post('/reports/generate', {
        report_date: reportDate,
        country_scope: countryScope,
        assigned_owner: assignedOwner,
        due_date: dueDate,
        summary_notes: summaryNotes,
      });
      await loadReports();
      selectReport(res.data.report);
      setSummaryNotes('');
    } catch (err) {
      setError(
        err.response?.data?.error ||
          'Failed to generate report. Verify the selected date is a Monday or Thursday.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveEdits = async (e) => {
    e.preventDefault();
    if (!selectedReport || !editForm) return;
    setSavingEdit(true);
    setError('');
    try {
      const res = await apiClient.put(`/reports/${selectedReport.id}`, {
        priority_opportunities: editForm.priority_opportunities
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        blockers: editForm.blockers
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        next_steps: editForm.next_steps
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        assigned_owner: editForm.assigned_owner,
        due_date: editForm.due_date,
        summary_notes: editForm.summary_notes,
      });
      selectReport(res.data.report);
      await loadReports();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update report.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteReport = async (id) => {
    try {
      await apiClient.delete(`/reports/${id}`);
      if (selectedReport?.id === id) {
        setSelectedReport(null);
        setEditForm(null);
      }
      loadReports();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete report.');
    }
  };

  const handleExport = async (report, format) => {
    const dateStr = formatShortDate(report.report_date);
    const dayStr = report.report_day.toLowerCase();
    await downloadAuthenticatedFile(
      `/reports/${report.id}/export?format=${format}`,
      `sigma-capseal-${dayStr}-report-${dateStr}.${format}`
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          Monday & Thursday Reports
        </h2>
        <p className="text-sm text-slate-500">
          Generate bi-weekly pipeline snapshots for every Monday and Thursday, review historical reports, and export as PDF or Excel.
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Generator Card */}
      <form onSubmit={handleGenerate} className="card-surface p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-navy-900" />
          <h3 className="text-sm font-semibold text-slate-900">
            Generate Monday / Thursday Report from Live Database
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Monday / Thursday Date
            </label>
            <select
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {scheduleDates.map((d) => (
                <option key={d.date} value={d.date}>
                  {d.date} ({d.day})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Country Scope
            </label>
            <select
              value={countryScope}
              onChange={(e) => setCountryScope(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="All">All Countries</option>
              {COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Assigned Owner
            </label>
            <input
              type="text"
              value={assignedOwner}
              onChange={(e) => setAssignedOwner(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Action Due Date
            </label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {generating ? 'Generating...' : 'Generate Report'}
            </button>
          </div>
        </div>

        <input
          type="text"
          placeholder="Optional executive summary notes for this report..."
          value={summaryNotes}
          onChange={(e) => setSummaryNotes(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
        />
      </form>

      {/* Historical Reports & Detail Viewer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Historical Reports List */}
        <div className="card-surface p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Historical Reports ({reports.length})
          </h3>
          {loading && reports.length === 0 ? (
            <p className="text-xs text-slate-500">Loading reports...</p>
          ) : reports.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">
              No reports generated yet. Select a Monday or Thursday above to generate your first report.
            </p>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto">
              {reports.map((r) => {
                const active = selectedReport?.id === r.id;
                return (
                  <div
                    key={r.id}
                    onClick={() => selectReport(r)}
                    className={`p-3 rounded-xl border cursor-pointer transition-colors ${
                      active
                        ? 'border-navy-900 bg-navy-900/5'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                        {formatShortDate(r.report_date)} ({r.report_day})
                        {r.is_demo && <DemoBadge />}
                      </span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {r.country_scope}
                        {r.owner_id ? ` • ${r.owner_name || 'Salesperson'}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      New: {r.new_leads_added} • Qualified: {r.qualified_leads} • Running:{' '}
                      {r.total_running_leads}/{r.total_target_leads} • Meetings:{' '}
                      {r.meetings_booked}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Report Viewer & Editor */}
        <div className="card-surface p-6 lg:col-span-2">
          {!selectedReport || !editForm ? (
            <div className="text-center py-12 text-sm text-slate-500">
              Select a historical report or generate a new Monday/Thursday report to inspect and export.
            </div>
          ) : (
            <form onSubmit={handleSaveEdits} className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {selectedReport.report_day} Report —{' '}
                      {formatShortDate(selectedReport.report_date)}
                    </h3>
                    {selectedReport.is_demo && <DemoBadge />}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scope: {selectedReport.country_scope} • Data:{' '}
                    {selectedReport.owner_id ? selectedReport.owner_name || 'Salesperson' : 'Whole company'} • Period:{' '}
                    {formatShortDate(selectedReport.period_start)} to{' '}
                    {formatShortDate(selectedReport.period_end)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleExport(selectedReport, 'pdf')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Export PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport(selectedReport, 'xlsx')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Export Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteReport(selectedReport.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg border border-slate-200"
                    title="Delete report"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Metrics Snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    New Leads Added
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1">
                    {selectedReport.new_leads_added}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Qualified Leads
                  </p>
                  <p className="text-xl font-bold text-emerald-700 mt-1">
                    {selectedReport.qualified_leads}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Running vs Target
                  </p>
                  <p className="text-xl font-bold text-slate-900 mt-1">
                    {selectedReport.total_running_leads} /{' '}
                    {selectedReport.total_target_leads}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Meetings Booked
                  </p>
                  <p className="text-xl font-bold text-violet-700 mt-1">
                    {selectedReport.meetings_booked}
                  </p>
                </div>
              </div>

              {/* Editable Report Narrative Sections */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Owner
                  </label>
                  <input
                    type="text"
                    value={editForm.assigned_owner}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, assigned_owner: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Next Steps Due Date
                  </label>
                  <input
                    type="date"
                    value={editForm.due_date}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, due_date: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Priority Opportunities (one per line)
                </label>
                <textarea
                  rows={3}
                  value={editForm.priority_opportunities}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      priority_opportunities: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Blockers (one per line)
                </label>
                <textarea
                  rows={3}
                  value={editForm.blockers}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, blockers: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Next Steps (one per line)
                </label>
                <textarea
                  rows={3}
                  value={editForm.next_steps}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, next_steps: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Summary Notes
                </label>
                <textarea
                  rows={2}
                  value={editForm.summary_notes}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, summary_notes: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingEdit ? 'Saving...' : 'Save Report Updates'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}