import React from 'react';
import { PRIORITY_COLORS, STATUS_COLORS } from '../constants/leadConstants.js';

export function StatusBadge({ status }) {
  const cls =
    STATUS_COLORS[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const cls =
    PRIORITY_COLORS[priority] || 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border whitespace-nowrap ${cls}`}
    >
      {priority}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
      Demo
    </span>
  );
}
