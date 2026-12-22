import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

const STATUS_FILTERS = [
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'all', label: 'All' },
];

const AUDIT_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'overrides', label: 'Overrides' },
  { id: 'todayEdits', label: 'Today Edits' },
  { id: 'voidsRestores', label: 'Voids/Restores' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'requests', label: 'Requests' },
];

const FIELD_LABELS = {
  memberName: 'Member',
  date: 'Date',
  subscriptionType: 'Category',
  timeIn: 'Time In',
  timeOut: 'Time Out',
  approved: 'Approval',
  status: 'Status',
  membershipOverride: 'Override',
  membershipOverrideReason: 'Override reason',
  membershipEligibility: 'Eligibility',
  membershipOverlap: 'Overlap',
};

const formatValue = (value) => {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
};

const formatTimestamp = (value, format) => {
  if (!value) return '—';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  if (format === '24h') {
    return `${String(hours).padStart(2, '0')}:${minutes}`;
  }
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${minutes} ${period}`;
};

const formatDateOnly = (value) => {
  if (!value) return '—';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const snapshotLive = (row) => ({
  memberName: row?.memberName ?? '',
  date: row?.date ?? null,
  subscriptionType: row?.subscriptionType ?? null,
  timeIn: row?.timeIn ?? null,
  timeOut: row?.timeOut ?? null,
  approved: !!row?.approved,
  status: row?.status ?? 'active',
  membershipOverride: !!row?.membershipOverride,
  membershipOverrideReason: row?.membershipOverrideReason ?? '',
  membershipEligibility: row?.membershipEligibility ?? null,
  membershipOverlap: !!row?.membershipOverlap,
});

const subscriptionLabel = (value) =>
  String(value || '').toLowerCase() === 'monthly subscription' ? 'Monthly Subscription' : 'Daily Pass';

const actionAuditFilter = (action) => {
  if (action === 'create_override') return 'overrides';
  if (action === 'edit_today') return 'todayEdits';
  if (action === 'void' || action === 'restore' || action === 'bulk_void') return 'voidsRestores';
  if (action === 'approve' || action === 'unapprove') return 'approvals';
  if (action === 'request_approved') return 'requests';
  return 'all';
};

const changedFieldsBetween = (before, after) => {
  if (!before || typeof before !== 'object') {
    return Object.keys(after || {}).filter((key) => key in FIELD_LABELS);
  }
  const keys = new Set([...Object.keys(before), ...Object.keys(after || {})]);
  const changed = [];
  keys.forEach((key) => {
    if (!(key in FIELD_LABELS)) return;
    const left = before[key];
    const right = after?.[key];
    const leftJson = JSON.stringify(left === undefined ? null : left);
    const rightJson = JSON.stringify(right === undefined ? null : right);
    if (leftJson !== rightJson) changed.push(key);
  });
  return changed;
};

export default function OwnerAuditPanel({
  view = 'requests',
  requests = [],
  auditLogs = [],
  logs = [],
  isSuperAdmin = false,
  timeFormat = '24h',
  onResolve,
  resolvingId = null,
  emptyRequestsLabel = 'No change requests yet.',
}) {
  const [statusFilter, setStatusFilter] = useState('pending');
  const [auditFilter, setAuditFilter] = useState('all');
  const [reviewNotes, setReviewNotes] = useState({});
  const [reviewErrors, setReviewErrors] = useState({});

  const liveLogById = useMemo(() => {
    const map = new Map();
    logs.forEach((row) => map.set(row.id, row));
    return map;
  }, [logs]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((req) => req.status === statusFilter);
  }, [requests, statusFilter]);

  const filteredAudit = useMemo(() => {
    if (auditFilter === 'all') return auditLogs;
    return auditLogs.filter((entry) => actionAuditFilter(entry.action) === auditFilter);
  }, [auditLogs, auditFilter]);

  const handleReviewNote = (requestId, value) => {
    setReviewNotes((prev) => ({ ...prev, [requestId]: value }));
    setReviewErrors((prev) => ({ ...prev, [requestId]: '' }));
  };

  const handleResolve = async (requestId, decision) => {
    const note = (reviewNotes[requestId] || '').trim();
    if (decision === 'reject' && note.length < 3) {
      setReviewErrors((prev) => ({ ...prev, [requestId]: 'Enter a rejection note of at least 3 characters.' }));
      return;
    }
    if (note.length > 300) {
      setReviewErrors((prev) => ({ ...prev, [requestId]: 'Review note must be 300 characters or fewer.' }));
      return;
    }
    if (!onResolve) return;
    try {
      await onResolve(requestId, { decision, reviewNote: note });
      setReviewNotes((prev) => ({ ...prev, [requestId]: '' }));
    } catch {
      // Errors are surfaced by the caller through toasts.
    }
  };

  const renderRequestDiff = (req) => {
    const live = liveLogById.get(req.logId);
    const liveSnapshot = snapshotLive(live);
    const before = req.before && typeof req.before === 'object' ? req.before : {};
    const proposed = req.proposed && typeof req.proposed === 'object' ? req.proposed : {};

    const drifted = Object.keys(snapshotLive({})).some((key) => {
      const left = JSON.stringify(before[key] === undefined ? null : before[key]);
      const right = JSON.stringify(liveSnapshot[key] === undefined ? null : liveSnapshot[key]);
      return left !== right;
    });

    let rows = [];
    if (req.action === 'void') {
      rows.push({ label: 'Status', live: liveSnapshot.status, proposed: 'void' });
    } else if (req.action === 'restore') {
      rows.push({ label: 'Status', live: liveSnapshot.status, proposed: 'active' });
    } else {
      const keys = Object.keys(proposed).filter((key) => key in FIELD_LABELS);
      keys.forEach((key) => {
        rows.push({
          label: FIELD_LABELS[key],
          live: liveSnapshot[key],
          proposed: proposed[key],
        });
      });
      if (rows.length === 0) {
        rows.push({ label: 'Status', live: liveSnapshot.status, proposed: liveSnapshot.status });
      }
    }

    return (
      <div className="space-y-2">
        {drifted && live ? (
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-[rgba(245,158,11,0.1)] px-2.5 py-1.5 text-xs text-amber-600">
            <AlertTriangle size={13} aria-hidden="true" />
            Live row has drifted since this request was filed — review before approving.
          </div>
        ) : null}
        {!live ? (
          <div className="rounded-lg border border-red-500/30 bg-accent-subtle px-2.5 py-1.5 text-xs text-accent">
            Target attendance row no longer exists.
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-lg border border-border-subtle">
          <table className="w-full text-xs text-left">
            <thead className="text-text-muted text-[10px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
              <tr>
                <th className="px-2 py-1.5">Field</th>
                <th className="px-2 py-1.5">Live row</th>
                <th className="px-2 py-1.5">Proposed</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-b border-border-subtle/50 last:border-0">
                  <td className="px-2 py-1.5 text-text-secondary whitespace-nowrap">{row.label}</td>
                  <td className="px-2 py-1.5 tabular-nums text-text-primary whitespace-nowrap">
                    {row.label === 'Category' ? (row.live == null ? '—' : subscriptionLabel(row.live)) : formatValue(row.live)}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-accent font-medium whitespace-nowrap">
                    {row.label === 'Category'
                      ? row.proposed == null
                        ? '—'
                        : subscriptionLabel(row.proposed)
                      : formatValue(row.proposed)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  if (view === 'audit') {
    return (
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Audit action</p>
          <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-0.5 flex-wrap">
            {AUDIT_FILTERS.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={auditFilter === option.id}
                onClick={() => setAuditFilter(option.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  auditFilter === option.id
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {filteredAudit.length === 0 ? (
          <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-6 text-center text-xs text-text-muted">
            No audit entries match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border-subtle bg-surface">
            <table className="w-full text-xs text-left">
              <thead className="text-text-muted text-[10px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                <tr>
                  <th className="px-3 py-2.5">When</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Member · Date</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="px-3 py-2.5">Fields changed</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.map((entry) => {
                  const changed = changedFieldsBetween(entry.before, entry.after);
                  const diffPairs = changed.map((key) => {
                    const before = entry.before && typeof entry.before === 'object' ? entry.before[key] : undefined;
                    const after = entry.after && typeof entry.after === 'object' ? entry.after[key] : undefined;
                    const oldText =
                      key === 'subscriptionType' ? (before == null ? '—' : subscriptionLabel(before)) : formatValue(before);
                    const newText =
                      key === 'subscriptionType' ? (after == null ? '—' : subscriptionLabel(after)) : formatValue(after);
                    return `${FIELD_LABELS[key]}: ${oldText} → ${newText}`;
                  });
                  const diffTitle = diffPairs.join(' · ');
                  return (
                    <tr key={entry.id} className="border-b border-border-subtle/50 last:border-0 hover:bg-surface-muted/30">
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-text-primary">
                        <span className="tabular-nums">{formatDateOnly(entry.createdAt)}</span>{' '}
                        <span className="tabular-nums">{formatTimestamp(entry.createdAt, timeFormat)}</span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-text-primary">
                            {entry.actorName || entry.actorEmail || 'Unknown'}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                              entry.actorRole === 'super-admin'
                                ? 'border-accent/30 bg-accent-subtle text-accent'
                                : 'border-border-subtle bg-surface-muted text-text-secondary'
                            }`}
                          >
                            {entry.actorRole === 'super-admin' ? 'Owner' : 'Manager'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="text-text-primary">{entry.memberName || '—'}</span>
                        <span className="text-text-muted ml-1.5 tabular-nums">{entry.logDate || '—'}</span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="rounded-full border border-border-subtle bg-surface-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-text-secondary break-words max-w-[220px]">
                        {entry.reason || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-text-secondary break-words max-w-[240px]" title={diffTitle}>
                        {changed.length === 0 ? '—' : diffPairs.slice(0, 3).join(' · ')}
                        {diffPairs.length > 3 ? <span className="ml-1 text-text-muted">+{diffPairs.length - 3}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Status</p>
        <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-0.5 flex-wrap">
          {STATUS_FILTERS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={statusFilter === option.id}
              onClick={() => setStatusFilter(option.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                statusFilter === option.id
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {filteredRequests.length === 0 ? (
        <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-6 text-center text-xs text-text-muted">
          {emptyRequestsLabel}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const isPending = req.status === 'pending';
            const requesterName = req.requestedByName || req.requestedByEmail || 'Unknown admin';
            const statusPill =
              req.status === 'pending'
                ? 'border-amber-500/35 bg-[rgba(245,158,11,0.1)] text-amber-600'
                : req.status === 'approved'
                  ? 'border-emerald-500/35 bg-[rgba(16,185,129,0.1)] text-emerald-600'
                  : 'border-red-500/30 bg-accent-subtle text-accent';
            const statusLabel = req.status === 'pending' ? 'Pending' : req.status === 'approved' ? 'Approved' : 'Rejected';
            const actionLabel =
              req.action === 'void' ? 'Void' : req.action === 'restore' ? 'Restore' : 'Edit';

            return (
              <div key={req.id} className="rounded-xl border border-border-subtle bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-text-primary truncate">{requesterName}</span>
                      <span
                        className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${statusPill}`}
                      >
                        {statusLabel}
                      </span>
                      <span className="rounded-full border border-border-subtle bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-secondary">
                        {actionLabel}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted tabular-nums">
                      {formatDateOnly(req.createdAt)} {formatTimestamp(req.createdAt, timeFormat)} ·{' '}
                      {req.memberName || '—'} · {req.logDate || '—'}
                    </p>
                  </div>
                  {req.reviewNote ? (
                    <span className="text-xs text-text-secondary italic max-w-xs break-words">
                      Owner note: {req.reviewNote}
                    </span>
                  ) : null}
                </div>

                <p className="text-xs text-text-secondary break-words">{req.reason || '—'}</p>
                {renderRequestDiff(req)}

                {isPending && isSuperAdmin ? (
                  <div className="space-y-2 border-t border-border-subtle pt-3">
                    <div>
                      <label htmlFor={`review-note-${req.id}`} className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1">
                        Review note
                      </label>
                      <textarea
                        id={`review-note-${req.id}`}
                        rows={2}
                        value={reviewNotes[req.id] || ''}
                        onChange={(e) => handleReviewNote(req.id, e.target.value.slice(0, 300))}
                        disabled={resolvingId === req.id}
                        placeholder="Optional for approval, required (min 3 chars) to reject."
                        className="w-full rounded-xl bg-surface-subtle border border-border-default px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500"
                      />
                      {reviewErrors[req.id] ? (
                        <p role="alert" className="mt-1 text-xs text-danger">
                          {reviewErrors[req.id]}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={resolvingId === req.id}
                        onClick={() => handleResolve(req.id, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {resolvingId === req.id ? 'Applying...' : 'Approve & Apply'}
                      </button>
                      <button
                        type="button"
                        disabled={resolvingId === req.id}
                        onClick={() => handleResolve(req.id, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 px-3 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.1)] disabled:opacity-50"
                      >
                        {resolvingId === req.id ? 'Rejecting...' : 'Reject'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
