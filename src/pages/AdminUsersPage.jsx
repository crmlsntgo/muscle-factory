import { useEffect, useMemo, useState } from 'react';
import { getPrivilegedUsers, upsertPrivilegedUser } from '../services/firestoreService';
import { validateAlphabeticName, validateEmail } from '../utils/validators';
import toast from 'react-hot-toast';
import { HiOutlineSearch } from 'react-icons/hi';

const initialForm = {
  uid: '',
  name: '',
  email: '',
  role: 'admin',
};

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'super-admin', label: 'Super Admin' },
];

const formatRoleLabel = (role) => (role === 'super-admin' ? 'Super Admin' : 'Admin');

export default function AdminUsersPage() {
  const [admins, setAdmins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [uidError, setUidError] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [form, setForm] = useState(initialForm);

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      const data = await getPrivilegedUsers();
      setAdmins(data);
    } catch (err) {
      console.error(err);
      toast.error('Failed to load privileged users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

  const handleUidChange = (value) => {
    setForm((prev) => ({ ...prev, uid: value }));

    const uid = value.trim();
    if (!uid) {
      setUidError('');
      return;
    }

    if (uid.length < 25 || uid.length > 35) {
      setUidError('UID must be between 25 and 35 characters');
      return;
    }

    setUidError('');
  };

  const handleNameChange = (value) => {
    if (value !== '' && !/^[A-Za-z\s]*$/.test(value)) return;

    setForm((prev) => ({ ...prev, name: value }));

    const name = value.trim();
    if (!name) {
      setNameError('');
      return;
    }

    if (!validateAlphabeticName(name)) {
      setNameError('Name must contain letters only');
      return;
    }

    setNameError('');
  };

  const handleEmailChange = (value) => {
    setForm((prev) => ({ ...prev, email: value }));

    const email = value.trim();
    if (!email) {
      setEmailError('');
      return;
    }

    if (!validateEmail(email)) {
      setEmailError('Enter a valid email address');
      return;
    }

    setEmailError('');
  };

  const filteredAdmins = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return admins;

    return admins.filter((admin) => {
      const role = formatRoleLabel(admin.role).toLowerCase();
      const uid = (admin.uid || admin.id || '').toLowerCase();
      const name = (admin.name || '').toLowerCase();
      const email = (admin.email || '').toLowerCase();

      return role.includes(term) || uid.includes(term) || name.includes(term) || email.includes(term);
    });
  }, [admins, searchTerm]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const uid = form.uid.trim();
    const name = form.name.trim();
    const email = form.email.trim();
    const role = form.role === 'super-admin' ? 'super-admin' : 'admin';

    if (!uid) {
      setUidError('UID is required');
      return toast.error('UID is required');
    }
    if (uid.length < 25 || uid.length > 35) {
      setUidError('UID must be between 25 and 35 characters');
      return toast.error('UID must be between 25 and 35 characters');
    }

    if (!name) {
      setNameError('Admin name is required');
      return toast.error('Admin name is required');
    }
    if (!validateAlphabeticName(name)) {
      setNameError('Name must contain letters only');
      return toast.error('Name must contain letters only');
    }

    if (!email) {
      setEmailError('Email is required');
      return toast.error('Email is required');
    }
    if (!validateEmail(email)) {
      setEmailError('Enter a valid email address');
      return toast.error('Enter a valid email address');
    }

    setUidError('');
    setNameError('');
    setEmailError('');

    const payload = {
      name,
      email,
    };

    setSaving(true);
    try {
      await upsertPrivilegedUser(uid, payload, role);
      toast.success(`${formatRoleLabel(role)} account generated`);
      setForm(initialForm);
      setUidError('');
      setNameError('');
      setEmailError('');
      await fetchAdmins();
    } catch (err) {
      console.error(err);
      toast.error('Failed to create admin account');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Privileged Account Manager</h1>
        <p className="text-slate-600 text-sm mt-1">
          Register users as admins or super admins by writing their UID into role collections.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-4">
        <h2 className="text-lg font-semibold">Generate Privileged Account</h2>

        <div className="grid gap-4 md:grid-cols-4">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Role *</label>
            <select
              value={form.role}
              onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value }))}
              className={inputClass}
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">User UID *</label>
            <input
              type="text"
              value={form.uid}
              onChange={(e) => handleUidChange(e.target.value)}
              className={`${inputClass} ${uidError ? 'border-red-500 focus:ring-red-500' : ''}`}
              placeholder="Firebase Auth UID"
              minLength={25}
              maxLength={35}
              required
            />
            {uidError && <p className="mt-1 text-xs text-red-400">{uidError}</p>}
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Name</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => handleNameChange(e.target.value)}
              className={`${inputClass} ${nameError ? 'border-red-500 focus:ring-red-500' : ''}`}
              placeholder="Admin Name"
              required
            />
            {nameError && <p className="mt-1 text-xs text-red-400">{nameError}</p>}
          </div>

          <div>
            <label className="block text-sm text-slate-600 mb-1">Email</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => handleEmailChange(e.target.value)}
              className={`${inputClass} ${emailError ? 'border-red-500 focus:ring-red-500' : ''}`}
              placeholder="admin@email.com"
              required
            />
            {emailError && <p className="mt-1 text-xs text-red-400">{emailError}</p>}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
        >
          {saving ? 'Generating…' : 'Generate Admin Account'}
        </button>
      </form>

      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Existing Privileged Users</h2>
          <div className="relative w-full sm:w-72">
            <HiOutlineSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" size={18} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search role, UID, name, email..."
              className="w-full rounded-lg bg-rose-50 border border-red-200 text-slate-900 placeholder-gray-500 pl-10 pr-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center h-40">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-red-600" />
          </div>
        ) : filteredAdmins.length === 0 ? (
          <p className="text-slate-600">{searchTerm ? 'No matching privileged users found.' : 'No privileged accounts found.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-600 border-b border-red-100">
                <tr>
                  <th className="pb-3 pr-4">Role</th>
                  <th className="pb-3 pr-4">UID</th>
                  <th className="pb-3 pr-4">Name</th>
                  <th className="pb-3 pr-4">Email</th>
                  <th className="pb-3 pr-4">Created</th>
                </tr>
              </thead>
              <tbody>
                {filteredAdmins.map((admin) => {
                  const created =
                    admin.createdAt?.seconds
                      ? new Date(admin.createdAt.seconds * 1000).toLocaleDateString()
                      : '—';

                  return (
                    <tr key={admin.id} className="border-b border-red-100/50">
                      <td className="py-3 pr-4">{formatRoleLabel(admin.role)}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-700">{admin.uid || admin.id}</td>
                      <td className="py-3 pr-4">{admin.name || '—'}</td>
                      <td className="py-3 pr-4">{admin.email || '—'}</td>
                      <td className="py-3 pr-4">{created}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}



