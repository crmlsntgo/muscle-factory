import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { motion as Motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Copy,
  Crown,
  Info,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getPrivilegedUsers,
  revokePrivilegedUser,
  updatePrivilegedUser,
  upsertPrivilegedUser,
} from '../services/firestoreService';
import { useAuth } from '../context/AuthContext';
import ConfirmModal from '../components/Common/ConfirmModal';
import { validateAlphabeticName, validateEmail } from '../utils/validators';

const PRIVILEGED_UID_RE = /^[A-Za-z0-9_-]{20,128}$/;

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'super-admin', label: 'Super Admin' },
];

const initialForm = {
  uid: '',
  name: '',
  email: '',
  role: 'admin',
};

const initialFormErrors = {
  uid: '',
  name: '',
  email: '',
};

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');
const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const normalizeRole = (role) => (role === 'super-admin' ? 'super-admin' : 'admin');
const formatRoleLabel = (role) => (normalizeRole(role) === 'super-admin' ? 'Super Admin' : 'Admin');

const formatDisplayName = (name) => {
  if (!name) return 'Unnamed account';
  if (name.includes('@')) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const getInitials = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'PA';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
};

const formatCreatedDate = (value) => {
  if (!value) return '—';

  let ms = 0;
  if (typeof value === 'number') {
    ms = value;
  } else if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) ms = parsed;
  } else if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value.toMillis === 'function') {
    ms = value.toMillis();
  } else if (typeof value.seconds === 'number') {
    ms = value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1_000_000);
  }

  if (!ms || Number.isNaN(ms)) return '—';
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const validateUidInput = (value) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/[\s/]/.test(trimmed)) return 'UID cannot contain spaces or slashes.';
  if (!PRIVILEGED_UID_RE.test(trimmed)) {
    return 'UID must be 20–128 characters using letters, numbers, underscores, or hyphens.';
  }
  return '';
};

const validateNameInput = (value) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (trimmed.length > 80) return 'Name must be 80 characters or fewer.';
  if (!validateAlphabeticName(trimmed)) {
    return 'Name may contain letters, spaces, apostrophes, and hyphens only.';
  }
  return '';
};

const validateEmailInput = (value) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (!validateEmail(trimmed)) return 'Enter a valid email address.';
  return '';
};

function useModalBehavior(isOpen, onClose, disabled = false) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (disabled) return;
        e.preventDefault();
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose, disabled]);
}

