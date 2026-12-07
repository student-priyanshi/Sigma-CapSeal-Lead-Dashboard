import React, { useState } from 'react';
import { Upload, X, FileSpreadsheet } from 'lucide-react';
import { apiClient } from '../api/client.js';

export function ImportLeadsModal({ open, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleDownloadTemplate = () => {
    const headers = [
      'Company Name',
      'Website',
      'Country',
      'Contact Person',
      'Designation',
      'Email',
      'Phone',
      'Product Requirement',
      'Lead Source',
      'Outreach Date',
      'Last Response',
      'Lead Status',
      'Priority',
      'Assigned Owner',
      'Next Action',
      'Next Follow-up Date',
    ];
    const sample = [
      'Example Packaging Inc.',
      'https://example.com',
      'USA',
      'John Doe',
      'Plant Manager',
      'jdoe@example.com',
      '+1-555-0100',
      'Sigma CapSeal 150 BPM Sealer',
      'PACK EXPO',
      new Date().toISOString().slice(0, 10),
      '',
      'New',
      'High',
      'Sales Owner',
      'Send intro email',
      new Date().toISOString().slice(0, 10),
    ];
    const csv = `${headers.join(',')}\n${sample.map((v) => `"${v}"`).join(',')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sigma-capseal-leads-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError('');
    setResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post('/leads/import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResult(res.data);
      if (res.data.importedCount > 0) {
        onImported();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Import failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h3 className="text-lg font-semibold text-slate-900">
            Import Leads (Excel / CSV)
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleUpload} className="mt-4 space-y-4">
          <p className="text-xs text-slate-600">
            Upload an <code>.xlsx</code>, <code>.xls</code>, or <code>.csv</code> file with
            columns matching the lead table. Required per row:{' '}
            <strong>Company Name</strong>, <strong>Contact Person</strong>, and{' '}
            <strong>Country</strong> (USA, Vietnam, or Philippines).
          </p>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-navy-700 hover:underline"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Download CSV Import Template
          </button>

          <label className="block border-2 border-dashed border-slate-300 rounded-xl p-6 text-center cursor-pointer hover:border-navy-700 transition-colors">
            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <span className="block text-sm font-medium text-slate-700">
              {file ? file.name : 'Click to choose Excel or CSV file'}
            </span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </label>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {error}
            </div>
          )}

          {result && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <p className="font-semibold">
                Imported {result.importedCount} lead(s). Skipped {result.skippedCount}.
              </p>
              {result.errors?.length > 0 && (
                <ul className="list-disc pl-4 text-rose-700 max-h-28 overflow-y-auto">
                  {result.errors.map((e, i) => (
                    <li key={i}>
                      Row {e.row}: {e.error}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={!file || uploading}
              className="px-4 py-2 text-sm font-medium text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-50"
            >
              {uploading ? 'Importing...' : 'Import File'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
