import React from 'react';

export function KpiCard({ title, value, subtitle, icon: Icon, accent = 'navy', alert = false }) {
  const accentMap = {
    navy: 'bg-navy-900/5 text-navy-900',
    emerald: 'bg-emerald-50 text-emerald-700',
    violet: 'bg-violet-50 text-violet-700',
    sky: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
  };

  return (
    <div
      className={`card-surface p-5 flex items-start justify-between gap-3 ${
        alert ? 'border-rose-300 bg-rose-50/30' : ''
      }`}
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </p>
        <p className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
          {value}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs text-slate-500 truncate">{subtitle}</p>
        )}
      </div>
      {Icon && (
        <div
          className={`p-2.5 rounded-lg shrink-0 ${
            accentMap[accent] || accentMap.navy
          }`}
        >
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
