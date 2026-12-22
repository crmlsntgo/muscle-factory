import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { getManilaTodayStr } from '../../services/firestoreService';

const SUBSCRIPTION_OPTIONS = [
  { value: 'daily pass', label: 'Daily Pass' },
  { value: 'monthly subscription', label: 'Monthly Subscription' },
];

const ACTION_OPTIONS = [
  { value: 'edit', label: 'Edit Details' },
  { value: 'void', label: 'Void Entry' },
  { value: 'restore', label: 'Restore Entry' },
];

const formatTimeInput = (value) => (typeof value === 'string' ? value : '');

export default function ChangeRequestModal({
  mode = 'request',
  isOpen,
  onClose,
  log = null,
  action = 'edit',
  proposed: initialProposed = {},
  onSubmit,
  isSubmitting = false,
  error = '',
  maxDate,
}) {
  const [selectedAction, setSelectedAction] = useState(action);
  const [reason, setReason] = useState('');
  const [editProposed, setEditProposed] = useState(() => ({
    subscriptionType:
      typeof initialProposed.subscriptionType === 'string' && initialProposed.subscriptionType
        ? initialProposed.subscriptionType
        : log?.subscriptionType || 'daily pass',
    date: typeof initialProposed.date === 'string' ? initialProposed.date : log?.date || '',
    timeIn: formatTimeInput(initialProposed.timeIn !== undefined ? initialProposed.timeIn : log?.timeIn),
    timeOut: formatTimeInput(initialProposed.timeOut !== undefined ? initialProposed.timeOut : log?.timeOut),
  }));
  const reasonInputRef = useRef(null);

  const effectiveMaxDate = typeof maxDate === 'string' && maxDate ? maxDate : getManilaTodayStr();
  const isFutureProposedDate = Boolean(
    mode === 'request' &&
      selectedAction === 'edit' &&
      editProposed.date &&
      effectiveMaxDate &&
      editProposed.date > effectiveMaxDate
  );
  const modalRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const previouslyFocused = document.activeElement;
    const timer = window.setTimeout(() => {
      reasonInputRef.current?.focus();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const reasonChars = reason.replace(/\s+/g, ' ').trim().length;
  const reasonValid = reasonChars >= 5 && reasonChars <= 300;
  const rawReasonChars = reason.length;

  const handleProposedChange = (key, value) => {
    setEditProposed((prev) => ({ ...prev, [key]: value }));
  };

  const buildProposed = () => {
    if (selectedAction !== 'edit') return {};
    const next = { ...editProposed };
    if (!next.subscriptionType) delete next.subscriptionType;
    if (!next.date) delete next.date;
    if (!next.timeIn) delete next.timeIn;
    if (!next.timeOut) delete next.timeOut;
    return next;
  };

  const handleSubmit = () => {
    if (isSubmitting) return;
    if (!reasonValid) return;
    if (isFutureProposedDate) return;
    if (mode === 'reason') {
      onSubmit({ reason: reason.replace(/\s+/g, ' ').trim().slice(0, 300) });
      return;
    }
    onSubmit({
      action: selectedAction,
      proposed: buildProposed(),
      reason: reason.replace(/\s+/g, ' ').trim().slice(0, 300),
    });
  };

  const submitLabel =
    mode === 'reason'
      ? 'Submit'
      : selectedAction === 'void'
        ? 'Request Void'
        : selectedAction === 'restore'
          ? 'Request Restore'
          : 'Submit Change Request';

  const modalContent = (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
      onClick={isSubmitting ? undefined : onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-request-modal-title"
    >
      <div
        ref={modalRef}
        className="my-auto w-full max-w-md space-y-4 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="change-request-modal-title" className="text-base font-bold text-text-primary">
            {mode === 'reason' ? 'Reason Required' : 'Request Attendance Change'}
          </h3>
            <button
              type="button"
              aria-label="Close change request modal"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-lg p-1.5 text-text-secondary transition-colors hover:bg-surface-muted disabled:opacity-40"
            >
              <X size={18} aria-hidden="true" />
            </button>
        </div>

        {mode === 'request' && log ? (
          <div className="rounded-xl border border-border-subtle bg-surface-muted/60 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <span className="text-text-muted">Member</span>
              <span className="font-semibold text-text-primary text-right break-words [overflow-wrap:anywhere]">
                {log.memberName || '—'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-text-muted">Date</span>
              <span className="font-semibold text-text-primary text-right tabular-nums">{log.date || '—'}</span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-text-muted">Category</span>
              <span className="font-semibold text-text-primary text-right">
                {log.subscriptionType === 'monthly subscription' ? 'Monthly Subscription' : 'Daily Pass'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-text-muted">Times</span>
              <span className="font-semibold text-text-primary text-right tabular-nums">
                {log.timeIn || '—'} → {log.timeOut || '—'}
              </span>
            </div>
            {log.status === 'void' ? (
              <div className="flex items-start justify-between gap-3">
                <span className="text-text-muted">Status</span>
                <span className="font-semibold text-danger text-right">Voided</span>
              </div>
            ) : null}
          </div>
        ) : null}

        {mode === 'request' ? (
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
              Request Type
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {ACTION_OPTIONS.map((option) => {
                const disabledChoice =
                  option.value === 'restore' ? log?.status !== 'void' : option.value === 'void' ? log?.status === 'void' : false;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selectedAction === option.value}
                    disabled={disabledChoice || isSubmitting}
                    onClick={() => setSelectedAction(option.value)}
                    className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                      selectedAction === option.value
                        ? 'bg-red-600 text-white border-red-600'
                        : 'border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent disabled:opacity-40'
                    }`}
                    title={disabledChoice ? 'Not available for this entry' : option.label}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {mode === 'request' && selectedAction === 'edit' ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-text-primary">Proposed changes</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">Category</label>
                <select
                  value={editProposed.subscriptionType}
                  onChange={(e) => handleProposedChange('subscriptionType', e.target.value)}
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs text-text-primary"
                >
                  {SUBSCRIPTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-surface text-text-primary">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">Date</label>
                <input
                  type="date"
                  value={editProposed.date}
                  max={effectiveMaxDate}
                  onChange={(e) => handleProposedChange('date', e.target.value)}
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs text-text-primary"
                />
                {isFutureProposedDate ? (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    Proposed date cannot be in the future.
                  </p>
                ) : null}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">Time In</label>
                <input
                  type="time"
                  value={editProposed.timeIn}
                  onChange={(e) => handleProposedChange('timeIn', e.target.value)}
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs text-text-primary"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">Time Out</label>
                <input
                  type="time"
                  value={editProposed.timeOut}
                  onChange={(e) => handleProposedChange('timeOut', e.target.value)}
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs text-text-primary"
                />
              </div>
            </div>
          </div>
        ) : null}

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="change-request-reason" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              Reason <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <span className={`text-[11px] tabular-nums ${reasonValid ? 'text-text-muted' : 'text-danger'}`}>
              {rawReasonChars}/300
            </span>
          </div>
          <textarea
            id="change-request-reason"
            ref={reasonInputRef}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 300))}
            disabled={isSubmitting}
            placeholder={mode === 'request' ? 'Why is this change needed? Owner will review it.' : 'Explain this safe same-day edit.'}
            className={`w-full rounded-xl bg-surface-subtle border px-3 py-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500 ${
              reasonValid || !reason ? 'border-border-default' : 'border-danger focus:ring-danger'
            }`}
            aria-invalid={!reasonValid && !!reason}
          />
          {!reasonValid && reason ? (
            <p role="alert" className="mt-1 text-xs text-danger">
              Reason must be 5 to 300 characters.
            </p>
          ) : null}
          {error ? <p role="alert" className="mt-1 text-xs text-danger">{error}</p> : null}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-xl border border-border-default bg-surface px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:bg-surface-muted disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting || !reasonValid || isFutureProposedDate}
            onClick={handleSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Submitting...' : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
