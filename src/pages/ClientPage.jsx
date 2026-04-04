import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useActiveUser } from '../context/ActiveUserContext';
import { getClients, createClient, updateClient, deleteClient } from '../services/firestoreService';
import { ACTIVITY_LEVELS, GOAL_PRESETS, UNITS } from '../utils/constants';
import { validateAlphabeticName, validateClientInputs, validateEmail } from '../utils/validators';
import ConfirmModal from '../components/Common/ConfirmModal';
import toast from 'react-hot-toast';
import { HiOutlinePlus, HiOutlinePencil, HiOutlineTrash, HiOutlineX, HiOutlineSwitchHorizontal, HiOutlineSearch } from 'react-icons/hi';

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
  const [deleteModal, setDeleteModal] = useState({ open: false, clientId: null, clientName: '' });
  const [deleting, setDeleting] = useState(false);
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

  const fetchData = async () => {
    try {
      const clientsData = await getClients(user.uid);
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
  }, [user]);

  const resetForm = () => {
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
  };

  const handleAddClient = () => {
    resetForm();
    setShowModal(true);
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
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    resetForm();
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
      toast.error(err?.message || 'Failed to save');
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleSwapAccount = (client) => {
    if (activeUserId === client.id) {
      toast('You are already switched');
      return;
    }

    switchToUser(client.id, {
      name: client.name,
      email: client.email,
      isClient: true,
    });
    toast.success(`Switched to ${client.name}'s account`);
  };

  const handleSwitchBackToMain = () => {
    if (!user?.uid) return;
    switchToMainAccount(user.uid);
    toast.success('Switched back to your profile');
    navigate('/profile');
  };

  const handleDeleteClick = (client) => {
    setDeleteModal({ open: true, clientId: client.id, clientName: client.name });
  };

  const handleDeleteConfirm = async () => {
    setDeleting(true);
    try {
      await deleteClient(deleteModal.clientId);
      setDeleteModal({ open: false, clientId: null, clientName: '' });
      try {
        await fetchData();
      } catch (fetchErr) {
        console.error('Failed to refresh clients after delete', fetchErr);
        toast.error('Client deleted but failed to refresh list');
        return;
      }
      toast.success('Client deleted!');
    } catch (err) {
      toast.error('Failed to delete client');
      console.error(err);
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteCancel = () => {
    setDeleteModal({ open: false, clientId: null, clientName: '' });
  };

  const filteredUsers = clients.filter(u =>
    u.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.email?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Client Management</h1>
          <p className="text-slate-600 text-sm mt-1">
            {activeUserData ? (
              <>
                <span className="text-red-700">Active: {activeUserData.name}</span>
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
              className="px-4 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold transition-colors"
            >
              Switch Back
            </button>
          )}
          <button
            onClick={handleAddClient}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold transition-colors"
          >
            <HiOutlinePlus size={20} />
            Add Client
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <HiOutlineSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={20} />
        <input
          type="text"
          placeholder="Search by name or email..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-12 pr-4 py-3 rounded-lg bg-white border border-red-100 text-slate-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
        />
      </div>

      {/* Users Table */}
      {filteredUsers.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 ring-1 ring-red-100 text-center">
          <p className="text-slate-500 mb-4">
            {searchTerm ? 'No results found' : 'No clients yet'}
          </p>
          {!searchTerm && (
            <button
              onClick={handleAddClient}
              className="px-6 py-3 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold transition-colors"
            >
              Add Your First Client
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-3 pr-4">Name</th>
                  <th className="pb-3 pr-4">Email</th>
                  <th className="pb-3 pr-4">Age</th>
                  <th className="pb-3 pr-4">Gender</th>
                  <th className="pb-3 pr-4">Weight</th>
                  <th className="pb-3 pr-4">Height</th>
                  <th className="pb-3 pr-4">Goal</th>
                  <th className="pb-3 pr-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((person) => (
                  <tr key={person.id} className="border-b border-red-100/50">
                    <td className="py-3 pr-4 font-medium">
                      {person.name}
                      {activeUserId === person.id && (
                        <span className="ml-2 px-2 py-0.5 rounded text-xs bg-red-700/20 text-red-600">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">{person.email}</td>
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
                        <span className="px-2 py-1 rounded text-xs bg-red-700/20 text-red-700">
                          {GOAL_PRESETS[person.goal]?.label ?? person.goal}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleEditClient(person)}
                          className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors"
                          title="Edit"
                        >
                          <HiOutlinePencil size={16} />
                        </button>
                        <button
                          onClick={() => handleSwapAccount(person)}
                          className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-600 transition-colors"
                          title="Switch to this account"
                        >
                          <HiOutlineSwitchHorizontal size={16} />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(person)}
                          className="p-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 text-red-400 transition-colors"
                          title="Delete"
                        >
                          <HiOutlineTrash size={16} />
                        </button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4" onClick={handleCloseModal}>
          <div className="bg-white rounded-2xl p-6 max-w-2xl w-full mx-4 ring-1 ring-red-100 shadow-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold">
                {editingClient ? 'Edit Client' : 'Add New Client'}
              </h2>
              <button
                onClick={handleCloseModal}
                className="p-2 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-red-800 transition-colors"
              >
                <HiOutlineX size={24} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSave} className="space-y-5">
              {/* Name */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Name *</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className={`${inputClass} ${nameError ? 'border-red-500 focus:ring-red-500' : ''}`}
                  placeholder="Full Name"
                  required
                />
                {nameError && <p className="mt-1 text-xs text-red-400">{nameError}</p>}
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Email *</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  className={`${inputClass} ${emailError ? 'border-red-500 focus:ring-red-500' : ''}`}
                  placeholder="Email Address"
                  required={!!editingClient}
                />
                {emailError && <p className="mt-1 text-xs text-red-400">{emailError}</p>}
              </div>

              {/* Gender */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Gender</label>
                <div className="flex gap-3">
                  {['male', 'female'].map((g) => (
                    <button
                      type="button"
                      key={g}
                      onClick={() => handleChange('gender', g)}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${
                        form.gender === g ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                      }`}
                    >
                      {g.charAt(0).toUpperCase() + g.slice(1)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Age */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Age</label>
                <input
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
                />
              </div>

              {/* Weight */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Weight</label>
                <div className="flex gap-2">
                  <input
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
                  />
                  <div className="flex rounded-lg overflow-hidden border border-red-200">
                    {UNITS.weight.map((u) => (
                      <button
                        type="button"
                        key={u}
                        onClick={() => handleChange('weightUnit', u)}
                        className={`px-3 py-2 text-xs font-medium transition-colors ${
                          form.weightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Height */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Height</label>
                <div className="flex gap-2">
                  <input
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
                  />
                  <div className="flex rounded-lg overflow-hidden border border-red-200">
                    {UNITS.height.map((u) => (
                      <button
                        type="button"
                        key={u}
                        onClick={() => handleChange('heightUnit', u)}
                        className={`px-3 py-2 text-xs font-medium transition-colors ${
                          form.heightUnit === u ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Activity */}
              <div>
                <label className="block text-sm text-slate-600 mb-1">Activity Level</label>
                <select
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
                <label className="block text-sm text-slate-600 mb-1">Fitness Goal</label>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {Object.entries(GOAL_PRESETS).map(([key, g]) => (
                    <button
                      type="button"
                      key={key}
                      onClick={() => handleChange('goal', key)}
                      className={`py-2 rounded-lg text-sm font-medium transition-colors ${
                        form.goal === key ? 'bg-red-700 text-white' : 'bg-rose-50 text-slate-600 hover:bg-rose-100'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Buttons */}
              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {saving ? 'Saving…' : editingClient ? 'Update Client' : 'Add Client'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={deleteModal.open}
        onClose={handleDeleteCancel}
        onConfirm={handleDeleteConfirm}
        title="Delete Client"
        message={`Are you sure you want to delete ${deleteModal.clientName}? This action cannot be undone.`}
        loading={deleting}
      />
    </div>
  );
}



