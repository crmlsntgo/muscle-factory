import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
} from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { validateAlphabeticName, validateClientInputs, validateEmail } from '../utils/validators';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { HiOutlinePlus, HiOutlinePencil, HiOutlineArchive, HiOutlineRefresh, HiOutlineX, HiOutlineSwitchHorizontal, HiOutlineSearch, HiOutlineEye, HiOutlineEyeOff } from 'react-icons/hi';
import { FaSort, FaSortDown, FaSortUp } from 'react-icons/fa';

export default function ClientPage() {
  const { user } = useAuth();
  const { activeUserId, activeUserData, switchToUser, switchToMainAccount } = useActiveUser();
  const navigate = useNavigate();
  const [clients, setClients] = useState([]);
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

  const resetForm = useCallback(() => {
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
    setEditingClient(null);
  }, []);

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

  // Focus management for modal
  useEffect(() => {
    if (!showModal) return;

    const modal = modalRef.current;
    if (!modal) return;

    // Find first focusable element
    const focusableElements = modal.querySelectorAll(
      'input, select, button, [tabindex]:not([tabindex="-1"])'
    );
    const firstFocusable = focusableElements[0];
    const lastFocusable = focusableElements[focusableElements.length - 1];

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseModal();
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
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showModal, handleCloseModal]);

  const fetchData = async () => {
    try {
      const clientsData = await getClients(user.uid, { includeArchived: showArchived });
      setClients(clientsData);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) fetchData();
  }, [user, showArchived]);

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
    if (client.name && !validateAlphabeticName(client.name)) {
      setNameError('Name must contain letters only');
    } else {
      setNameError('');
    }
    if (client.email && !validateEmail(client.email)) {
      setEmailError('Enter a valid email address');
    } else {
      setEmailError('');
    }
    handleOpenModal();
  };

  const handleChange = (key, value) => {
    if (key === 'name') {
      if (value !== '' && !/^[A-Za-z\s]*$/.test(value)) return;
    }

    setForm((p) => ({ ...p, [key]: value }));

    if (key === 'name') {
      const trimmed = value.trim();
      if (trimmed && !validateAlphabeticName(trimmed)) {
        setNameError('Name must contain letters only');
      } else {
        setNameError('');
      }
    }

    if (key === 'email') {
      const trimmed = value.trim();
      if (trimmed && !validateEmail(trimmed)) {
        setEmailError('Enter a valid email address');
      } else {
        setEmailError('');
      }
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    
    const age = form.age === '' ? null : Number(form.age);
    const weightValue = form.weightValue === '' ? null : Number(form.weightValue);
    const heightValue = form.heightValue === '' ? null : Number(form.heightValue);

    if (age !== null || weightValue !== null || heightValue !== null) {
      const errs = validateClientInputs({ 
        age: age || 25, 
        weight: weightValue || 70, 
        height: heightValue || 170 
      });
      if (Object.keys(errs).length) return toast.error(Object.values(errs)[0]);
    }
    
    const normalizedEmail = form.email.trim();
    const normalizedName = form.name.trim();

    if (!normalizedName) {
      setNameError('Name is required');
      return toast.error('Name is required');
    }
    if (!validateAlphabeticName(normalizedName)) {
      setNameError('Name must contain letters only');
      return toast.error('Name must contain letters only');
    }
    if (editingClient && !normalizedEmail) {
      setEmailError('Email is required');
      return toast.error('Email is required');
    }
    if (normalizedEmail && !validateEmail(normalizedEmail)) {
      setEmailError('Enter a valid email address');
      return toast.error('Enter a valid email address');
    }

    setNameError('');
    setEmailError('');

    setSaving(true);
    try {
      const clientData = {
        name: normalizedName,
        email: normalizedEmail,
        gender: form.gender,
        age: age || 25,
        height: { value: heightValue || 170, unit: form.heightUnit },
        weight: { value: weightValue || 70, unit: form.weightUnit },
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
      await fetchData();
    } catch (err) {
      if (err?.code === 'duplicate-client-email') {
        setEmailError(err.message);
      }
      toast.error(err?.message || 'Failed to save');
      console.error(err);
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
    if (!client) return;
    setSaving(true);
    try {
      await linkClientToAccount(client.id, client.email);
      toast.success('Account link added');
      setLinkModal({ open: false, client: null });
      await fetchData();
    } catch (err) {
      toast.error(err?.message || 'Account link could not be verified');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveClick = (client) => {
    setArchiveModal({ open: true, clientId: client.id, clientName: client.name });
  };

  const handleArchiveConfirm = async () => {
    setArchiving(true);
    try {
      await archiveClient(archiveModal.clientId);
      setArchiveModal({ open: false, clientId: null, clientName: '' });
      try {
        await fetchData();
      } catch (fetchErr) {
        console.error('Failed to refresh clients after archive', fetchErr);
        toast.error('Client archived but failed to refresh list');
        return;
      }
      toast.success('Client archived');
    } catch (err) {
      toast.error('Failed to archive client');
      console.error(err);
    } finally {
      setArchiving(false);
    }
  };

  const handleRestore = async (client) => {
    setArchiving(true);
    try {
      await restoreClient(client.id);
      toast.success('Client restored');
      await fetchData();
    } catch (err) {
      toast.error('Failed to restore client');
      console.error(err);
    } finally {
      setArchiving(false);
    }
  };

  const handleArchiveCancel = () => {
    setArchiveModal({ open: false, clientId: null, clientName: '' });
  };

  const filteredClients = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return clients.filter((client) => {
      const isActive = client.status !== 'archived';
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'archived' && client.status !== 'archived') return false;
      if (!term) return true;
      return (
        (client.name || '').toLowerCase().includes(term) ||
        (client.email || '').toLowerCase().includes(term)
      );
    });
  }, [clients, searchTerm, statusFilter]);

  const sortedClients = useMemo(() => {
    const rows = [...filteredClients];
    const { key, direction } = sortConfig;
    rows.sort((a, b) => {
      let aValue;
      let bValue;
      if (key === 'age' || key === 'weight') {
        aValue = key === 'weight' ? a.weight?.value ?? null : a.age ?? null;
        bValue = key === 'weight' ? b.weight?.value ?? null : b.age ?? null;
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
  };

const renderSortIcon = (key) => {
    if (sortConfig.key !== key) return <FaSort className="text-[11px] text-text-muted" />;
    return sortConfig.direction === 'asc' ? (
      <FaSortUp className="text-[11px] text-accent" />
    ) : (
      <FaSortDown className="text-[11px] text-accent" />
    );
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-surface-subtle border border-border-default text-text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-accent" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Client Management</h1>
          <p className="text-text-secondary text-sm mt-1">
            {activeUserData ? (
              <>
                <span className="text-accent">Active: {activeUserData.name}</span>
                {' · Viewing client mode'}
              </>
            ) : (
              'Manage your fitness clients'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {activeUserData && (
            <button
              onClick={handleSwitchBackToMain}
              className="px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold transition-colors"
            >
              Switch Back
            </button>
          )}
          <button
            onClick={handleAddClient}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold transition-colors"
          >
            <HiOutlinePlus size={20} />
            Add Client
          </button>
          <button
            type="button"
            onClick={() => setShowArchived((prev) => !prev)}
            aria-label={showArchived ? 'Hide archived clients' : 'View archived clients'}
            title={showArchived ? 'Hide archived clients' : 'View archived clients'}
            className="group inline-flex h-10 w-10 shrink-0 items-center justify-center gap-0 overflow-hidden rounded-lg border border-border-default px-2 text-accent transition-[width,background-color] duration-200 hover:w-fit hover:justify-start hover:gap-2 hover:bg-red-50 focus-visible:w-fit focus-visible:justify-start focus-visible:gap-2 focus-visible:outline-2 focus-visible:outline-accent"
          >
            {showArchived ? <HiOutlineEyeOff aria-hidden="true" size={18} className="shrink-0" /> : <HiOutlineEye aria-hidden="true" size={18} className="shrink-0" />}
            <span className="w-0 overflow-hidden whitespace-nowrap opacity-0 transition-[width,opacity] duration-200 group-hover:w-auto group-hover:opacity-100 group-focus-visible:w-auto group-focus-visible:opacity-100">
              {showArchived ? 'Hide Archived' : 'View Archived'}
            </span>
          </button>
        </div>
      </div>

{/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
<div className="relative flex-1">
          <HiOutlineSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary" size={20} />
          <input
            type="text"
            placeholder="Search by name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-12 pr-4 py-3 rounded-lg bg-surface border border-border-subtle text-text-primary placeholder-text-muted focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
          />
        </div>
        <div className="flex gap-2">
          {['all', 'active', 'archived'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                statusFilter === status
                  ? 'bg-accent text-accent-contrast'
                  : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted'
              }`}
            >
              {status.charAt(0).toUpperCase() + status.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      {sortedClients.length === 0 ? (
        <div className="card-base p-12 bg-surface text-center">
          <p className="text-text-muted mb-4">
            {searchTerm ? 'No results found' : 'No clients yet'}
          </p>
          {!searchTerm && (
            <button
              onClick={handleAddClient}
              className="px-6 py-3 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold transition-colors"
            >
              Add Your First Client
            </button>
          )}
        </div>
      ) : (
<div className="card-base p-6 bg-surface">
          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {sortedClients.map((person) => (
              <div key={person.id} className="card-base p-4 bg-surface">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-text-primary">{person.name}</p>
                    <p className="text-xs text-text-muted">{person.email || '—'}</p>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    {person.linkedUserId ? (
                      <span className="badge-base badge-success">Linked</span>
                    ) : (
                      <span className="badge-base badge-warning">Unlinked</span>
                    )}
                    {person.status === 'archived' && <span className="badge-base badge-neutral">Archived</span>}
                    {activeUserId === person.id && <span className="badge-base badge-accent">Active</span>}
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div><dt className="text-text-muted">Age</dt><dd className="text-text-primary">{person.age || '—'}</dd></div>
                  <div><dt className="text-text-muted">Gender</dt><dd className="text-text-primary capitalize">{person.gender || '—'}</dd></div>
                  <div><dt className="text-text-muted">Weight</dt><dd className="text-text-primary">{person.weight?.value ? `${person.weight.value} ${person.weight.unit}` : '—'}</dd></div>
                  <div><dt className="text-text-muted">Height</dt><dd className="text-text-primary">{person.height?.value ? `${person.height.value} ${person.height.unit}` : '—'}</dd></div>
                  <div className="col-span-2"><dt className="text-text-muted">Goal</dt><dd className="text-text-primary capitalize">{person.goal ? (GOAL_PRESETS[person.goal]?.label ?? person.goal) : '—'}</dd></div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => handleEditClient(person)} className="btn-secondary text-xs py-1.5 px-3">Edit</button>
                  <button type="button" onClick={() => handleSwapAccount(person)} disabled={person.status === 'archived'} className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-40">Switch</button>
                  {!person.linkedUserId && person.email && (
                    <button type="button" onClick={() => handleLinkAccount(person)} disabled={saving || archiving} className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-40">Link</button>
                  )}
                  {person.status === 'archived' ? (
                    <button type="button" onClick={() => handleRestore(person)} disabled={archiving} className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-40">Restore</button>
                  ) : (
                    <button type="button" onClick={() => handleArchiveClick(person)} className="btn-danger text-xs py-1.5 px-3">Archive</button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-text-secondary border-b border-border-subtle">
                <tr>
<th className="pb-3 pr-4">
                    <button type="button" onClick={() => handleSort('name')} className="inline-flex items-center gap-1.5 hover:text-accent">
                      Name {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">Email</th>
                  <th className="pb-3 pr-4">
                    <button type="button" onClick={() => handleSort('age')} className="inline-flex items-center gap-1.5 hover:text-accent">
                      Age {renderSortIcon('age')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">Gender</th>
                  <th className="pb-3 pr-4">
                    <button type="button" onClick={() => handleSort('weight')} className="inline-flex items-center gap-1.5 hover:text-accent">
                      Weight {renderSortIcon('weight')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">Height</th>
                  <th className="pb-3 pr-4">
                    <button type="button" onClick={() => handleSort('goal')} className="inline-flex items-center gap-1.5 hover:text-accent">
                      Goal {renderSortIcon('goal')}
                    </button>
                  </th>
                  <th className="pb-3 pr-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {sortedClients.map((person) => (
                  <tr key={person.id} className="border-b border-border-subtle/50">
<td className="py-3 pr-4 font-medium">
                      {person.name}
                      {activeUserId === person.id && (
                        <span className="ml-2 badge-base badge-accent">Active</span>
                      )}
                      {person.status === 'archived' && (
                        <span className="ml-2 badge-base badge-neutral">Archived</span>
                      )}
                      {person.linkedUserId ? (
                        <span className="ml-2 badge-base badge-success">Linked</span>
                      ) : (
                        <span className="ml-2 badge-base badge-warning">Unlinked</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-text-secondary">{person.email}</td>
                    <td className="py-3 pr-4">{person.age || '—'}</td>
                    <td className="py-3 pr-4 capitalize">{person.gender || '—'}</td>
                    <td className="py-3 pr-4">
                      {person.weight?.value ? `${person.weight.value} ${person.weight.unit}` : '—'}
                    </td>
                    <td className="py-3 pr-4">
                      {person.height?.value ? `${person.height.value} ${person.height.unit}` : '—'}
                    </td>
                    <td className="py-3 pr-4 capitalize">
                      {person.goal ? (
                        <span className="px-2 py-1 rounded text-xs bg-accent-subtle text-accent">
                          {GOAL_PRESETS[person.goal]?.label ?? person.goal}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEditClient(person)}
                          className="p-2 rounded-lg bg-accent-subtle hover:bg-accent-muted text-accent transition-colors"
                          title="Edit"
                        >
                          <HiOutlinePencil size={16} />
                        </button>
                        <button
                          onClick={() => handleSwapAccount(person)}
                          disabled={person.status === 'archived'}
                          className="p-2 rounded-lg bg-accent-subtle hover:bg-accent-muted disabled:opacity-40 disabled:cursor-not-allowed text-accent transition-colors"
                          title={person.status === 'archived' ? 'Archived clients cannot be opened' : 'Switch to this account'}
                        >
                          <HiOutlineSwitchHorizontal size={16} />
                        </button>
                        {person.status === 'archived' ? (
                          <button
                            onClick={() => handleRestore(person)}
                            disabled={archiving}
                            className="p-2 rounded-lg bg-success-subtle hover:bg-success-subtle disabled:opacity-40 text-success transition-colors"
                            title="Restore"
                          >
                            <HiOutlineRefresh size={16} />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleArchiveClick(person)}
                            className="p-2 rounded-lg bg-danger-subtle hover:bg-danger-subtle text-danger transition-colors"
                            title="Archive"
                          >
                            <HiOutlineArchive size={16} />
                          </button>
                        )}
                        {!person.linkedUserId && (
                          <button
                            onClick={() => handleLinkAccount(person)}
                            disabled={saving || archiving}
                            className="p-2 rounded-lg bg-surface-subtle hover:bg-surface-muted disabled:opacity-40 text-text-secondary transition-colors"
                            title="Link verified account"
                          >
                            <span className="text-xs font-bold">Link</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Client Form Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={handleCloseModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-modal-title"
        >
          <div
            ref={modalRef}
            className="bg-white rounded-2xl p-6 max-w-2xl w-full mx-4 ring-1 ring-border-subtle shadow-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between mb-6">
              <h2 id="client-modal-title" className="text-xl font-bold">
                {editingClient ? 'Edit Client' : 'Add New Client'}
              </h2>
              <button
                onClick={handleCloseModal}
                className="p-2 rounded-lg hover:bg-surface-subtle text-text-secondary hover:text-accent transition-colors"
                aria-label="Close modal"
              >
                <HiOutlineX size={24} aria-hidden="true" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="space-y-6" noValidate>
              {/* Section: Basic Information */}
              <fieldset className="space-y-5">
                <legend className="text-sm font-semibold text-text-primary mb-3">Basic Information</legend>

                {/* Name */}
                <div>
                  <label htmlFor="client-name" className="block text-sm text-text-secondary mb-1">Name <span className="text-danger" aria-hidden="true">*</span></label>
                  <input
                    id="client-name"
                    type="text"
                    value={form.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    className={`${inputClass} ${nameError ? 'border-danger focus:ring-danger' : ''}`}
                    placeholder="Full Name"
                    required
                    aria-required="true"
                    aria-invalid={!!nameError}
                    aria-describedby={nameError ? 'name-error' : undefined}
                    autoComplete="name"
                  />
                  {nameError && <p id="name-error" className="mt-1 text-xs text-danger" role="alert">{nameError}</p>}
                </div>

                {/* Email */}
                <div>
                  <label htmlFor="client-email" className="block text-sm text-text-secondary mb-1">Email <span className="text-danger" aria-hidden="true">*</span></label>
                  <input
                    id="client-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => handleChange('email', e.target.value)}
                    className={`${inputClass} ${emailError ? 'border-danger focus:ring-danger' : ''}`}
                    placeholder="Email Address"
                    required={!!editingClient}
                    aria-required={!!editingClient}
                    aria-invalid={!!emailError}
                    aria-describedby={emailError ? 'email-error' : undefined}
                    autoComplete="email"
                  />
                  {emailError && <p id="email-error" className="mt-1 text-xs text-danger" role="alert">{emailError}</p>}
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
                  <label htmlFor="client-age" className="block text-sm text-text-secondary mb-1">Age</label>
                  <input
                    id="client-age"
                    type="text"
                    inputMode="numeric"
                    value={form.age}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || /^\d+$/.test(val)) {
                        handleChange('age', val);
                      }
                    }}
                    className={inputClass}
                    placeholder="25"
                    autoComplete="off"
                  />
                </div>

                {/* Weight */}
                <div>
                  <label htmlFor="client-weight" className="block text-sm text-text-secondary mb-1">Weight</label>
                  <div className="flex gap-2" role="group" aria-labelledby="client-weight">
                    <input
                      id="client-weight"
                      type="text"
                      inputMode="decimal"
                      value={form.weightValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleChange('weightValue', val);
                        }
                      }}
                      className={`${inputClass} flex-1`}
                      placeholder="70"
                      autoComplete="off"
                    />
                    <fieldset className="flex overflow-hidden rounded-lg border border-border-default" role="radiogroup" aria-label="Weight unit">
                      {UNITS.weight.map((u) => (
                        <label key={u} className="cursor-pointer">
                          <input
                            type="radio"
                            name="weightUnit"
                            value={u}
                            checked={form.weightUnit === u}
                            onChange={() => handleChange('weightUnit', u)}
                            className="sr-only"
                            aria-label={u}
                          />
                          <span className={`px-3 py-3 text-xs font-medium transition-colors flex items-center justify-center h-full ${
                            form.weightUnit === u ? 'bg-accent text-accent-contrast' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted'
                          }`}>
                            {u}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </div>
                </div>

                {/* Height */}
                <div>
                  <label htmlFor="client-height" className="block text-sm text-text-secondary mb-1">Height</label>
                  <div className="flex gap-2" role="group" aria-labelledby="client-height">
                    <input
                      id="client-height"
                      type="text"
                      inputMode="decimal"
                      value={form.heightValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '' || /^\d*\.?\d*$/.test(val)) {
                          handleChange('heightValue', val);
                        }
                      }}
                      className={`${inputClass} flex-1`}
                      placeholder="170"
                      autoComplete="off"
                    />
                    <fieldset className="flex overflow-hidden rounded-lg border border-border-default" role="radiogroup" aria-label="Height unit">
                      {UNITS.height.map((u) => (
                        <label key={u} className="cursor-pointer">
                          <input
                            type="radio"
                            name="heightUnit"
                            value={u}
                            checked={form.heightUnit === u}
                            onChange={() => handleChange('heightUnit', u)}
                            className="sr-only"
                            aria-label={u}
                          />
                          <span className={`px-3 py-3 text-xs font-medium transition-colors flex items-center justify-center h-full ${
                            form.heightUnit === u ? 'bg-accent text-accent-contrast' : 'bg-surface-subtle text-text-secondary hover:bg-surface-muted'
                          }`}>
                            {u}
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  </div>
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
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Goal */}
                <div>
                  <label className="block text-sm text-text-secondary mb-1">Fitness Goal</label>
                  <fieldset className="grid grid-cols-2 gap-2 md:grid-cols-4" role="radiogroup" aria-label="Select fitness goal">
                    {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                      <label key={key} className="cursor-pointer">
                        <input
                          type="radio"
                          name="goal"
                          value={key}
                          checked={form.goal === key}
                          onChange={() => handleChange('goal', key)}
                          className="sr-only"
                          aria-label={g.label}
                        />
                        <span className={`block w-full py-2 rounded-lg text-sm font-medium text-center transition-colors border-2 ${
                          form.goal === key
                            ? 'bg-accent-subtle border-accent text-accent'
                            : 'bg-surface-subtle border-border-default text-text-secondary hover:bg-surface-muted'
                        }`}>
                          {g.label}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                </div>
              </fieldset>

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
                  className="flex-1 py-3 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? 'Saving…' : editingClient ? 'Update Client' : 'Add Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