export default function AdminUsersPage() {
  const { user } = useAuth();
  const shouldReduce = useReducedMotion();
  const currentUid = user?.uid || '';

  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [viewMode, setViewMode] = useState('table');

  const [form, setForm] = useState(initialForm);
  const [formErrors, setFormErrors] = useState(initialFormErrors);

  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', role: 'admin' });
  const [editErrors, setEditErrors] = useState({ name: '', email: '' });

  const [revokeTarget, setRevokeTarget] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');

  const mountedRef = useRef(true);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const fetchAdmins = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setIsRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const data = await getPrivilegedUsers();
      if (!mountedRef.current) return;
      setAdmins(data);
    } catch {
      console.error('Failed to load privileged accounts');
      if (mountedRef.current) toast.error('Failed to load privileged accounts');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchAdmins();
  }, [fetchAdmins]);

  const superAdminCount = useMemo(
    () => admins.filter((admin) => normalizeRole(admin.role) === 'super-admin').length,
    [admins]
  );

  const adminCount = useMemo(
    () => admins.filter((admin) => normalizeRole(admin.role) === 'admin').length,
    [admins]
  );

  const uniqueUidCount = useMemo(
    () => new Set(admins.map((admin) => admin.uid || admin.id).filter(Boolean)).size,
    [admins]
  );

  const duplicateUids = useMemo(() => {
    const superUids = new Set();
    const adminUids = new Set();

    admins.forEach((admin) => {
      const uid = admin.uid || admin.id;
      if (!uid) return;
      if (normalizeRole(admin.role) === 'super-admin') superUids.add(uid);
      else adminUids.add(uid);
    });

    const duplicates = new Set();
    superUids.forEach((uid) => {
      if (adminUids.has(uid)) duplicates.add(uid);
    });
    return duplicates;
  }, [admins]);

  const trimmedUid = form.uid.trim();
  const duplicateGrantEntries = useMemo(
    () => (trimmedUid ? admins.filter((admin) => (admin.uid || admin.id) === trimmedUid) : []),
    [admins, trimmedUid]
  );
  const hasDuplicateUid = duplicateGrantEntries.length > 0;

  const filteredAdmins = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return admins.filter((admin) => {
      if (roleFilter !== 'all' && normalizeRole(admin.role) !== roleFilter) return false;
      if (!term) return true;

      const role = formatRoleLabel(admin.role).toLowerCase();
      const uid = (admin.uid || admin.id || '').toLowerCase();
      const name = (admin.name || '').toLowerCase();
      const email = (admin.email || '').toLowerCase();

      return role.includes(term) || uid.includes(term) || name.includes(term) || email.includes(term);
    });
  }, [admins, roleFilter, searchTerm]);

  const getRowState = (admin) => {
    const uid = admin.uid || admin.id || '';
    const isSelf = Boolean(uid && uid === currentUid);
    const isLastSuperAdmin = normalizeRole(admin.role) === 'super-admin' && superAdminCount <= 1;
    const revokeDisabledReason = isSelf
      ? 'You cannot revoke your own active access'
      : isLastSuperAdmin
        ? 'At least one Super Admin must remain'
        : '';

    return {
      uid,
      isSelf,
      isLastSuperAdmin,
      revokeDisabledReason,
      isDual: duplicateUids.has(uid),
    };
  };

  const copyUid = async (uid, key) => {
    if (!uid) return;
    try {
      await navigator.clipboard.writeText(uid);
      if (!mountedRef.current) return;
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedKey('');
      }, 1600);
    } catch {
      console.error('Failed to copy UID');
      toast.error('Unable to copy UID');
    }
  };

  const handleUidChange = (value) => {
    setForm((prev) => ({ ...prev, uid: value }));
    setFormErrors((prev) => ({ ...prev, uid: validateUidInput(value) }));
  };

  const handleNameChange = (value) => {
    setForm((prev) => ({ ...prev, name: value }));
    setFormErrors((prev) => ({ ...prev, name: validateNameInput(value) }));
  };

  const handleEmailChange = (value) => {
    setForm((prev) => ({ ...prev, email: value }));
    setFormErrors((prev) => ({ ...prev, email: validateEmailInput(value) }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    const uid = form.uid.trim();
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const role = normalizeRole(form.role);

    const nextErrors = { ...initialFormErrors };

    if (!uid) {
      nextErrors.uid = 'Firebase Auth UID is required.';
    } else if (/[\s/]/.test(uid) || !PRIVILEGED_UID_RE.test(uid)) {
      nextErrors.uid = 'UID must be 20–128 characters using letters, numbers, underscores, or hyphens.';
    }

    if (!name) {
      nextErrors.name = 'Display name is required.';
    } else if (name.length > 80) {
      nextErrors.name = 'Name must be 80 characters or fewer.';
    } else if (!validateAlphabeticName(name)) {
      nextErrors.name = 'Name may contain letters, spaces, apostrophes, and hyphens only.';
    }

    if (!email) {
      nextErrors.email = 'Email address is required.';
    } else if (!validateEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (nextErrors.uid || nextErrors.name || nextErrors.email) {
      setFormErrors(nextErrors);
      toast.error(nextErrors.uid || nextErrors.name || nextErrors.email);
      return;
    }

    const existingRoles = admins
      .filter((admin) => (admin.uid || admin.id) === uid)
      .map((admin) => formatRoleLabel(admin.role));

    if (existingRoles.length > 0) {
      const message = `This UID already has ${existingRoles.join(' & ')} access. Use Edit on the existing row to update details or change roles.`;
      setFormErrors((prev) => ({ ...prev, uid: message }));
      toast.error('This UID already has privileged access. Use Edit on the existing row.');
      return;
    }

    setFormErrors(initialFormErrors);
    setSaving(true);

    try {
      await upsertPrivilegedUser(uid, { name, email }, role);
      if (mountedRef.current) {
        toast.success(`${formatRoleLabel(role)} access granted`);
        setForm(initialForm);
        setFormErrors(initialFormErrors);
      }
      await fetchAdmins({ silent: true });
    } catch (err) {
      console.error('Failed to grant privileged access');
      const knownMessages = {
        'invalid-uid': 'Enter a valid Firebase Auth UID (20–128 letters, numbers, underscores, or hyphens).',
        'invalid-input': 'Enter a valid display name and email address.',
        'permission-denied': 'You do not have permission to grant privileged access.',
      };
      toast.error(knownMessages[err?.code] || 'Failed to grant privileged access');
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  };

  const handleEditOpen = (admin) => {
    const uid = admin.uid || admin.id || '';
    setEditTarget({ ...admin, uid, role: normalizeRole(admin.role) });
    setEditForm({
      name: admin.name || '',
      email: admin.email || '',
      role: normalizeRole(admin.role),
    });
    setEditErrors({ name: '', email: '' });
  };

  const closeEditModal = useCallback(() => {
    if (updating) return;
    setEditTarget(null);
  }, [updating]);

  useModalBehavior(Boolean(editTarget), closeEditModal, updating);

  const editUid = editTarget?.uid || '';
  const editIsSelf = Boolean(editUid && editUid === currentUid);
  const editIsLastSuperAdmin = editTarget?.role === 'super-admin' && superAdminCount <= 1;
  const editRoleLocked = editTarget?.role === 'super-admin' && (editIsSelf || editIsLastSuperAdmin);
  const editRoleLockNote = editIsSelf
    ? 'You cannot demote your own Super Admin account.'
    : 'At least one Super Admin must remain.';

  const handleEditNameChange = (value) => {
    setEditForm((prev) => ({ ...prev, name: value }));
    setEditErrors((prev) => ({ ...prev, name: validateNameInput(value) }));
  };

  const handleEditEmailChange = (value) => {
    setEditForm((prev) => ({ ...prev, email: value }));
    setEditErrors((prev) => ({ ...prev, email: validateEmailInput(value) }));
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editTarget || updating) return;

    const name = editForm.name.trim();
    const email = editForm.email.trim().toLowerCase();
    const fromRole = normalizeRole(editTarget.role);
    const toRole = normalizeRole(editForm.role);

    const nextErrors = { name: '', email: '' };
    if (!name) {
      nextErrors.name = 'Display name is required.';
    } else if (name.length > 80) {
      nextErrors.name = 'Name must be 80 characters or fewer.';
    } else if (!validateAlphabeticName(name)) {
      nextErrors.name = 'Name may contain letters, spaces, apostrophes, and hyphens only.';
    }

    if (!email) {
      nextErrors.email = 'Email address is required.';
    } else if (!validateEmail(email)) {
      nextErrors.email = 'Enter a valid email address.';
    }

    if (nextErrors.name || nextErrors.email) {
      setEditErrors(nextErrors);
      toast.error(nextErrors.name || nextErrors.email);
      return;
    }

    if (fromRole === 'super-admin' && toRole === 'admin' && editRoleLocked) {
      toast.error(editIsSelf ? 'You cannot change your own Super Admin role.' : 'At least one Super Admin must remain.');
      return;
    }

    setUpdating(true);
    try {
      await updatePrivilegedUser(editTarget.uid, { name, email }, { fromRole, toRole });
      if (mountedRef.current) {
        toast.success(fromRole === toRole ? 'Privileged account updated' : `Role changed to ${formatRoleLabel(toRole)}`);
        setEditTarget(null);
      }
      await fetchAdmins({ silent: true });
    } catch (err) {
      console.error('Failed to update privileged account');
      const knownMessages = {
        'self-role-change': 'You cannot change your own Super Admin role.',
        'last-super-admin': 'At least one Super Admin must remain.',
        'account-not-found': 'This privileged account no longer exists.',
        'invalid-input': 'Enter a valid display name and email address.',
        'permission-denied': 'You do not have permission to update privileged accounts.',
      };
      toast.error(knownMessages[err?.code] || 'Failed to update privileged account');
    } finally {
      if (mountedRef.current) setUpdating(false);
    }
  };

  const handleRevokeOpen = (admin) => {
    const uid = admin.uid || admin.id || '';
    const isSelf = Boolean(uid && uid === currentUid);
    const isLastSuperAdmin = normalizeRole(admin.role) === 'super-admin' && superAdminCount <= 1;

    if (isSelf) {
      toast.error('You cannot revoke your own active access');
      return;
    }
    if (isLastSuperAdmin) {
      toast.error('At least one Super Admin must remain');
      return;
    }

    setRevokeTarget({ ...admin, uid, role: normalizeRole(admin.role) });
  };

  const handleRevokeCancel = useCallback(() => {
    if (revoking) return;
    setRevokeTarget(null);
  }, [revoking]);

  const handleRevokeConfirm = async () => {
    if (!revokeTarget || revoking) return;

    const { uid, role } = revokeTarget;
    setRevoking(true);
    try {
      await revokePrivilegedUser(uid, role);
      if (mountedRef.current) {
        setAdmins((prev) =>
          prev.filter((row) => !((row.uid || row.id) === uid && normalizeRole(row.role) === role))
        );
        setRevokeTarget(null);
        toast.success(`${formatRoleLabel(role)} access revoked`);
      }
      await fetchAdmins({ silent: true });
    } catch (err) {
      console.error('Failed to revoke privileged access');
      const knownMessages = {
        'self-revoke': 'You cannot revoke your own active access.',
        'last-super-admin': 'At least one Super Admin must remain.',
        'permission-denied': 'You do not have permission to revoke privileged access.',
      };
      toast.error(knownMessages[err?.code] || 'Failed to revoke privileged access');
    } finally {
      if (mountedRef.current) setRevoking(false);
    }
  };

  const resetFilters = () => {
    setRoleFilter('all');
    setSearchTerm('');
  };

  const inputClass =
    'w-full px-4 py-2.5 rounded-xl bg-surface-subtle border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500';

  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  const uidDescribedBy =
    [formErrors.uid ? 'grant-uid-error' : null, hasDuplicateUid ? 'grant-uid-duplicate' : null]
      .filter(Boolean)
      .join(' ') || undefined;

  const roleBadge = (role) =>
    normalizeRole(role) === 'super-admin' ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-subtle px-2.5 py-0.5 text-xs font-semibold text-accent">
        <ShieldCheck size={12} aria-hidden="true" />
        Super Admin
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-text-secondary">
        <Shield size={12} aria-hidden="true" />
        Admin
      </span>
    );

  const dualRoleBadge = (
    <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-[rgba(245,158,11,0.14)] px-2 py-0.5 text-[10px] font-semibold text-amber-500">
      Dual Role
    </span>
  );

  const renderRoleCell = (admin, isDual) => (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {roleBadge(admin.role)}
      {isDual ? dualRoleBadge : null}
    </div>
  );

  const renderActions = (admin, rowState) => {
    const displayName = formatDisplayName(admin.name);
    const roleLabel = formatRoleLabel(admin.role);
    const copyKey = `${admin.role}_${rowState.uid}`;

    return (
      <div className="inline-flex items-center justify-end gap-1.5">
        <button
          type="button"
          aria-label={`Edit ${displayName}`}
          title="Edit account"
          onClick={() => handleEditOpen(admin)}
          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
        >
          <Pencil size={15} aria-hidden="true" />
        </button>
        <span title={rowState.revokeDisabledReason || undefined} className="inline-flex">
          <button
            type="button"
            aria-label={`Revoke ${roleLabel} access for ${displayName}`}
            title={rowState.revokeDisabledReason || 'Revoke access'}
            disabled={Boolean(rowState.revokeDisabledReason)}
            onClick={() => handleRevokeOpen(admin)}
            className="p-2 rounded-lg border border-red-500/30 bg-surface text-danger transition-colors hover:border-red-500/60 hover:bg-accent-subtle disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <UserMinus size={15} aria-hidden="true" />
          </button>
        </span>
        <button
          type="button"
          aria-label="Copy UID"
          title={copiedKey === copyKey ? 'Copied' : 'Copy UID'}
          onClick={() => copyUid(rowState.uid, copyKey)}
          className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
        >
          {copiedKey === copyKey ? (
            <Check size={15} className="text-emerald-500" aria-hidden="true" />
          ) : (
            <Copy size={15} aria-hidden="true" />
          )}
        </button>
      </div>
    );
  };

  const revokeMessage = revokeTarget
    ? `Are you sure you want to revoke ${formatRoleLabel(revokeTarget.role)} access for "${formatDisplayName(revokeTarget.name)}"? They will lose access immediately, but their Firebase Authentication login will remain intact.`
    : '';

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              SUPER ADMIN · ACCESS CONTROL
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary flex items-center gap-2.5">
              <ShieldCheck size={22} className="text-accent" aria-hidden="true" />
              Privileged Account Manager
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Assign, update, or revoke Admin and Super Admin access for existing Firebase Auth accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fetchAdmins({ silent: true })}
              disabled={isRefreshing || loading}
              aria-label="Refresh privileged accounts"
              title="Refresh privileged accounts"
              className="inline-flex items-center justify-center rounded-xl border border-border-default bg-surface p-2.5 text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            aria-pressed={roleFilter === 'all'}
            className={`relative overflow-hidden rounded-2xl bg-surface border p-5 shadow-sm text-left transition-colors ${
              roleFilter === 'all' ? 'border-accent' : 'border-border-subtle hover:border-border-default'
            }`}
          >
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <ShieldCheck size={14} aria-hidden="true" />
              Total Privileged
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{uniqueUidCount}</p>
            <p className="mt-0.5 text-xs text-text-muted">Unique UIDs across both roles</p>
          </button>

          <button
            type="button"
            onClick={() => setRoleFilter('super-admin')}
            aria-pressed={roleFilter === 'super-admin'}
            className={`rounded-2xl bg-surface border p-5 shadow-sm text-left transition-colors ${
              roleFilter === 'super-admin' ? 'border-accent' : 'border-border-subtle hover:border-border-default'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <Crown size={14} aria-hidden="true" />
              Super Admins
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{superAdminCount}</p>
            <p className="mt-0.5 text-xs text-text-muted">Role manager &amp; full control</p>
          </button>

          <button
            type="button"
            onClick={() => setRoleFilter('admin')}
            aria-pressed={roleFilter === 'admin'}
            className={`rounded-2xl bg-surface border p-5 shadow-sm text-left transition-colors ${
              roleFilter === 'admin' ? 'border-accent' : 'border-border-subtle hover:border-border-default'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <Shield size={14} aria-hidden="true" />
              Standard Admins
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{adminCount}</p>
            <p className="mt-0.5 text-xs text-text-muted">Front-desk &amp; member management</p>
          </button>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3.5">
            <div className="flex items-center gap-2">
              <UserPlus size={18} className="text-accent" aria-hidden="true" />
              <h2 className="text-base font-bold text-text-primary">Grant Privileged Access</h2>
            </div>
            <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-muted px-3 py-1 text-xs font-medium text-text-secondary">
              Existing Firebase Auth accounts only
            </span>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-border-subtle bg-surface-muted/60 p-3.5 text-xs text-text-secondary">
            <Info size={15} className="shrink-0 mt-0.5 text-accent" aria-hidden="true" />
            <p>
              Assigns role permissions to an existing Firebase Authentication UID (find it in Firebase Console
              &rarr; Authentication &rarr; Users). Does not create a login password.
            </p>
          </div>

          <form noValidate onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div>
                <span id="grant-role-label" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                  Role <span className="text-danger" aria-hidden="true">*</span>
                </span>
                <div
                  role="group"
                  aria-labelledby="grant-role-label"
                  className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
                >
                  {ROLE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={form.role === option.value}
                      onClick={() => setForm((prev) => ({ ...prev, role: option.value }))}
                      className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                        form.role === option.value
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="grant-uid" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                  Firebase Auth UID <span className="text-danger" aria-hidden="true">*</span>
                </label>
                <input
                  id="grant-uid"
                  type="text"
                  value={form.uid}
                  onChange={(e) => handleUidChange(e.target.value)}
                  className={`${inputClass} font-mono text-xs ${formErrors.uid ? 'border-danger focus:ring-danger' : ''}`}
                  placeholder="20–128 char Auth UID"
                  minLength={20}
                  maxLength={128}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={!!formErrors.uid}
                  aria-describedby={uidDescribedBy}
                  required
                />
                {formErrors.uid ? (
                  <p id="grant-uid-error" role="alert" className="mt-1 text-xs text-danger">
                    {formErrors.uid}
                  </p>
                ) : null}
                {hasDuplicateUid ? (
                  <p
                    id="grant-uid-duplicate"
                    role="alert"
                    className="mt-1 text-xs text-amber-500"
                  >
                    This UID already has{' '}
                    {duplicateGrantEntries.map((entry) => formatRoleLabel(entry.role)).join(' & ')} access.
                    Use Edit on the existing row to update details or change roles.
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="grant-name" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                  Display Name <span className="text-danger" aria-hidden="true">*</span>
                </label>
                <input
                  id="grant-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  className={`${inputClass} ${formErrors.name ? 'border-danger focus:ring-danger' : ''}`}
                  placeholder="e.g. Juan Dela Cruz"
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={!!formErrors.name}
                  aria-describedby={formErrors.name ? 'grant-name-error' : undefined}
                  required
                />
                {formErrors.name ? (
                  <p id="grant-name-error" role="alert" className="mt-1 text-xs text-danger">
                    {formErrors.name}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="grant-email" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                  Email Address <span className="text-danger" aria-hidden="true">*</span>
                </label>
                <input
                  id="grant-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => handleEmailChange(e.target.value)}
                  className={`${inputClass} ${formErrors.email ? 'border-danger focus:ring-danger' : ''}`}
                  placeholder="admin@email.com"
                  maxLength={254}
                  autoComplete="off"
                  aria-invalid={!!formErrors.email}
                  aria-describedby={formErrors.email ? 'grant-email-error' : undefined}
                  required
                />
                {formErrors.email ? (
                  <p id="grant-email-error" role="alert" className="mt-1 text-xs text-danger">
                    {formErrors.email}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto"
              >
                <UserPlus size={16} aria-hidden="true" />
                <span>
                  {saving
                    ? 'Granting...'
                    : form.role === 'super-admin'
                      ? 'Grant Super Admin Access'
                      : 'Grant Admin Access'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </Motion.div>

      <Motion.div {...fadeIn(0.12)}>
        <section className="rounded-2xl bg-surface border border-border-subtle p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-surface-muted p-1 border border-border-subtle overflow-visible">
              {[
                { id: 'all', label: 'All', count: admins.length },
                { id: 'super-admin', label: 'Super Admin', count: superAdminCount },
                { id: 'admin', label: 'Admin', count: adminCount },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={roleFilter === tab.id}
                  onClick={() => setRoleFilter(tab.id)}
                  className={`shrink-0 whitespace-nowrap leading-normal rounded-lg px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                    roleFilter === tab.id
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-64 sm:flex-none">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" size={15} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search privileged accounts"
                  maxLength={80}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(stripControlChars(e.target.value).slice(0, 80))}
                  placeholder="Search name, email, UID, role..."
                  className="w-full pl-9 pr-8 py-2 text-xs rounded-xl bg-surface-muted border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500"
                />
                {searchTerm ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="hidden md:inline-flex rounded-xl border border-border-subtle bg-surface-muted p-1">
                <button
                  type="button"
                  aria-pressed={viewMode === 'table'}
                  aria-label="Table view"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    viewMode === 'table' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <List size={14} aria-hidden="true" />
                  Table
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'cards'}
                  aria-label="Cards view"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    viewMode === 'cards' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <LayoutGrid size={14} aria-hidden="true" />
                  Cards
                </button>
              </div>
            </div>
          </div>

          {duplicateUids.size > 0 ? (
            <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3.5 flex items-start gap-2 text-xs text-amber-500">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                <strong>Dual Role detected:</strong> {duplicateUids.size} UID
                {duplicateUids.size === 1 ? ' appears' : 's appear'} in both Super Admin and Admin collections.
                Review the flagged rows and revoke the extra role entry to keep access clean.
              </p>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center h-48">
              <div className="animate-spin rounded-full h-8 w-8 border-2 border-accent border-t-transparent" />
            </div>
          ) : admins.length === 0 ? (
            <div className="p-12 text-center text-text-muted">
              <Info size={30} className="mx-auto mb-2 opacity-60" aria-hidden="true" />
              <p className="font-semibold text-sm text-text-primary">No privileged accounts yet.</p>
              <p className="text-xs mt-1">
                Grant Admin or Super Admin access above using an existing Firebase Auth UID.
              </p>
            </div>
          ) : filteredAdmins.length === 0 ? (
            <div className="p-12 text-center text-text-muted">
              <Info size={30} className="mx-auto mb-2 opacity-60" aria-hidden="true" />
              <p className="font-semibold text-sm text-text-primary">No matching privileged accounts found.</p>
              <p className="text-xs mt-1 mb-4">Try adjusting your role filter or search keywords.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border-default bg-surface px-4 py-2 text-xs font-semibold text-text-primary transition-colors hover:border-accent hover:text-accent"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
              <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 ${viewMode === 'table' ? 'md:hidden' : ''}`}>
                {filteredAdmins.map((admin) => {
                  const rowState = getRowState(admin);
                  const copyKey = `${admin.role}_${rowState.uid}`;
                  const displayName = formatDisplayName(admin.name);
                  const created = formatCreatedDate(admin.createdAt);

                  return (
                    <div
                      key={`${admin.role}_${admin.id}`}
                      className="rounded-2xl border border-border-subtle bg-surface-muted/50 p-4 flex flex-col h-full"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-xs font-bold text-accent tabular-nums">
                            {getInitials(admin.name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-sm text-text-primary truncate max-w-[170px]">
                                {displayName}
                              </p>
                              {rowState.isSelf ? (
                                <span className="rounded-full bg-surface border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                                  You
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs text-text-muted truncate max-w-[200px]" title={admin.email || undefined}>
                              {admin.email || '—'}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">{renderRoleCell(admin, rowState.isDual)}</div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2 text-xs">
                        <span className="font-mono text-text-secondary truncate" title={rowState.uid}>
                          {rowState.uid}
                        </span>
                        <button
                          type="button"
                          aria-label="Copy UID"
                          title={copiedKey === copyKey ? 'Copied' : 'Copy UID'}
                          onClick={() => copyUid(rowState.uid, copyKey)}
                          className="shrink-0 rounded-md p-1 text-text-muted transition-colors hover:text-accent"
                        >
                          {copiedKey === copyKey ? (
                            <Check size={14} className="text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Copy size={14} aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      <p className="mt-2 text-[11px] text-text-muted tabular-nums">Created: {created}</p>

                      <div className="mt-auto pt-3 flex items-center justify-end border-t border-border-subtle">
                        {renderActions(admin, rowState)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className={`${viewMode === 'table' ? 'hidden md:block' : 'hidden'} overflow-x-auto`}>
                <table className="w-full text-sm text-left">
                  <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                    <tr>
                      <th className="px-3 py-3.5 text-left">Account</th>
                      <th className="px-3 py-3.5 text-left">Role</th>
                      <th className="px-3 py-3.5 text-left">UID</th>
                      <th className="px-3 py-3.5 text-left">Created</th>
                      <th className="px-3 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAdmins.map((admin) => {
                      const rowState = getRowState(admin);
                      const copyKey = `${admin.role}_${rowState.uid}`;
                      const displayName = formatDisplayName(admin.name);
                      const created = formatCreatedDate(admin.createdAt);

                      return (
                        <tr
                          key={`${admin.role}_${admin.id}`}
                          className="border-b border-border-subtle/50 transition-colors hover:bg-surface-muted/50"
                        >
                          <td className="px-3 py-3.5 text-left">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-xs font-bold text-accent tabular-nums">
                                {getInitials(admin.name)}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-text-primary truncate max-w-[190px]">
                                    {displayName}
                                  </span>
                                  {rowState.isSelf ? (
                                    <span className="rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-[10px] font-medium text-text-muted">
                                      You
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs text-text-muted truncate max-w-[220px]" title={admin.email || undefined}>
                                  {admin.email || '—'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="px-3 py-3.5 text-left whitespace-nowrap">
                            {renderRoleCell(admin, rowState.isDual)}
                          </td>

                          <td className="px-3 py-3.5 text-left">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="font-mono text-xs text-text-secondary truncate max-w-[120px] lg:max-w-[180px]"
                                title={rowState.uid}
                              >
                                {rowState.uid}
                              </span>
                              <button
                                type="button"
                                aria-label="Copy UID"
                                title={copiedKey === copyKey ? 'Copied' : 'Copy UID'}
                                onClick={() => copyUid(rowState.uid, copyKey)}
                                className="shrink-0 rounded-md p-1 text-text-muted transition-colors hover:text-accent"
                              >
                                {copiedKey === copyKey ? (
                                  <Check size={14} className="text-emerald-500" aria-hidden="true" />
                                ) : (
                                  <Copy size={14} aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="px-3 py-3.5 text-left whitespace-nowrap tabular-nums text-text-secondary">
                            {created}
                          </td>

                          <td className="px-3 py-3.5 text-right whitespace-nowrap">
                            {renderActions(admin, rowState)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-text-muted tabular-nums">
                  Showing {filteredAdmins.length} of {admins.length} privileged accounts
                </p>
              </div>
            </>
          )}
        </section>
      </Motion.div>

      {editTarget && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4"
              onClick={closeEditModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-account-title"
            >
              <div
                className="my-auto w-full max-w-lg space-y-5 rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-subtle text-accent">
                      <Pencil size={18} aria-hidden="true" />
                    </span>
                    <div>
                      <h3 id="edit-account-title" className="text-lg font-bold text-text-primary">
                        Edit Privileged Account
                      </h3>
                      <p className="text-xs text-text-muted">
                        Update display details or move this account between roles.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={updating}
                    aria-label="Close edit modal"
                    onClick={closeEditModal}
                    className="rounded-lg p-1.5 text-text-secondary hover:bg-surface-muted disabled:opacity-40"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>

                <form noValidate onSubmit={handleEditSave} className="space-y-4">
                  <div>
                    <label htmlFor="edit-uid" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                      Firebase Auth UID
                    </label>
                    <div className="relative">
                      <input
                        id="edit-uid"
                        type="text"
                        value={editUid}
                        readOnly
                        className={`${inputClass} font-mono text-xs pr-11`}
                      />
                      <button
                        type="button"
                        aria-label="Copy UID"
                        title={copiedKey === `modal_${editUid}` ? 'Copied' : 'Copy UID'}
                        onClick={() => copyUid(editUid, `modal_${editUid}`)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-text-muted transition-colors hover:text-accent"
                      >
                        {copiedKey === `modal_${editUid}` ? (
                          <Check size={15} className="text-emerald-500" aria-hidden="true" />
                        ) : (
                          <Copy size={15} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="edit-name" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                        Display Name <span className="text-danger" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="edit-name"
                        type="text"
                        value={editForm.name}
                        onChange={(e) => handleEditNameChange(e.target.value)}
                        className={`${inputClass} ${editErrors.name ? 'border-danger focus:ring-danger' : ''}`}
                        placeholder="e.g. Juan Dela Cruz"
                        maxLength={80}
                        autoComplete="off"
                        aria-invalid={!!editErrors.name}
                        aria-describedby={editErrors.name ? 'edit-name-error' : undefined}
                        required
                      />
                      {editErrors.name ? (
                        <p id="edit-name-error" role="alert" className="mt-1 text-xs text-danger">
                          {editErrors.name}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label htmlFor="edit-email" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                        Email Address <span className="text-danger" aria-hidden="true">*</span>
                      </label>
                      <input
                        id="edit-email"
                        type="email"
                        value={editForm.email}
                        onChange={(e) => handleEditEmailChange(e.target.value)}
                        className={`${inputClass} ${editErrors.email ? 'border-danger focus:ring-danger' : ''}`}
                        placeholder="admin@email.com"
                        maxLength={254}
                        autoComplete="off"
                        aria-invalid={!!editErrors.email}
                        aria-describedby={editErrors.email ? 'edit-email-error' : undefined}
                        required
                      />
                      {editErrors.email ? (
                        <p id="edit-email-error" role="alert" className="mt-1 text-xs text-danger">
                          {editErrors.email}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div>
                    <span id="edit-role-label" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted mb-1.5">
                      Role <span className="text-danger" aria-hidden="true">*</span>
                    </span>
                    <div
                      role="group"
                      aria-labelledby="edit-role-label"
                      className="grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-muted p-1"
                    >
                      <button
                        type="button"
                        aria-pressed={editForm.role === 'admin'}
                        disabled={editRoleLocked}
                        title={editRoleLocked ? editRoleLockNote : undefined}
                        onClick={() => setEditForm((prev) => ({ ...prev, role: 'admin' }))}
                        className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                          editForm.role === 'admin'
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        Admin
                      </button>
                      <button
                        type="button"
                        aria-pressed={editForm.role === 'super-admin'}
                        onClick={() => setEditForm((prev) => ({ ...prev, role: 'super-admin' }))}
                        className={`rounded-lg py-2 px-3 text-xs font-semibold transition-colors ${
                          editForm.role === 'super-admin'
                            ? 'bg-red-600 text-white shadow-sm'
                            : 'text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        Super Admin
                      </button>
                    </div>
                    {editRoleLocked ? (
                      <p className="mt-1.5 text-xs text-amber-500">{editRoleLockNote}</p>
                    ) : null}
                  </div>

                  {editForm.role !== normalizeRole(editTarget.role) ? (
                    <div className="rounded-xl border border-amber-500/35 bg-[rgba(245,158,11,0.1)] p-3.5 flex items-start gap-2 text-xs text-amber-500">
                      <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                      <p>
                        Moves this account from {formatRoleLabel(editTarget.role)} to {formatRoleLabel(editForm.role)}{' '}
                        and removes the old role document atomically.
                      </p>
                    </div>
                  ) : null}

                  <div className="flex gap-3 pt-2 border-t border-border-subtle">
                    <button
                      type="button"
                      disabled={updating}
                      onClick={closeEditModal}
                      className="flex-1 py-2.5 rounded-xl border border-border-default bg-surface hover:bg-surface-muted disabled:opacity-50 text-text-secondary text-sm font-semibold transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={updating}
                      className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors"
                    >
                      <Check size={15} aria-hidden="true" />
                      <span>{updating ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}

      <ConfirmModal
        isOpen={Boolean(revokeTarget)}
        onClose={handleRevokeCancel}
        onConfirm={handleRevokeConfirm}
        title="Revoke Privileged Access"
        message={revokeMessage}
        loading={revoking}
        confirmLabel="Revoke Access"
        loadingLabel="Revoking..."
      />
    </div>
  );
}
