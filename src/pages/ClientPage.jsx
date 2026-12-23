import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/useActiveUser';
import {
  getClients,
  createClient,
  updateClient,
  archiveClient,
  restoreClient,
  linkClientToAccount,
  findVerifiedUserByEmail,
  syncClientProfile,
  getUserClient,
} from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { validateAlphabeticName, validateClientInputs, validateEmail } from '../utils/validators';
import { kgToLb, lbToKg, cmToFt, ftToCm, calculateAll } from '../utils/calculators';
import { computeClientProfileDiff } from '../utils/clientSync';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { useTheme } from '../context/useTheme';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import {
  Archive, ArchiveRestore, ArrowLeftRight, ArrowUp, ArrowUpDown, ArrowDown,
  Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, Flame, LayoutGrid, Link2,
  List, Pencil, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, UserCheck, Users, X,
} from 'lucide-react';

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS_RE = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

const stripControlChars = (value) => value.replace(CTRL_CHARS_RE, '').replace(/[\r\n]/g, '');

const emailHasStats = (match) =>
  Boolean(
    match &&
      match.statsConfigured !== false &&
      (match.gender === 'male' || match.gender === 'female') &&
      Number(match.age) > 0 &&
      Number(match.weight?.value) > 0 &&
      Number(match.height?.value) > 0
  );

const toSafeNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const formatOwnerDisplayName = (name) => {
  if (!name) return 'Unnamed Client';
  if (name.includes('@')) return name;
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
};

const getInitials = (name) => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'CL';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
};

const toKg = (client) => {
  const value = toSafeNum(client?.weight?.value);
  if (value <= 0) return null;
  return client?.weight?.unit === 'lb' ? lbToKg(value) : value;
};

const convertWeightValue = (val, from, to) => {
  const num = toSafeNum(val);
  if (!val || !Number.isFinite(num) || num <= 0) return '';
  if (from === to) return val;
  const converted = to === 'lb' ? kgToLb(num) : lbToKg(num);
  const rounded = Math.round(converted * 10) / 10;
  return rounded.toString();
};

const convertHeightValue = (val, from, to) => {
  const num = toSafeNum(val);
  if (!val || !Number.isFinite(num) || num <= 0) return '';
  if (from === to) return val;
  const converted = to === 'ft' ? cmToFt(num) : ftToCm(num);
  const rounded = to === 'ft' ? Math.round(converted * 100) / 100 : Math.round(converted * 10) / 10;
  return rounded.toString();
};

const computeClientTargets = (client) => {
  const age = toSafeNum(client?.age);
  const weightKg = toKg(client);
  const heightCmRaw = toSafeNum(client?.height?.value);
  const heightCm = client?.height?.unit === 'ft' ? ftToCm(heightCmRaw) : heightCmRaw;
  if (!age || age <= 0 || !weightKg || weightKg <= 0 || !heightCm || heightCm <= 0) return null;
  try {
    return calculateAll({
      weight: weightKg,
      weightUnit: 'kg',
      height: heightCm,
      heightUnit: 'cm',
      age,
      gender: client?.gender || 'male',
      activityLevel: client?.activityLevel || 'moderate',
      goal: client?.goal || 'maintain',
    });
  } catch {
    return null;
  }
};

const bmiOf = (client) => {
  const targets = computeClientTargets(client);
  if (!targets || targets.heightCm <= 0) return null;
  const bmi = targets.weightKg / ((targets.heightCm / 100) ** 2);
  return bmi;
};

const bmiCategory = (bmi) => {
  if (bmi == null || !Number.isFinite(bmi)) return null;
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy';
  if (bmi < 30) return 'Overweight';
  return 'Obesity';
};

const formatOptionalDate = (ts) => {
  if (!ts) return null;
  try {
    let date;
    if (typeof ts.toDate === 'function') date = ts.toDate();
    else if (ts.seconds != null) date = new Date(ts.seconds * 1000);
    else if (ts instanceof Date) date = ts;
    else {
      const parsed = new Date(ts);
      if (Number.isNaN(parsed.getTime())) return null;
      date = parsed;
    }
    if (!date || Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return null;
  }
};

const copyEmail = async (email) => {
  try {
    await navigator.clipboard.writeText(email);
    toast.success('Email copied');
  } catch {
    toast.error('Could not copy email');
  }
};

export default function ClientPage() {
  const { user } = useAuth();
  const { activeUserId, activeUserData, switchToUser, switchToMainAccount } = useActiveUser();
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
  const [linkedProfilesById, setLinkedProfilesById] = useState({});
  const [syncModalClient, setSyncModalClient] = useState(null);
  const driftCheckSeqRef = useRef(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingClient, setEditingClient] = useState(null);
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [archiveModal, setArchiveModal] = useState({ open: false, clientId: null, clientName: '' });
const [switchModal, setSwitchModal] = useState({ open: false, client: null });
const [linkModal, setLinkModal] = useState({ open: false, client: null });
const [sortConfig, setSortConfig] = useState({ key: 'name', direction: 'asc' });
const [statusFilter, setStatusFilter] = useState('all');
  const [archiving, setArchiving] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState('table');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [goalFilter, setGoalFilter] = useState('all');
  const [linkFilter, setLinkFilter] = useState('all');
  const [drawerClient, setDrawerClient] = useState(null);
  const [formErrors, setFormErrors] = useState({
    name: '', email: '', age: '', weight: '', height: '', goal: '',
  });
  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    gender: 'male',
    age: '',
    heightValue: '',
    heightUnit: 'cm',
    weightValue: '',
    weightUnit: 'kg',
    activityLevel: 'moderate',
    goal: 'maintain',
  });

  const modalRef = useRef(null);
  const previouslyFocusedRef = useRef(null);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const ageRef = useRef(null);
  const weightRef = useRef(null);
  const heightRef = useRef(null);
  const lookupTimerRef = useRef(null);
  const lookupCounterRef = useRef(0);
  const [lookupStatus, setLookupStatus] = useState('idle');
  const [lookupMatch, setLookupMatch] = useState(null);
  const [autoFillSnapshot, setAutoFillSnapshot] = useState(null);
  const [autoFilled, setAutoFilled] = useState(false);
  const formRef = useRef(null);

  const clearLookup = useCallback(() => {
    if (lookupTimerRef.current) {
      clearTimeout(lookupTimerRef.current);
      lookupTimerRef.current = null;
    }
    lookupCounterRef.current += 1;
    setLookupStatus('idle');
    setLookupMatch(null);
    setAutoFillSnapshot(null);
    setAutoFilled(false);
  }, []);

  const resetForm = useCallback(() => {
    clearLookup();
    setForm({
      name: '',
      email: '',
      gender: 'male',
      age: '',
      heightValue: '',
      heightUnit: 'cm',
      weightValue: '',
      weightUnit: 'kg',
      activityLevel: 'moderate',
      goal: 'maintain',
    });
    setNameError('');
    setEmailError('');
    setFormErrors({ name: '', email: '', age: '', weight: '', height: '', goal: '' });
    setEditingClient(null);
  }, [clearLookup]);

  const handleUndoAutoFill = () => {
    if (!autoFillSnapshot) return;
    setForm(autoFillSnapshot);
    setAutoFillSnapshot(null);
    setAutoFilled(false);
    setFormErrors({ name: '', email: '', age: '', weight: '', height: '', goal: '' });
    setNameError('');
  };

  const closeSyncModal = () => {
    setSyncModalClient(null);
  };

  const handleSyncLatest = async () => {
    const target = syncModalClient;
    if (!target?.id || !target.linkedUserId) return;
    const diff = clientDiffsById[target.id];
    if (!diff?.hasDrift || Object.keys(diff.patch || {}).length === 0) return;
    try {
      const result = await syncClientProfile(target.id, target.linkedUserId, diff.patch);
      if (result.updated) {
        setClients((prev) =>
          prev.map((c) =>
            c.id === target.id
              ? { ...c, ...diff.patch, updatedAt: new Date().toISOString(), lastSyncedAt: new Date().toISOString() }
              : c
          )
        );
        await fetchData({ silent: true });
        toast.success(`Synced latest profile for ${target.name}`);
      } else {
        toast.error('Nothing to sync');
      }
      closeSyncModal();
    } catch (err) {
      if (err?.code === 'sync-target-mismatch') {
        toast.error('Sync target mismatch — refresh and try again.');
      } else {
        toast.error('Failed to sync latest profile');
      }
      closeSyncModal();
    }
  };

  useEffect(() => {
    if (!syncModalClient) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKey = (e) => {
      if (e.key === 'Escape') closeSyncModal();
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [syncModalClient]);

  const handleOpenModal = () => {
    setShowModal(true);
    // Store currently focused element to restore later
    previouslyFocusedRef.current = document.activeElement;
    // Focus will be moved to the first input after render via useEffect
  };

  const handleCloseModal = useCallback(() => {
    setShowModal(false);
    resetForm();
    // Restore focus to trigger element
    if (previouslyFocusedRef.current && typeof previouslyFocusedRef.current.focus === 'function') {
      previouslyFocusedRef.current.focus();
    }
  }, [resetForm]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  // Focus management & scroll lock for modal
  useEffect(() => {
    if (!showModal) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const modal = modalRef.current;
    if (!modal) {
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    // Find first focusable element
    const focusableElements = modal.querySelectorAll(
      'input, select, button, [tabindex]:not([tabindex="-1"])'
    );
    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!saving) handleCloseModal();
        return;
      }

      if (e.key === 'Tab') {
        if (e.shiftKey) {
          if (document.activeElement === firstFocusable) {
            e.preventDefault();
            lastFocusable?.focus();
          }
        } else {
          if (document.activeElement === lastFocusable) {
            e.preventDefault();
            firstFocusable?.focus();
          }
        }
      }
    };

    // Move focus to first input after render
    setTimeout(() => {
      firstFocusable?.focus();
    }, 0);

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [showModal, saving, handleCloseModal]);

  useEffect(() => {
    if (!showModal || editingClient) {
      return undefined;
    }
    const trimmed = form.email.trim();
    if (!trimmed || !validateEmail(trimmed)) {
      return undefined;
    }
    const normalized = trimmed.toLowerCase();
    const alreadyInRoster = clients.some(
      (c) => (c.email || '').trim().toLowerCase() === normalized
    );
    if (alreadyInRoster) {
      setLookupStatus('rosterDuplicate');
      setLookupMatch(null);
      setAutoFilled(false);
      setAutoFillSnapshot(null);
      return undefined;
    }
    setLookupStatus('checking');
    lookupCounterRef.current += 1;
    const seq = lookupCounterRef.current;
    lookupTimerRef.current = setTimeout(async () => {
      try {
        if (seq !== lookupCounterRef.current) return;
        const result = await findVerifiedUserByEmail(trimmed);
        if (seq !== lookupCounterRef.current) return;
        if (result.error || !result.found) {
          setLookupStatus('idle');
          setLookupMatch(null);
          setAutoFilled(false);
          setAutoFillSnapshot(null);
          return;
        }
        if (result.ambiguous) {
          setLookupStatus('ambiguous');
          setLookupMatch({ ambiguous: true });
          setAutoFilled(false);
          setAutoFillSnapshot(null);
          return;
        }
        if (!result.verified) {
          setLookupStatus('unverified');
          setLookupMatch({ found: true, verified: false });
          setAutoFilled(false);
          setAutoFillSnapshot(null);
          return;
        }
        const snapshot = { ...formRef.current };
        setAutoFillSnapshot(snapshot);
        const next = { ...snapshot };
        if (typeof result.name === 'string' && result.name.trim()) {
          const safeName = stripControlChars(result.name.trim()).slice(0, 80);
          next.name = safeName;
          const nameErr =
            safeName.trim() && !validateAlphabeticName(safeName.trim()) ? 'Name must contain letters only' : '';
          setNameError(nameErr);
        }
        if (result.gender === 'male' || result.gender === 'female') next.gender = result.gender;
        if (Number(result.age) > 0) next.age = String(Math.round(Number(result.age)));
        if (Number(result.weight?.value) > 0) {
          next.weightValue = String(result.weight.value);
          if (result.weight.unit === 'lb' || result.weight.unit === 'kg') next.weightUnit = result.weight.unit;
        }
        if (Number(result.height?.value) > 0) {
          next.heightValue = String(result.height.value);
          if (result.height.unit === 'cm' || result.height.unit === 'ft') next.heightUnit = result.height.unit;
        }
        if (result.activityLevel && ACTIVITY_LEVELS.some((l) => l.value === result.activityLevel)) {
          next.activityLevel = result.activityLevel;
        }
        if (result.goal && Object.prototype.hasOwnProperty.call(GOAL_PRESETS, result.goal)) {
          next.goal = result.goal;
        }
        next.email = snapshot.email;
        setForm(next);
        setAutoFilled(true);
        setLookupMatch(result);
        setLookupStatus('verified');
        setFormErrors((prev) => {
          const nextErr = { ...prev };
          const changed = ['name', 'age', 'weightValue', 'heightValue', 'goal'].filter(
            (key) => snapshot[key] !== next[key]
          );
          if (changed.includes('name')) nextErr.name = '';
          if (changed.includes('age')) nextErr.age = '';
          if (changed.includes('weightValue')) nextErr.weight = '';
          if (changed.includes('heightValue')) nextErr.height = '';
          if (changed.includes('goal')) nextErr.goal = '';
          return nextErr;
        });
      } catch {
        setLookupStatus('idle');
        setLookupMatch(null);
        setAutoFilled(false);
        setAutoFillSnapshot(null);
      }
    }, 400);
    return () => {
      if (lookupTimerRef.current) {
        clearTimeout(lookupTimerRef.current);
        lookupTimerRef.current = null;
      }
      lookupCounterRef.current += 1;
      setLookupStatus('idle');
      setLookupMatch(null);
      setAutoFillSnapshot(null);
      setAutoFilled(false);
    };
  }, [form.email, showModal, editingClient, clients, clearLookup]);
  // Detail drawer Escape & scroll lock
  useEffect(() => {
    if (!drawerClient || showModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleDrawerKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (switchModal.open || linkModal.open || archiveModal.open) return;
        e.preventDefault();
        setDrawerClient(null);
      }
    };

    document.addEventListener('keydown', handleDrawerKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDrawerKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerClient, showModal, switchModal.open, linkModal.open, archiveModal.open]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const clientsData = await getClients(user.uid, { includeArchived: showArchived });
      if (!mountedRef.current) return;
      setClients(clientsData);
      try {
        const seq = (driftCheckSeqRef.current += 1);
        const linkedUids = [
          ...new Set(
            clientsData
              .filter((c) => c.status !== 'archived' && c.linkedUserId)
              .map((c) => c.linkedUserId)
          ),
        ];
        const results = await Promise.allSettled(linkedUids.map((uid) => getUserClient(uid)));
        if (!mountedRef.current) return;
        if (seq !== driftCheckSeqRef.current) return;
        const profiles = {};
        linkedUids.forEach((uid, index) => {
          const entry = results[index];
          if (entry.status !== 'fulfilled') return;
          const doc = entry.value;
          if (doc) profiles[uid] = doc;
        });
        setLinkedProfilesById(profiles);
      } catch {
        // Drift check failures fail silently.
      }
    } catch {
      console.error('Failed to load clients');
      if (mountedRef.current) toast.error('Failed to load data');
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [user, showArchived]);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (hasLoadedRef.current) {
      setIsRefreshing(true);
      fetchData({ silent: true });
    } else {
      hasLoadedRef.current = true;
      fetchData({ silent: false });
    }
  }, [user, showArchived, fetchData]);

  const handleAddClient = () => {
    resetForm();
    handleOpenModal();
  };

  const handleEditClient = (client) => {
    setEditingClient(client);
    setForm({
      name: client.name || '',
      email: client.email || '',
      gender: client.gender || 'male',
      age: client.age?.toString() || '',
      heightValue: client.height?.value?.toString() || '',
      heightUnit: client.height?.unit || 'cm',
      weightValue: client.weight?.value?.toString() || '',
      weightUnit: client.weight?.unit || 'kg',
      activityLevel: client.activityLevel || 'moderate',
      goal: client.goal || 'maintain',
    });
    const nextNameErr = client.name && !validateAlphabeticName(client.name) ? 'Name must contain letters only' : '';
    const nextEmailErr = client.email && !validateEmail(client.email) ? 'Enter a valid email address' : '';
    setNameError(nextNameErr);
    setEmailError(nextEmailErr);
    setFormErrors({ name: nextNameErr, email: nextEmailErr, age: '', weight: '', height: '', goal: '' });
    handleOpenModal();
  };

  const handleChange = (key, value) => {
    let nextValue = value;
    if (key === 'name') {
      nextValue = stripControlChars(value).slice(0, 80);
    } else if (key === 'email') {
      nextValue = stripControlChars(value).slice(0, 254);
    }

    setForm((p) => ({ ...p, [key]: nextValue }));

    if (key === 'name') {
      const trimmed = nextValue.trim();
      const err = trimmed && !validateAlphabeticName(trimmed) ? 'Name must contain letters only' : '';
      setNameError(err);
      setFormErrors((prev) => ({ ...prev, name: err }));
    } else if (key === 'email') {
      const trimmed = nextValue.trim();
      const err = trimmed && !validateEmail(trimmed) ? 'Enter a valid email address' : '';
      setEmailError(err);
      setFormErrors((prev) => ({ ...prev, email: err }));
    } else if (key === 'age') {
      setFormErrors((prev) => ({ ...prev, age: '' }));
    } else if (key === 'weightValue') {
      setFormErrors((prev) => ({ ...prev, weight: '' }));
    } else if (key === 'heightValue') {
      setFormErrors((prev) => ({ ...prev, height: '' }));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;

    const errorsOut = {
      name: '', email: '', age: '', weight: '', height: '', goal: '',
    };
    const normalizedEmail = form.email.trim();
    const normalizedName = form.name.replace(/\s+/g, ' ').trim();

    if (!normalizedName) {
      errorsOut.name = 'Name is required';
    } else if (normalizedName.length > 80) {
      errorsOut.name = 'Name must be 80 characters or fewer';
    } else if (!validateAlphabeticName(normalizedName)) {
      errorsOut.name = 'Name must contain letters only';
    }
    if (editingClient && !normalizedEmail) {
      errorsOut.email = 'Email is required';
    } else if (normalizedEmail && (normalizedEmail.length > 254 || !validateEmail(normalizedEmail))) {
      errorsOut.email = 'Enter a valid email address';
    }

    const ageNum = form.age === '' ? NaN : Number(form.age);
    if (!Number.isFinite(ageNum) || ageNum < 10 || ageNum > 120) {
      errorsOut.age = 'Age must be between 10 and 120';
    }
    const weightNum = form.weightValue === '' ? NaN : Number(form.weightValue);
    if (!Number.isFinite(weightNum) || weightNum <= 0) {
      errorsOut.weight = 'Enter a valid weight';
    }
    const heightNum = form.heightValue === '' ? NaN : Number(form.heightValue);
    if (!Number.isFinite(heightNum) || heightNum <= 0) {
      errorsOut.height = 'Enter a valid height';
    }

    if (!errorsOut.age && !errorsOut.weight && !errorsOut.height) {
      const weightKg = form.weightUnit === 'lb' ? lbToKg(weightNum) : weightNum;
      const heightCm = form.heightUnit === 'ft' ? ftToCm(heightNum) : heightNum;
      const metricErrs = validateClientInputs({
        age: ageNum,
        weight: weightKg,
        height: heightCm,
      });
      if (metricErrs.age) errorsOut.age = metricErrs.age;
      if (metricErrs.weight) errorsOut.weight = metricErrs.weight;
      if (metricErrs.height) errorsOut.height = metricErrs.height;
    }

    if (Object.values(errorsOut).some((x) => x)) {
      setFormErrors(errorsOut);
      setNameError(errorsOut.name);
      setEmailError(errorsOut.email);
      if (errorsOut.name) nameRef.current?.focus();
      else if (errorsOut.email) emailRef.current?.focus();
      else if (errorsOut.age) ageRef.current?.focus();
      else if (errorsOut.weight) weightRef.current?.focus();
      else if (errorsOut.height) heightRef.current?.focus();
      return;
    }
    setFormErrors({ name: '', email: '', age: '', weight: '', height: '', goal: '' });
    setNameError('');
    setEmailError('');

    setSaving(true);
    try {
      const clientData = {
        name: normalizedName,
        email: normalizedEmail,
        gender: form.gender,
        age: ageNum,
        height: { value: heightNum, unit: form.heightUnit },
        weight: { value: weightNum, unit: form.weightUnit },
        activityLevel: form.activityLevel,
        goal: form.goal,
      };

      if (editingClient) {
        await updateClient(editingClient.id, clientData);
        toast.success('Client updated!');
      } else {
        const createdClient = await createClient(user.uid, clientData);
        toast.success(createdClient?.linkedExistingUser ? 'Client linked to existing account!' : 'Client added!');
      }

      handleCloseModal();
      setIsRefreshing(true);
      await fetchData({ silent: true });
    } catch (err) {
      if (err?.code === 'duplicate-client-email') {
        setEmailError('A client with this email already exists.');
        setFormErrors((prev) => ({ ...prev, email: 'A client with this email already exists.' }));
        toast.error('A client with this email already exists.');
      } else if (err?.code === 'ambiguous-account-link') {
        setEmailError('Multiple accounts match this email — enter details manually.');
        setFormErrors((prev) => ({ ...prev, email: 'Multiple accounts match this email — enter details manually.' }));
      } else {
        toast.error('Failed to save client');
      }
      console.error('Failed to save client');
    } finally {
      setSaving(false);
    }
  };

  const handleSwapAccount = (client) => {
    if (client.status === 'archived') {
      toast.error('Archived clients cannot be opened');
      return;
    }
    if (activeUserId === client.id) {
      toast('You are already switched');
      return;
    }
    setSwitchModal({ open: true, client });
  };

  const confirmSwitchAccount = () => {
    const client = switchModal.client;
    if (!client) return;
    switchToUser(client.id, {
      name: client.name,
      email: client.email,
      isClient: true,
    });
    toast.success(`Switched to ${client.name}'s account`);
    setSwitchModal({ open: false, client: null });
  };

  const handleSwitchBackToMain = () => {
    if (!user?.uid) return;
    switchToMainAccount(user.uid);
    toast.success('Switched back to your profile');
    navigate('/profile');
  };

  const handleLinkAccount = (client) => {
    if (!client.email) {
      toast.error('A client email is required before linking an account.');
      return;
    }
    setLinkModal({ open: true, client });
  };

  const confirmLinkAccount = async () => {
    const client = linkModal.client;
    if (!client || saving) return;
    setSaving(true);
    try {
      await linkClientToAccount(client.id, client.email);
      toast.success('Account link added');
      setLinkModal({ open: false, client: null });
      setIsRefreshing(true);
      await fetchData({ silent: true });
    } catch {
      toast.error('Account link could not be verified');
      console.error('Failed to link client account');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveClick = (client) => {
    setArchiveModal({ open: true, clientId: client.id, clientName: client.name });
  };

  const handleArchiveConfirm = async () => {
    if (archiving) return;
    setArchiving(true);
    try {
      await archiveClient(archiveModal.clientId);
      setArchiveModal({ open: false, clientId: null, clientName: '' });
      try {
        setIsRefreshing(true);
        await fetchData({ silent: true });
      } catch {
        console.error('Failed to refresh clients after archive');
        toast.error('Client archived but failed to refresh list');
        return;
      }
      toast.success('Client archived');
    } catch {
      toast.error('Failed to archive client');
      console.error('Failed to archive client');
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (client) => {
    if (archiving) return;
    setArchiving(true);
    try {
      await restoreClient(client.id);
      toast.success('Client restored');
      setIsRefreshing(true);
      await fetchData({ silent: true });
    } catch {
      toast.error('Failed to restore client');
      console.error('Failed to restore client');
    } finally {
      setArchiving(false);
    }
  };

  const handleArchiveCancel = () => {
    setArchiveModal({ open: false, clientId: null, clientName: '' });
  };

  const openDetailDrawer = (client) => {
    setDrawerClient(client);
  };

  const closeDetailDrawer = () => {
    setDrawerClient(null);
  };

  const handleModalUnitToggle = (field, newUnit) => {
    const currentUnit = field === 'weight' ? form.weightUnit : form.heightUnit;
    if (currentUnit === newUnit) return;
    const rawValue = field === 'weight' ? form.weightValue : form.heightValue;
    const num = toSafeNum(rawValue);
    if (!rawValue || !Number.isFinite(num) || num <= 0) {
      handleChange(field === 'weight' ? 'weightUnit' : 'heightUnit', newUnit);
      return;
    }
    if (field === 'weight') {
      const converted = convertWeightValue(rawValue, currentUnit, newUnit);
      handleChange('weightValue', converted);
    } else {
      const converted = convertHeightValue(rawValue, currentUnit, newUnit);
      handleChange('heightValue', converted);
    }
    handleChange(field === 'weight' ? 'weightUnit' : 'heightUnit', newUnit);
  };

  const filteredClients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return clients.filter((client) => {
      const isActive = client.status !== 'archived';
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'archived' && client.status !== 'archived') return false;
      if (goalFilter !== 'all' && client.goal !== goalFilter) return false;
      if (linkFilter === 'linked' && !client.linkedUserId) return false;
      if (linkFilter === 'unlinked' && client.linkedUserId) return false;
      if (!term) return true;
      return (
        (client.name || '').toLowerCase().includes(term) ||
        (client.email || '').toLowerCase().includes(term)
      );
    });
  }, [clients, searchTerm, statusFilter, goalFilter, linkFilter]);

  const sortedClients = useMemo(() => {
    const rows = [...filteredClients];
    const { key, direction } = sortConfig;
    rows.sort((a, b) => {
      let aValue;
      let bValue;
      if (key === 'age' || key === 'weight') {
        aValue = key === 'weight' ? toKg(a) : a.age ?? null;
        bValue = key === 'weight' ? toKg(b) : b.age ?? null;
        if (aValue == null && bValue == null) return 0;
        if (aValue == null) return 1;
        if (bValue == null) return -1;
        return direction === 'asc' ? aValue - bValue : bValue - aValue;
      }
      if (key === 'target') {
        const aTarget = computeClientTargets(a);
        const bTarget = computeClientTargets(b);
        aValue = aTarget ? aTarget.calories : null;
        bValue = bTarget ? bTarget.calories : null;
        if (aValue == null && bValue == null) return 0;
        if (aValue == null) return 1;
        if (bValue == null) return -1;
        return direction === 'asc' ? aValue - bValue : bValue - aValue;
      }
      if (key === 'name') {
        aValue = (a.name || '').toLowerCase();
        bValue = (b.name || '').toLowerCase();
      } else if (key === 'goal') {
        aValue = (a.goal || '').toLowerCase();
        bValue = (b.goal || '').toLowerCase();
      } else {
        aValue = (a[key] || '').toString().toLowerCase();
        bValue = (b[key] || '').toString().toLowerCase();
      }
      if (aValue < bValue) return direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return direction === 'asc' ? 1 : -1;
      return 0;
    });
    return rows;
  }, [filteredClients, sortConfig]);

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: 'asc' };
    });
    setCurrentPage(1);
  };

  const handlePageSize = (size) => {
    setPageSize(size);
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(sortedClients.length / pageSize));
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);
  const paginatedClients = sortedClients.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const renderSortIcon = (key) => {
    if (sortConfig.key !== key) return <ArrowUpDown size={13} className="text-text-muted" aria-hidden="true" />;
    return sortConfig.direction === 'asc' ? (
      <ArrowUp size={13} className="text-accent" aria-hidden="true" />
    ) : (
      <ArrowDown size={13} className="text-accent" aria-hidden="true" />
    );
  };

  const activeCount = clients.filter((c) => c.status !== 'archived').length;
  const archivedCount = clients.filter((c) => c.status === 'archived').length;
  const linkedActiveCount = clients.filter((c) => c.status !== 'archived' && c.linkedUserId).length;
  const unlinkedActiveCount = clients.filter((c) => c.status !== 'archived' && !c.linkedUserId).length;
  const activeTargets = clients
    .filter((c) => c.status !== 'archived')
    .map((c) => computeClientTargets(c))
    .filter(Boolean);
  const avgTargetKcal =
    activeTargets.length > 0
      ? Math.round(activeTargets.reduce((sum, t) => sum + t.calories, 0) / activeTargets.length)
      : null;
  const avgTargetLabel = avgTargetKcal !== null ? `${avgTargetKcal.toLocaleString()} kcal` : '—';

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface-subtle border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent';

  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const macroPalette = {
    protein: isDark ? '#ef4444' : '#dc2626',
    carbs: isDark ? '#e2e8f0' : '#1e293b',
    fats: isDark ? '#f59e0b' : '#d97706',
  };

  const activeDrawerClient = useMemo(() => {
    if (!drawerClient) return null;
    return clients.find((c) => c.id === drawerClient.id) || drawerClient;
  }, [drawerClient, clients]);

  const clientDiffsById = useMemo(() => {
    const map = {};
    clients.forEach((client) => {
      const linkedUid = client.linkedUserId;
      if (!linkedUid) return;
      const userDoc = linkedProfilesById[linkedUid];
      if (!userDoc) return;
      map[client.id] = computeClientProfileDiff(client, userDoc, null);
    });
    return map;
  }, [clients, linkedProfilesById]);

  const modalPreview = useMemo(() => {
    const targets = computeClientTargets({
      age: form.age,
      weight: { value: form.weightValue, unit: form.weightUnit },
      height: { value: form.heightValue, unit: form.heightUnit },
      gender: form.gender,
      activityLevel: form.activityLevel,
      goal: form.goal,
    });
    if (!targets) return null;
    const bmi = targets.heightCm > 0 ? targets.weightKg / ((targets.heightCm / 100) ** 2) : null;
    return { ...targets, bmi };
  }, [form]);
  const shouldReduce = useReducedMotion();
  const fadeIn = (delay = 0) =>
    shouldReduce
      ? {}
      : {
          initial: { opacity: 0, y: 12 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.32, delay },
        };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <Motion.div {...fadeIn(0)}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ADMINISTRATION · ROSTER
            </p>
            <h1 className="mt-1 text-2xl font-bold text-text-primary flex items-center gap-2.5">
              Client Management
              {isRefreshing && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-muted px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
                  <span className="h-2 w-2 rounded-full bg-accent animate-pulse" aria-hidden="true" />
                  Syncing
                </span>
              )}
            </h1>
            <p className="text-text-secondary text-sm mt-1">
              {activeUserData ? (
                <>
                  <span className="text-accent">Active: {formatOwnerDisplayName(activeUserData.name)}</span>
                  {' · Client mode'}
                </>
              ) : (
                'Manage athlete profiles, account links, and daily targets.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeUserData && (
              <button
                type="button"
                onClick={handleSwitchBackToMain}
                className="rounded-lg border border-border-default bg-surface px-4 py-2.5 text-sm font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                Switch Back
              </button>
            )}
            <button
              type="button"
              aria-label="Refresh roster and check linked updates"
              title="Refresh roster and check linked updates"
              disabled={isRefreshing || loading}
              onClick={() => {
                setIsRefreshing(true);
                fetchData({ silent: true });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-50"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-pressed={showArchived}
              aria-label={showArchived ? 'Hide archived clients' : 'Show archived clients'}
              onClick={() => {
                const next = !showArchived;
                if (!next && statusFilter === 'archived') setStatusFilter('active');
                setShowArchived(next);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-3 py-2.5 text-sm font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent aria-pressed:border-accent aria-pressed:text-accent"
            >
              {showArchived ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              <span className="hidden sm:inline">{showArchived ? 'Hide Archived' : 'Show Archived'}</span>
            </button>
            <button
              type="button"
              onClick={handleAddClient}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white shadow-sm shadow-red-600/20 transition-colors hover:bg-red-500"
            >
              <Plus size={18} aria-hidden="true" />
              Add Client
            </button>
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.04)}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="relative overflow-hidden rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-red-600" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <Users size={14} aria-hidden="true" />
              Total Roster
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{clients.length}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {activeCount} active · {showArchived ? `${archivedCount} archived` : 'Archived hidden'}
            </p>
          </div>
          <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <UserCheck size={14} aria-hidden="true" />
              Linked Accounts
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">
              {linkedActiveCount} / {activeCount}
            </p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">
              {unlinkedActiveCount > 0 ? `${unlinkedActiveCount} unlinked` : 'All accounts synced'}
            </p>
          </div>
          <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <Flame size={14} aria-hidden="true" />
              Avg. Daily Target
            </p>
            <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{avgTargetLabel}</p>
            <p className="mt-0.5 text-xs text-text-muted tabular-nums">Active roster target</p>
          </div>
          <div className="rounded-2xl bg-surface border border-border-subtle p-5 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted flex items-center gap-1.5">
              <ShieldCheck size={14} aria-hidden="true" />
              Viewing Mode
            </p>
            {activeUserData ? (
              <>
                <p className="mt-1 text-base font-bold tabular-nums text-accent">{formatOwnerDisplayName(activeUserData.name)}</p>
                <button
                  type="button"
                  onClick={handleSwitchBackToMain}
                  className="mt-1 inline-flex rounded-lg border border-accent/30 px-2 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-subtle"
                >
                  Switch back
                </button>
              </>
            ) : (
              <>
                <p className="mt-1 text-base font-bold tabular-nums text-text-primary">Admin Overview</p>
                <p className="mt-0.5 text-xs text-text-muted tabular-nums">Your account</p>
              </>
            )}
          </div>
        </div>
      </Motion.div>

      <Motion.div {...fadeIn(0.08)}>
        <div className="rounded-2xl bg-surface border border-border-subtle p-4 shadow-sm space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={20} aria-hidden="true" />
              <input
                type="text"
                aria-label="Search clients"
                placeholder="Search by name or email..."
                maxLength={80}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(stripControlChars(e.target.value).slice(0, 80));
                  setCurrentPage(1);
                }}
                className="w-full pl-12 pr-12 py-3 rounded-xl bg-surface-muted border border-border-default text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15"
              />
              {searchTerm ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearchTerm('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-text-muted hover:text-text-primary"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <div className="inline-flex rounded-lg bg-surface-muted p-1 border border-border-subtle">
              {['all', 'active', 'archived'].map((status) => {
                const counts = status === 'all' ? clients.length : status === 'active' ? activeCount : archivedCount;
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={statusFilter === status}
                    onClick={() => {
                      if (status === 'archived') setShowArchived(true);
                      setStatusFilter(status);
                      setCurrentPage(1);
                    }}
                    className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      statusFilter === status
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1)} ({counts})
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by goal"
                value={goalFilter}
                onChange={(e) => {
                  setGoalFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="rounded-lg border border-border-default bg-surface px-3 py-2 text-xs font-medium text-text-primary"
              >
                <option value="all" className="bg-surface text-text-primary">All Goals</option>
                {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                  <option key={key} value={key} className="bg-surface text-text-primary">{g.label}</option>
                ))}
              </select>
              <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                {['all', 'linked', 'unlinked'].map((link) => (
                  <button
                    key={link}
                    type="button"
                    aria-pressed={linkFilter === link}
                    onClick={() => {
                      setLinkFilter(link);
                      setCurrentPage(1);
                    }}
                    className={`shrink-0 whitespace-nowrap leading-normal rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                      linkFilter === link
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    {link === 'all' ? 'All Links' : link === 'linked' ? 'Linked' : 'Unlinked'}
                  </button>
                ))}
              </div>
              {(searchTerm || statusFilter !== 'all' || goalFilter !== 'all' || linkFilter !== 'all') ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('all');
                    setGoalFilter('all');
                    setLinkFilter('all');
                    setCurrentPage(1);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  Reset filters
                </button>
              ) : null}
            </div>
            <div className="hidden md:inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                aria-label="Table view"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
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
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'cards' ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                <LayoutGrid size={14} aria-hidden="true" />
                Cards
              </button>
            </div>
          </div>
        </div>
      </Motion.div>

      {/* Roster Display */}
      {sortedClients.length === 0 ? (
        <Motion.div {...fadeIn(0.12)}>
          <div className="card-base p-12 bg-surface text-center rounded-2xl border border-border-subtle">
            <Users size={32} className="mx-auto text-text-muted mb-2" aria-hidden="true" />
            <p className="text-text-muted mb-4">
              {searchTerm || statusFilter !== 'all' || goalFilter !== 'all' || linkFilter !== 'all'
                ? 'No clients match your filters'
                : 'No clients yet'}
            </p>
            {!searchTerm && statusFilter === 'all' && goalFilter === 'all' && linkFilter === 'all' ? (
              <button
                type="button"
                onClick={handleAddClient}
                className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 font-semibold text-white transition-colors hover:bg-red-500"
              >
                <Plus size={16} aria-hidden="true" />
                Add Your First Client
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStatusFilter('all');
                  setGoalFilter('all');
                  setLinkFilter('all');
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-border-default px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
              >
                <RotateCcw size={12} aria-hidden="true" />
                Reset filters
              </button>
            )}
          </div>
        </Motion.div>
      ) : (
        <Motion.div {...fadeIn(0.12)}>
          <div className="card-base p-6 bg-surface rounded-2xl border border-border-subtle shadow-sm">
            <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 ${viewMode === 'table' ? 'md:hidden' : ''}`}>
              {paginatedClients.map((person) => {
                const targets = computeClientTargets(person);
                const totalMacros = targets ? targets.macros.protein + targets.macros.carbs + targets.macros.fats : 0;
                const pPct = totalMacros > 0 ? (targets.macros.protein / totalMacros) * 100 : 0;
                const cPct = totalMacros > 0 ? (targets.macros.carbs / totalMacros) * 100 : 0;
                const fPct = totalMacros > 0 ? (targets.macros.fats / totalMacros) * 100 : 0;
                return (
                  <div
                    key={person.id}
                    onClick={() => openDetailDrawer(person)}
                    className="rounded-2xl bg-surface-muted/50 border border-border-subtle p-5 flex flex-col h-full hover:border-border-default transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent font-bold tabular-nums">
                          {getInitials(person.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-text-primary truncate">{formatOwnerDisplayName(person.name)}</p>
                          <p className="text-xs text-text-muted truncate">{person.email || '—'}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end shrink-0">
                        {person.linkedUserId ? (
                          <span className="inline-flex rounded-full bg-[rgba(16,185,129,0.14)] px-2 py-0.5 text-xs font-medium text-emerald-600">Linked</span>
                        ) : (
                          <span className="inline-flex rounded-full bg-[rgba(245,158,11,0.14)] px-2 py-0.5 text-xs font-medium text-amber-600">Unlinked</span>
                        )}
                        {person.linkedUserId && clientDiffsById[person.id]?.hasDrift ? (
                          <button
                            type="button"
                            aria-label={`Review out-of-sync fields for ${person.name}`}
                            title={(() => {
                              const diff = clientDiffsById[person.id];
                              const labels = diff.changes.map((c) => c.label).join(', ');
                              return `Member updated: ${labels} — click to review & sync`;
                            })()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSyncModalClient(person);
                            }}
                            className="inline-flex rounded-full bg-[rgba(59,130,246,0.14)] px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 transition-colors hover:bg-[rgba(59,130,246,0.24)]"
                          >
                            Out of sync
                          </button>
                        ) : null}
                        {person.status === 'archived' && <span className="inline-flex rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-xs font-medium text-text-secondary">Archived</span>}
                        {activeUserId === person.id && <span className="inline-flex rounded-full border border-red-500/50 px-2 py-0.5 text-xs font-medium text-red-600">Active</span>}
                      </div>
                    </div>

                    <dl className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-surface border border-border-subtle p-3 text-xs tabular-nums">
                      <div>
                        <dt className="text-[11px] text-text-muted">Age</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{person.age || '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-text-muted">Weight</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{person.weight?.value ? `${person.weight.value} ${person.weight.unit}` : '—'}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-text-muted">Height</dt>
                        <dd className="mt-0.5 font-semibold text-text-primary">{person.height?.value ? `${person.height.value} ${person.height.unit}` : '—'}</dd>
                      </div>
                    </dl>

                    <div className="mt-3 rounded-xl bg-surface border border-border-subtle p-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-text-muted font-medium">Daily Target</span>
                        <span className="font-semibold text-text-secondary truncate">
                          {person.goal ? (GOAL_PRESETS[person.goal]?.label ?? person.goal) : '—'}
                        </span>
                      </div>
                      {targets ? (
                        <>
                          <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                            <span className="text-base font-bold text-accent">{targets.calories.toLocaleString()} kcal</span>
                            <span className="text-[11px] text-text-muted">
                              P {targets.macros.protein}g · C {targets.macros.carbs}g · F {targets.macros.fats}g
                            </span>
                          </div>
                          <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                            <span style={{ width: `${pPct}%`, backgroundColor: macroPalette.protein }} />
                            <span style={{ width: `${cPct}%`, backgroundColor: macroPalette.carbs }} />
                            <span style={{ width: `${fPct}%`, backgroundColor: macroPalette.fats }} />
                          </div>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-text-muted">—</p>
                      )}
                    </div>

                    <div className="mt-auto pt-4 flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                      <button type="button" aria-label={`Inspect ${person.name}`} title="Inspect" onClick={() => openDetailDrawer(person)} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"><Eye size={16} aria-hidden="true" /></button>
                      <button type="button" aria-label={`Edit ${person.name}`} title="Edit" onClick={() => handleEditClient(person)} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"><Pencil size={16} aria-hidden="true" /></button>
                      {person.linkedUserId && clientDiffsById[person.id]?.hasDrift ? (
                        <button type="button" aria-label={`Sync latest profile for ${person.name}`} title="Sync latest" onClick={(e) => { e.stopPropagation(); setSyncModalClient(person); }} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"><RefreshCw size={16} aria-hidden="true" /></button>
                      ) : null}
                      <button type="button" aria-label={`Switch to ${person.name}`} title="Switch" onClick={() => handleSwapAccount(person)} disabled={person.status === 'archived'} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"><ArrowLeftRight size={16} aria-hidden="true" /></button>
                      {!person.linkedUserId && person.email && (
                        <button type="button" aria-label={`Link account for ${person.name}`} title="Link" onClick={() => handleLinkAccount(person)} disabled={saving || archiving} className="p-2 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40 disabled:cursor-not-allowed"><Link2 size={16} aria-hidden="true" /></button>
                      )}
                      {person.status === 'archived' ? (
                        <button type="button" aria-label={`Restore ${person.name}`} title="Restore" onClick={() => handleRestore(person)} disabled={archiving} className="p-2 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40 disabled:cursor-not-allowed"><ArchiveRestore size={16} aria-hidden="true" /></button>
                      ) : (
                        <button type="button" aria-label={`Archive ${person.name}`} title="Archive" onClick={() => handleArchiveClick(person)} className="p-2 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"><Archive size={16} aria-hidden="true" /></button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`${viewMode === 'table' ? 'hidden md:block' : 'hidden'} overflow-x-auto`}>
              <table className="w-full text-sm text-left">
                <thead className="text-text-muted text-[11px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap text-left" aria-sort={sortConfig.key === 'name' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('name')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Client {renderSortIcon('name')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'age' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('age')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Age / Gender {renderSortIcon('age')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'weight' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('weight')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Weight {renderSortIcon('weight')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Height</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'goal' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('goal')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Goal {renderSortIcon('goal')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center" aria-sort={sortConfig.key === 'target' ? sortConfig.direction : undefined}>
                      <button type="button" onClick={() => handleSort('target')} className="inline-flex items-center gap-1.5 hover:text-accent">
                        Target {renderSortIcon('target')}
                      </button>
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-center">Status</th>
                    <th className="px-4 py-3.5 whitespace-nowrap text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedClients.map((person) => {
                    const targets = computeClientTargets(person);
                    return (
                      <tr
                        key={person.id}
                        className="border-b border-border-subtle/50 hover:bg-surface-muted/50 cursor-pointer"
                        onClick={() => openDetailDrawer(person)}
                      >
                        <td className="px-4 py-3.5 whitespace-nowrap text-left">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent font-bold tabular-nums">
                              {getInitials(person.name)}
                            </span>
                            <div className="min-w-0 truncate max-w-[220px]" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                aria-label={`Open details for ${person.name}`}
                                onClick={() => openDetailDrawer(person)}
                                className="font-semibold text-text-primary hover:text-accent text-left truncate w-full"
                              >
                                {formatOwnerDisplayName(person.name)}
                              </button>
                              <p className="text-xs text-text-muted truncate">{person.email || '—'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                          {person.age || '—'}
                          {person.gender ? <span className="ml-1 text-xs text-text-muted capitalize">· {person.gender === 'male' ? 'M' : 'F'}</span> : null}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                          {person.weight?.value ? `${person.weight.value} ${person.weight.unit}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums text-text-primary">
                          {person.height?.value ? `${person.height.value} ${person.height.unit}` : '—'}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center">
                          <span className="inline-flex rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-text-secondary border border-border-subtle capitalize">
                            {person.goal ? (GOAL_PRESETS[person.goal]?.label ?? person.goal) : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center tabular-nums">
                          {targets ? (
                            <>
                              <p className="font-semibold text-accent">{targets.calories.toLocaleString()} kcal</p>
                              <p className="text-xs text-text-muted">P {targets.macros.protein}g</p>
                            </>
                          ) : <p className="text-text-muted text-xs">—</p>}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-center">
                          <div className="inline-flex flex-wrap items-center justify-center gap-1">
                            {person.linkedUserId ? (
                              <span className="inline-flex rounded-full bg-[rgba(16,185,129,0.14)] px-2 py-0.5 text-xs font-medium text-emerald-600">Linked</span>
                            ) : (
                              <span className="inline-flex rounded-full bg-[rgba(245,158,11,0.14)] px-2 py-0.5 text-xs font-medium text-amber-600">Unlinked</span>
                            )}
                            {person.linkedUserId && clientDiffsById[person.id]?.hasDrift ? (
                              <button
                                type="button"
                                aria-label={`Review out-of-sync fields for ${person.name}`}
                                title={(() => {
                                  const diff = clientDiffsById[person.id];
                                  const labels = diff.changes.map((c) => c.label).join(', ');
                                  return `Member updated: ${labels} — click to review & sync`;
                                })()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSyncModalClient(person);
                                }}
                                className="inline-flex rounded-full bg-[rgba(59,130,246,0.14)] px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 transition-colors hover:bg-[rgba(59,130,246,0.24)]"
                              >
                                Out of sync
                              </button>
                            ) : null}
                            {person.status === 'archived' ? (
                              <span className="inline-flex rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-xs font-medium text-text-secondary">Archived</span>
                            ) : null}
                            {activeUserId === person.id ? (
                              <span className="inline-flex rounded-full border border-red-500/50 px-2 py-0.5 text-xs font-medium text-red-600">Active</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button type="button" aria-label={`Inspect ${person.name}`} title="Inspect" onClick={() => openDetailDrawer(person)} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent">
                              <Eye size={16} aria-hidden="true" />
                            </button>
                            <button type="button" aria-label={`Edit ${person.name}`} title="Edit" onClick={() => handleEditClient(person)} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent">
                              <Pencil size={16} aria-hidden="true" />
                            </button>
                            {person.linkedUserId && clientDiffsById[person.id]?.hasDrift ? (
                              <button
                                type="button"
                                aria-label={`Sync latest profile for ${person.name}`}
                                title="Sync latest"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSyncModalClient(person);
                                }}
                                className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent"
                              >
                                <RefreshCw size={16} aria-hidden="true" />
                              </button>
                            ) : null}
                            <button type="button" aria-label={`Switch to ${person.name}`} title="Switch" onClick={() => handleSwapAccount(person)} disabled={person.status === 'archived'} className="p-2 rounded-lg border border-border-default bg-surface text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed">
                              <ArrowLeftRight size={16} aria-hidden="true" />
                            </button>
                            {!person.linkedUserId && person.email ? (
                              <button type="button" aria-label={`Link account for ${person.name}`} title="Link" onClick={() => handleLinkAccount(person)} disabled={saving || archiving} className="p-2 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40 disabled:cursor-not-allowed">
                                <Link2 size={16} aria-hidden="true" />
                              </button>
                            ) : null}
                            {person.status === 'archived' ? (
                              <button type="button" aria-label={`Restore ${person.name}`} title="Restore" onClick={() => handleRestore(person)} disabled={archiving} className="p-2 rounded-lg border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40 disabled:cursor-not-allowed">
                                <ArchiveRestore size={16} aria-hidden="true" />
                              </button>
                            ) : (
                              <button type="button" aria-label={`Archive ${person.name}`} title="Archive" onClick={() => handleArchiveClick(person)} className="p-2 rounded-lg border border-red-500/30 bg-[rgba(239,68,68,0.08)] text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]">
                                <Archive size={16} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-text-muted tabular-nums">
                Showing {sortedClients.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, sortedClients.length)} of {sortedClients.length} {sortedClients.length === 1 ? 'client' : 'clients'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => handlePageSize(Number(e.target.value))}
                  className="rounded-lg border border-border-default bg-surface px-2 py-1.5 text-xs font-medium text-text-primary"
                >
                  {[10, 25, 50].map((size) => (
                    <option key={size} value={size} className="bg-surface text-text-primary">{size} / page</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                  Prev
                </button>
                {totalPages > 1 ? (
                  <div className="inline-flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        type="button"
                        aria-label={`Page ${page}`}
                        aria-current={currentPage === page ? 'page' : undefined}
                        onClick={() => setCurrentPage(page)}
                        className={`h-7 min-w-7 rounded-lg px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          currentPage === page
                            ? 'bg-red-600 text-white'
                            : 'border border-border-default bg-surface text-text-secondary hover:border-accent hover:text-accent'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Next
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

        </div>
        </Motion.div>
      )}

      {/* Slide-Over Client Intelligence Drawer */}
      {typeof document !== 'undefined' ? createPortal(
        <AnimatePresence>
          {activeDrawerClient ? (() => {
            const targets = computeClientTargets(activeDrawerClient);
            const bmi = bmiOf(activeDrawerClient);
            const bmiCat = bmiCategory(bmi);
            const createdLabel = formatOptionalDate(activeDrawerClient.createdAt);
            const updatedLabel = formatOptionalDate(activeDrawerClient.updatedAt);
            const activityLabel = ACTIVITY_LEVELS.find((l) => l.value === activeDrawerClient.activityLevel)?.label || activeDrawerClient.activityLevel || '—';
            const goalLabel = GOAL_PRESETS[activeDrawerClient.goal]?.label || activeDrawerClient.goal || '—';
            const secondaryWeight = activeDrawerClient.weight?.value
              ? activeDrawerClient.weight.unit === 'lb'
                ? `${convertWeightValue(activeDrawerClient.weight.value, 'lb', 'kg')} kg`
                : `${convertWeightValue(activeDrawerClient.weight.value, 'kg', 'lb')} lb`
              : null;
            const secondaryHeight = activeDrawerClient.height?.value
              ? activeDrawerClient.height.unit === 'ft'
                ? `${convertHeightValue(activeDrawerClient.height.value, 'ft', 'cm')} cm`
                : `${convertHeightValue(activeDrawerClient.height.value, 'cm', 'ft')} ft`
              : null;
            const totalMacros = targets ? targets.macros.protein + targets.macros.carbs + targets.macros.fats : 0;
            const pPct = totalMacros > 0 ? (targets.macros.protein / totalMacros) * 100 : 0;
            const cPct = totalMacros > 0 ? (targets.macros.carbs / totalMacros) * 100 : 0;
            const fPct = totalMacros > 0 ? (targets.macros.fats / totalMacros) * 100 : 0;

            return (
              <Motion.div
                key="client-drawer-backdrop"
                initial={shouldReduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={shouldReduce ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[300] flex justify-end bg-black/60 backdrop-blur-sm"
                onClick={closeDetailDrawer}
                role="dialog"
                aria-modal="true"
                aria-labelledby="drawer-client-name"
              >
                <Motion.aside
                  initial={shouldReduce ? false : { x: '100%' }}
                  animate={{ x: 0 }}
                  exit={shouldReduce ? undefined : { x: '100%' }}
                  transition={{ type: 'spring', stiffness: 340, damping: 34 }}
                  onClick={(e) => e.stopPropagation()}
                  className="flex h-full w-full max-w-md flex-col overflow-y-auto border-l border-border-subtle bg-surface shadow-2xl"
                >
                  <div className="flex items-start justify-between gap-3 border-b border-border-subtle p-6">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-accent-subtle text-base font-bold text-accent tabular-nums">
                        {getInitials(activeDrawerClient.name)}
                      </span>
                      <div className="min-w-0">
                        <h2 id="drawer-client-name" className="text-lg font-bold text-text-primary truncate">
                          {formatOwnerDisplayName(activeDrawerClient.name)}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {activeDrawerClient.linkedUserId ? (
                            <span className="inline-flex rounded-full bg-[rgba(16,185,129,0.14)] px-2 py-0.5 text-xs font-medium text-emerald-600">Linked</span>
                          ) : (
                            <span className="inline-flex rounded-full bg-[rgba(245,158,11,0.14)] px-2 py-0.5 text-xs font-medium text-amber-600">Unlinked</span>
                          )}
                          {activeDrawerClient.status === 'archived' && (
                            <span className="inline-flex rounded-full bg-surface-muted border border-border-subtle px-2 py-0.5 text-xs font-medium text-text-secondary">Archived</span>
                          )}
                          {activeUserId === activeDrawerClient.id && (
                            <span className="inline-flex rounded-full border border-red-500/50 px-2 py-0.5 text-xs font-medium text-red-600">Active</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Close detail drawer"
                      onClick={closeDetailDrawer}
                      className="rounded-lg p-2 text-text-secondary transition-colors hover:bg-surface-muted hover:text-text-primary"
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-5 p-6">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/60 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-muted">Email</p>
                        <p className="text-sm text-text-primary truncate">{activeDrawerClient.email || 'No email on file'}</p>
                      </div>
                      {activeDrawerClient.email ? (
                        <button
                          type="button"
                          onClick={() => copyEmail(activeDrawerClient.email)}
                          aria-label="Copy client email"
                          title="Copy email"
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border-default bg-surface px-2.5 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                        >
                          <Copy size={13} aria-hidden="true" />
                          Copy
                        </button>
                      ) : null}
                    </div>

                    <div>
                      {(() => {
                        const drawerDiff = activeDrawerClient && clientDiffsById[activeDrawerClient.id];
                        if (!drawerDiff?.hasDrift) return null;
                        const labels = drawerDiff.changes.map((c) => c.label).join(', ');
                        return (
                          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-500/30 bg-[rgba(59,130,246,0.08)] px-3 py-2 text-xs text-blue-600 dark:text-blue-400">
                            <span>Member updated {drawerDiff.changes.length} {drawerDiff.changes.length === 1 ? 'field' : 'fields'} ({labels})</span>
                            <button
                              type="button"
                              onClick={() => setSyncModalClient(activeDrawerClient)}
                              className="rounded-lg border border-blue-500/30 px-2 py-0.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400 transition-colors hover:bg-[rgba(59,130,246,0.16)]"
                            >
                              Sync Latest
                            </button>
                          </div>
                        );
                      })()}
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Body Metrics</p>
                      <div className="grid grid-cols-2 gap-3 tabular-nums">
                        <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-3">
                          <p className="text-[11px] text-text-muted">Age / Gender</p>
                          <p className="mt-0.5 text-sm font-semibold text-text-primary capitalize">
                            {activeDrawerClient.age || '—'} {activeDrawerClient.gender ? `· ${activeDrawerClient.gender}` : ''}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-3">
                          <p className="text-[11px] text-text-muted">BMI</p>
                          <p className="mt-0.5 text-sm font-semibold text-text-primary">
                            {bmi != null ? `${bmi.toFixed(1)}` : '—'}
                            {bmiCat ? <span className="ml-1.5 text-xs font-normal text-text-muted">({bmiCat})</span> : null}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-3">
                          <p className="text-[11px] text-text-muted">Weight</p>
                          <p className="mt-0.5 text-sm font-semibold text-text-primary">
                            {activeDrawerClient.weight?.value ? `${activeDrawerClient.weight.value} ${activeDrawerClient.weight.unit}` : '—'}
                          </p>
                          {secondaryWeight ? <p className="text-[11px] text-text-muted">{secondaryWeight}</p> : null}
                        </div>
                        <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-3">
                          <p className="text-[11px] text-text-muted">Height</p>
                          <p className="mt-0.5 text-sm font-semibold text-text-primary">
                            {activeDrawerClient.height?.value ? `${activeDrawerClient.height.value} ${activeDrawerClient.height.unit}` : '—'}
                          </p>
                          {secondaryHeight ? <p className="text-[11px] text-text-muted">{secondaryHeight}</p> : null}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-border-subtle bg-surface-muted/50 p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Daily Target & Macro Split</p>
                      {targets ? (
                        <>
                          <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
                            <p className="text-2xl font-black text-accent">
                              {targets.calories.toLocaleString()} <span className="text-xs font-semibold text-text-muted">kcal / day</span>
                            </p>
                            <p className="text-xs text-text-muted">
                              BMR {targets.bmr.toLocaleString()} · TDEE {targets.tdee.toLocaleString()}
                            </p>
                          </div>
                          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-surface" aria-hidden="true">
                            <span style={{ width: `${pPct}%`, backgroundColor: macroPalette.protein }} />
                            <span style={{ width: `${cPct}%`, backgroundColor: macroPalette.carbs }} />
                            <span style={{ width: `${fPct}%`, backgroundColor: macroPalette.fats }} />
                          </div>
                          <div className="mt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
                            <div className="rounded-lg bg-surface p-2 border border-border-subtle">
                              <span className="inline-flex items-center gap-1.5 text-text-muted">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroPalette.protein }} />
                                Protein
                              </span>
                              <p className="mt-0.5 font-bold text-text-primary">{targets.macros.protein}g</p>
                            </div>
                            <div className="rounded-lg bg-surface p-2 border border-border-subtle">
                              <span className="inline-flex items-center gap-1.5 text-text-muted">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroPalette.carbs }} />
                                Carbs
                              </span>
                              <p className="mt-0.5 font-bold text-text-primary">{targets.macros.carbs}g</p>
                            </div>
                            <div className="rounded-lg bg-surface p-2 border border-border-subtle">
                              <span className="inline-flex items-center gap-1.5 text-text-muted">
                                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: macroPalette.fats }} />
                                Fats
                              </span>
                              <p className="mt-0.5 font-bold text-text-primary">{targets.macros.fats}g</p>
                            </div>
                          </div>
                        </>
                      ) : (
                        <p className="mt-2 text-xs text-text-muted">Add complete age, weight, and height to compute daily targets.</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-border-subtle bg-surface-muted/40 p-4 space-y-2.5 text-xs">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-text-muted">Profile Details</p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-text-muted">Activity Level</span>
                        <span className="font-medium text-text-primary text-right">{activityLabel}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-text-muted">Fitness Goal</span>
                        <span className="font-medium text-text-primary text-right">{goalLabel}</span>
                      </div>
                      {createdLabel ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-text-muted">Created</span>
                          <span className="font-medium text-text-primary tabular-nums">{createdLabel}</span>
                        </div>
                      ) : null}
                      {updatedLabel ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-text-muted">Updated</span>
                          <span className="font-medium text-text-primary tabular-nums">{updatedLabel}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="sticky bottom-0 border-t border-border-subtle bg-surface p-4 space-y-2">
                    <button
                      type="button"
                      disabled={activeDrawerClient.status === 'archived'}
                      onClick={() => handleSwapAccount(activeDrawerClient)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ArrowLeftRight size={16} aria-hidden="true" />
                      Open as Client
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const target = activeDrawerClient;
                          closeDetailDrawer();
                          handleEditClient(target);
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-border-default bg-surface px-3 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Edit
                      </button>
                      {!activeDrawerClient.linkedUserId && activeDrawerClient.email ? (
                        <button
                          type="button"
                          disabled={saving || archiving}
                          onClick={() => handleLinkAccount(activeDrawerClient)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] px-3 py-2 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                        >
                          <Link2 size={14} aria-hidden="true" />
                          Link Account
                        </button>
                      ) : null}
                      {activeDrawerClient.status === 'archived' ? (
                        <button
                          type="button"
                          disabled={archiving}
                          onClick={() => handleRestore(activeDrawerClient)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[rgba(16,185,129,0.08)] px-3 py-2 text-xs font-semibold text-emerald-600 transition-colors hover:bg-[rgba(16,185,129,0.16)] disabled:opacity-40"
                        >
                          <ArchiveRestore size={14} aria-hidden="true" />
                          Restore
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleArchiveClick(activeDrawerClient)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-[rgba(239,68,68,0.08)] px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-[rgba(239,68,68,0.16)]"
                        >
                          <Archive size={14} aria-hidden="true" />
                          Archive
                        </button>
                      )}
                    </div>
                  </div>
                </Motion.aside>
              </Motion.div>
            );
          })() : null}
        </AnimatePresence>,
        document.body
      ) : null}

      {syncModalClient && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          onClick={closeSyncModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sync-modal-title"
        >
          <div
            className="my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-lg rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h2 id="sync-modal-title" className="text-lg font-bold text-text-primary">Sync Latest Profile</h2>
              <button type="button" aria-label="Close sync preview" onClick={closeSyncModal} className="p-2 rounded-lg hover:bg-surface-subtle text-text-secondary hover:text-accent transition-colors">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            {(() => {
              const target = syncModalClient;
              const diff = clientDiffsById[target?.id];
              if (!diff) return <p className="text-sm text-text-muted">No drift data available.</p>;
              return (
                <div className="space-y-4">
                  {diff.isUnverified ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Warning: the linked account isn&apos;t marked email-verified.
                    </p>
                  ) : null}
                  <div className="overflow-x-auto rounded-lg border border-border-subtle">
                    <table className="w-full text-xs text-left">
                      <thead className="text-text-muted text-[10px] font-semibold uppercase tracking-[0.14em] border-b border-border-subtle">
                        <tr>
                          <th className="px-3 py-2">Field</th>
                          <th className="px-3 py-2">Current Roster</th>
                          <th className="px-3 py-2">Member Account</th>
                        </tr>
                      </thead>
                      <tbody>
                        {diff.changes.map((change) => (
                          <tr key={change.key} className="border-b border-border-subtle/50 last:border-0">
                            <td className="px-3 py-2 text-text-secondary">{change.label}</td>
                            <td className="px-3 py-2 text-text-primary">{String(change.fromDisplay ?? '—')}</td>
                            <td className="px-3 py-2 text-accent font-medium">{String(change.toDisplay ?? '—')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {(() => {
                    const before = computeClientTargets(target);
                    const afterClient = { ...target, ...diff.patch };
                    const after = computeClientTargets(afterClient);
                    const beforeCal = Number(before?.calories) || 0;
                    const afterCal = Number(after?.calories) || 0;
                    if (beforeCal > 0 && afterCal > 0) {
                      return (
                        <p className="text-xs text-text-muted tabular-nums">
                          Calorie target: {beforeCal.toLocaleString()} → {afterCal.toLocaleString()} kcal/day
                        </p>
                      );
                    }
                    return null;
                  })()}
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={closeSyncModal} className="rounded-lg border border-border-default px-4 py-2 text-xs font-semibold text-text-secondary transition-colors hover:border-accent hover:text-accent">
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncLatest}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
                    >
                      Sync Latest
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      ), document.body) : null}

      {/* Client Form Modal */}
      {showModal && typeof document !== 'undefined' ? createPortal((
        <div
          className="fixed inset-0 z-[300] flex items-center justify-center overflow-y-auto bg-black/60 backdrop-blur-sm p-4 sm:p-6"
          onClick={() => {
            if (!saving) handleCloseModal();
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div
            ref={modalRef}
            className="my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-2xl rounded-2xl bg-surface border border-border-subtle p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between mb-6">
              <h2 id="client-modal-title" className="text-xl font-bold">
                {editingClient ? 'Edit Client' : 'Add New Client'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={handleCloseModal}
                className="p-2 rounded-lg hover:bg-surface-subtle text-text-secondary hover:text-accent transition-colors disabled:opacity-40"
                aria-label="Close modal"
              >
                <X size={24} aria-hidden="true" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="space-y-6" noValidate>
              {/* Section: Basic Information */}
              <fieldset className="space-y-5">
                <legend className="text-sm font-semibold text-text-primary mb-3">Basic Information</legend>

                {/* Name */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="client-name" className="block text-sm text-text-secondary">Name <span className="text-danger" aria-hidden="true">*</span></label>
                    {form.name.length >= 64 ? (
                      <span className="text-[11px] tabular-nums text-text-muted">{form.name.length}/80</span>
                    ) : null}
                  </div>
                  <input
                    ref={nameRef}
                    id="client-name"
                    type="text"
                    maxLength={80}
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    className={`${inputClass} ${nameError || formErrors.name ? 'border-danger focus:ring-danger' : ''}`}
                    placeholder="Full Name"
                    required
                    aria-required="true"
                    aria-invalid={!!(nameError || formErrors.name)}
                    aria-describedby={nameError || formErrors.name ? 'name-error' : undefined}
                    autoComplete="name"
                  />
                  {(nameError || formErrors.name) ? (
                    <p id="name-error" className="mt-1 text-xs text-danger" role="alert">{nameError || formErrors.name}</p>
                  ) : null}
                </div>

                {/* Email */}
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <label htmlFor="client-email" className="block text-sm text-text-secondary">
                      Email {editingClient ? <span className="text-danger" aria-hidden="true">*</span> : null}
                    </label>
                    {lookupStatus === 'checking' ? (
                      <span className="text-xs text-text-muted">Checking…</span>
                    ) : null}
                    {lookupStatus === 'rosterDuplicate' ? (
                      <span
                        className="inline-flex items-center rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.1)] px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400"
                        title="Already in roster — saving will report a duplicate."
                      >
                        Already in roster
                      </span>
                    ) : null}
                    {lookupStatus === 'ambiguous' ? (
                      <span
                        className="inline-flex items-center rounded-full border border-amber-500/30 bg-[rgba(245,158,11,0.1)] px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400"
                        title="Multiple accounts match this email — enter details manually."
                      >
                        Multiple accounts
                      </span>
                    ) : null}
                    {lookupStatus === 'verified' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(16,185,129,0.14)] px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        Verified
                      </span>
                    ) : null}
                  </div>
                  <input
                    ref={emailRef}
                    id="client-email"
                    type="email"
                    maxLength={254}
                    value={form.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    className={`${inputClass} ${emailError || formErrors.email ? 'border-danger focus:ring-danger' : ''}`}
                    placeholder="Email Address"
                    required={!!editingClient}
                    aria-required={!!editingClient}
                    aria-invalid={!!(emailError || formErrors.email)}
                    aria-describedby={emailError || formErrors.email ? 'email-error' : undefined}
                    autoComplete="email"
                  />
                  {(emailError || formErrors.email) ? (
                    <p id="email-error" className="mt-1 text-xs text-danger" role="alert">{emailError || formErrors.email}</p>
                  ) : null}
                  {lookupStatus === 'rosterDuplicate' ? (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Already in roster — saving will report a duplicate.</p>
                  ) : null}
                  {lookupStatus === 'ambiguous' ? (
                    <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">Multiple accounts match this email — enter details manually.</p>
                  ) : null}
                  {lookupStatus === 'unverified' ? (
                    <p className="mt-1 text-xs text-text-muted">Account not yet verified — enter details manually.</p>
                  ) : null}
                  {lookupStatus === 'verified' && autoFilled && lookupMatch && !lookupMatch.ambiguous && lookupMatch.verified && emailHasStats(lookupMatch) ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <p className="text-xs text-text-muted">Matched verified member — profile stats auto-filled (still editable).</p>
                      <button
                        type="button"
                        onClick={handleUndoAutoFill}
                        className="inline-flex items-center gap-1 rounded-lg border border-border-default px-2 py-0.5 text-xs font-medium text-text-secondary transition-colors hover:border-accent hover:text-accent"
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        Undo
                      </button>
                    </div>
                  ) : null}
                  {lookupStatus === 'verified' && autoFilled && lookupMatch && !lookupMatch.ambiguous && lookupMatch.verified && !emailHasStats(lookupMatch) ? (
                    <p className="mt-1 text-xs text-text-muted">Verified member — body stats haven&apos;t been set yet.</p>
                  ) : null}
                </div>

                {/* Gender */}
                <div>
                  <label className="block text-sm text-text-secondary mb-1">Gender</label>
                  <fieldset className="flex gap-3" role="radiogroup" aria-label="Select gender">
                    {['male', 'female'].map((g) => (
                      <label key={g} className="flex-1 cursor-pointer">
                        <input
                          type="radio"
                          name="gender"
                          value={g}
                          checked={form.gender === g}
                          onChange={() => handleChange('gender', g)}
                          className="sr-only"
                          aria-label={g.charAt(0).toUpperCase() + g.slice(1)}
                        />
                        <span className={`flex w-full items-center justify-center py-2 rounded-lg text-sm font-medium text-center transition-colors border-2 ${
                          form.gender === g
                            ? 'bg-accent-subtle border-accent text-accent'
                            : 'bg-surface-subtle border-border-default text-text-secondary hover:bg-surface-muted'
                        }`}>
                          {g.charAt(0).toUpperCase() + g.slice(1)}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                </div>
              </fieldset>

              {/* Section: Physical Information */}
              <fieldset className="space-y-5 pt-4 border-t border-border-subtle">
                <legend className="text-sm font-semibold text-text-primary mb-3">Physical Information</legend>

                {/* Age */}
                <div>
                  <label htmlFor="client-age" className="block text-sm text-text-secondary mb-1">Age <span className="text-danger" aria-hidden="true">*</span></label>
                  <input
                    ref={ageRef}
                    id="client-age"
                    type="text"
                    inputMode="numeric"
                    maxLength={3}
                    value={form.age}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || /^\d{0,3}$/.test(val)) {
                        handleChange('age', val.slice(0, 3));
                      }
                    }}
                    className={`${inputClass} ${formErrors.age ? 'border-danger focus:ring-danger' : ''}`}
                    placeholder="25"
                    aria-invalid={!!formErrors.age}
                    aria-describedby={formErrors.age ? 'age-error' : undefined}
                    autoComplete="off"
                  />
                  {formErrors.age ? (
                    <p id="age-error" className="mt-1 text-xs text-danger" role="alert">{formErrors.age}</p>
                  ) : null}
                </div>

                {/* Weight */}
                <div>
                  <label htmlFor="client-weight" className="block text-sm text-text-secondary mb-1">Weight <span className="text-danger" aria-hidden="true">*</span></label>
                  <div className="flex gap-2" role="group" aria-labelledby="client-weight">
                    <input
                      ref={weightRef}
                      id="client-weight"
                      type="text"
                      inputMode="decimal"
                      maxLength={7}
                      value={form.weightValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d{0,4}(\.\d{0,2})?$/.test(val)) {
                          handleChange('weightValue', val);
                        }
                      }}
                      className={`${inputClass} flex-1 ${formErrors.weight ? 'border-danger focus:ring-danger' : ''}`}
                      placeholder={form.weightUnit === 'lb' ? '154' : '70'}
                      aria-invalid={!!formErrors.weight}
                      aria-describedby={formErrors.weight ? 'weight-error' : undefined}
                      autoComplete="off"
                    />
                    <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                      {UNITS.weight.map((u) => (
                        <button
                          type="button"
                          key={u}
                          aria-pressed={form.weightUnit === u}
                          onClick={() => handleModalUnitToggle('weight', u)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                            form.weightUnit === u ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  {formErrors.weight ? (
                    <p id="weight-error" className="mt-1 text-xs text-danger" role="alert">{formErrors.weight}</p>
                  ) : null}
                </div>

                {/* Height */}
                <div>
                  <label htmlFor="client-height" className="block text-sm text-text-secondary mb-1">Height <span className="text-danger" aria-hidden="true">*</span></label>
                  <div className="flex gap-2" role="group" aria-labelledby="client-height">
                    <input
                      ref={heightRef}
                      id="client-height"
                      type="text"
                      inputMode="decimal"
                      maxLength={7}
                      value={form.heightValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d{0,4}(\.\d{0,2})?$/.test(val)) {
                          handleChange('heightValue', val);
                        }
                      }}
                      className={`${inputClass} flex-1 ${formErrors.height ? 'border-danger focus:ring-danger' : ''}`}
                      placeholder={form.heightUnit === 'ft' ? '5.7' : '170'}
                      aria-invalid={!!formErrors.height}
                      aria-describedby={formErrors.height ? 'height-error' : undefined}
                      autoComplete="off"
                    />
                    <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-1">
                      {UNITS.height.map((u) => (
                        <button
                          type="button"
                          key={u}
                          aria-pressed={form.heightUnit === u}
                          onClick={() => handleModalUnitToggle('height', u)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                            form.heightUnit === u ? 'bg-red-600 text-white shadow-sm' : 'text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  {formErrors.height ? (
                    <p id="height-error" className="mt-1 text-xs text-danger" role="alert">{formErrors.height}</p>
                  ) : null}
                </div>
              </fieldset>

              {/* Section: Fitness Profile */}
              <fieldset className="space-y-5 pt-4 border-t border-border-subtle">
                <legend className="text-sm font-semibold text-text-primary mb-3">Fitness Profile</legend>

                {/* Activity Level */}
                <div>
                  <label htmlFor="client-activity" className="block text-sm text-text-secondary mb-1">Activity Level</label>
                  <select
                    id="client-activity"
                    value={form.activityLevel}
                    onChange={(e) => handleChange('activityLevel', e.target.value)}
                    className={inputClass}
                  >
                    {ACTIVITY_LEVELS.map((l) => (
                      <option key={l.value} value={l.value} className="bg-surface text-text-primary">
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Goal */}
                <div>
                  <label className="block text-sm text-text-secondary mb-1">Fitness Goal</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Select fitness goal">
                    {Object.entries(GOAL_PRESETS).map(([key, g]) => {
                      const active = form.goal === key;
                      return (
                        <button
                          type="button"
                          aria-pressed={active}
                          key={key}
                          onClick={() => handleChange('goal', key)}
                          className={`relative rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-red-500/60 bg-accent-subtle text-text-primary'
                              : 'border-border-subtle bg-surface-muted/70 text-text-secondary hover:border-border-default hover:text-text-primary'
                          }`}
                        >
                          {active ? (
                            <span aria-hidden="true" className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-white">
                              <Check size={10} />
                            </span>
                          ) : null}
                          <p className="text-sm font-semibold">{g.label}</p>
                          <p className="mt-0.5 text-xs tabular-nums text-text-muted">
                            {g.calorieAdjust >= 0 ? '+' : ''}{g.calorieAdjust} kcal/day
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </fieldset>

              {/* Live Target Preview Strip */}
              <div className="rounded-xl border border-border-subtle bg-surface-muted/60 px-4 py-3 text-xs tabular-nums">
                {modalPreview ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-accent">
                      Target: {modalPreview.calories.toLocaleString()} kcal/day
                    </span>
                    <span className="text-text-secondary">
                      P {modalPreview.macros.protein}g · C {modalPreview.macros.carbs}g · F {modalPreview.macros.fats}g
                      {modalPreview.bmi != null ? ` · BMI ${modalPreview.bmi.toFixed(1)}` : ''}
                    </span>
                  </div>
                ) : (
                  <p className="text-text-muted">Enter age, weight &amp; height to preview targets</p>
                )}
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-2 border-t border-border-subtle">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-surface-subtle hover:bg-surface-muted disabled:opacity-50 text-text-secondary font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? 'Saving…' : editingClient ? 'Update Client' : 'Add Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ), document.body) : null}

{/* Switch Account Confirmation */}
      <ConfirmModal
        isOpen={switchModal.open}
        onClose={() => setSwitchModal({ open: false, client: null })}
        onConfirm={confirmSwitchAccount}
        title="Switch to Client Account"
        message={`Switch to ${switchModal.client?.name || 'this client'} (${switchModal.client?.email || 'no email'})? You can switch back to your admin account afterward.`}
        confirmLabel="Switch Account"
        loadingLabel="Switching..."
      />

      {/* Link Account Confirmation */}
      <ConfirmModal
        isOpen={linkModal.open}
        onClose={() => setLinkModal({ open: false, client: null })}
        onConfirm={confirmLinkAccount}
        title="Link Verified Account"
        message={`Link ${linkModal.client?.name || 'this client'} to the single verified user account matching ${linkModal.client?.email || 'this email'}?`}
        confirmLabel="Link Account"
        loading={saving}
        loadingLabel="Linking..."
      />

      {/* Archive Confirmation Modal */}
      <ConfirmModal
        isOpen={archiveModal.open}
        onClose={handleArchiveCancel}
        onConfirm={handleArchiveConfirm}
        title="Archive Client"
        message={`Archive ${archiveModal.clientName}? Their profile and related records will be preserved.`}
        loading={archiving}
      />
    </div>
  );
}
