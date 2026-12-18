import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineClipboardList,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineLockClosed,
  HiOutlineTrash,
  HiOutlineX,
} from 'react-icons/hi';
import { createNotification, getVoidableGymLogCount, voidGymLogs } from '../services/firestoreService';
import { useLockdown } from '../context/useLockdown';
import { LOCKDOWN_UNLOCK_PATH } from '../utils/lockdownConfig';
import ConfirmModal from '../components/Common/ConfirmModal';
import { useAuth } from '../context/AuthContext';

export default function AdminControlPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { lockdownActive, activateLockdown } = useLockdown();
  const [clearing, setClearing] = useState(false);
  const [clearLogsModalOpen, setClearLogsModalOpen] = useState(false);
  const [lastClearedCount, setLastClearedCount] = useState(null);
  const [voidableLogCount, setVoidableLogCount] = useState(null);
  const [lockdownModalOpen, setLockdownModalOpen] = useState(false);
  const [lockdownPin, setLockdownPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showLockdownPin, setShowLockdownPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [activatingLockdown, setActivatingLockdown] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastForm, setBroadcastForm] = useState({
    type: 'promotion',
    title: '',
    message: '',
  });

  const handleOpenClearLogsModal = async () => {
    if (lockdownActive) return;
    try {
      setVoidableLogCount(await getVoidableGymLogCount());
    } catch (err) {
      console.error(err);
      toast.error('Failed to count active gym logs');
      return;
    }
    setClearLogsModalOpen(true);
  };

  const handleCloseClearLogsModal = () => {
    if (clearing) return;
    setClearLogsModalOpen(false);
  };

  const handleClearLogsConfirm = async () => {
    setClearing(true);
    try {
      const voided = await voidGymLogs();
      setLastClearedCount(voided);

      if (voided === 0) {
        toast('No entries to clear');
      } else {
        toast.success(`Voided ${voided} gym log ${voided === 1 ? 'entry' : 'entries'}`);
      }

      setClearLogsModalOpen(false);
    } catch (err) {
      console.error(err);
      toast.error('Failed to void gym logs');
    } finally {
      setClearing(false);
    }
  };

  const handleOpenLockdownModal = () => {
    if (lockdownActive) {
      toast('Lockdown is already active');
      return;
    }
    setLockdownModalOpen(true);
  };

  const handleCloseLockdownModal = () => {
    if (activatingLockdown) return;
    setLockdownModalOpen(false);
    setLockdownPin('');
    setConfirmPin('');
    setShowLockdownPin(false);
    setShowConfirmPin(false);
  };

  const handleActivateLockdown = (e) => {
    e.preventDefault();

    if (!/^\d{6}$/.test(lockdownPin)) {
      toast.error('Pin must be exactly 6 digits');
      return;
    }
    if (lockdownPin !== confirmPin) {
      toast.error('Pin confirmation does not match');
      return;
    }

    setActivatingLockdown(true);
    try {
      const activated = activateLockdown(lockdownPin);
      if (!activated) {
        toast.error('Failed to activate lockdown');
        return;
      }

      toast.success('Lockdown activated');
      setLockdownModalOpen(false);
      setLockdownPin('');
      setConfirmPin('');
      setShowLockdownPin(false);
      setShowConfirmPin(false);
      navigate('/gym-logs', { replace: true });
    } finally {
      setActivatingLockdown(false);
    }
  };

  const handleBroadcastChange = (key, value) => {
    setBroadcastForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleBroadcastSend = async (e) => {
    e.preventDefault();

    const title = broadcastForm.title.trim();
    const message = broadcastForm.message.trim();

    if (!title) return toast.error('Alert title is required');
    if (!message) return toast.error('Alert message is required');

    setBroadcasting(true);
    try {
      await createNotification({
        recipientRole: 'all',
        type: broadcastForm.type,
        title,
        message,
        metadata: {
          broadcast: true,
          sentByAdminUid: user?.uid || null,
        },
      });

      setBroadcastForm({
        type: broadcastForm.type,
        title: '',
        message: '',
      });
      toast.success('Broadcast notification sent');
    } catch (err) {
      console.error(err);
      toast.error('Failed to send broadcast notification');
    } finally {
      setBroadcasting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Admin Control</h1>
        <p className="text-slate-600 text-sm mt-1">
          Run system management actions and reset operational data for the next day.
        </p>
      </div>

      <div className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-4">
        <h2 className="text-lg font-semibold">System Management</h2>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/gym-logs')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-slate-700 font-semibold transition-colors"
          >
            <HiOutlineClipboardList size={18} />
            View Gym Logs
          </button>

          <button
            type="button"
            onClick={handleOpenClearLogsModal}
            disabled={clearing || lockdownActive}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
          >
            <HiOutlineTrash size={18} />
            {clearing ? 'Voiding...' : 'Void All Gym Logs'}
          </button>

          <button
            type="button"
            onClick={handleOpenLockdownModal}
            disabled={lockdownActive}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold transition-colors"
          >
            <HiOutlineLockClosed size={18} />
            {lockdownActive ? 'Lockdown Active' : 'Activate Lockdown'}
          </button>
        </div>

        {lastClearedCount !== null && (
          <p className="text-sm text-slate-600">
            Last bulk void operation affected <span className="font-semibold text-red-700">{lastClearedCount}</span>{' '}
            {lastClearedCount === 1 ? 'entry' : 'entries'}.
          </p>
        )}

        <p className="text-xs text-slate-500">
          Unlock path: <span className="font-semibold text-slate-700">{LOCKDOWN_UNLOCK_PATH}</span>
        </p>
      </div>

      <form onSubmit={handleBroadcastSend} className="bg-white rounded-2xl p-6 ring-1 ring-red-100 space-y-4">
        <h2 className="text-lg font-semibold">Promotions & Gym News</h2>
        <p className="text-sm text-slate-600">
          Broadcast promotion or news alerts to all users through the notification bell.
        </p>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="block text-sm text-slate-600 mb-1">Alert Type</label>
            <select
              value={broadcastForm.type}
              onChange={(e) => handleBroadcastChange('type', e.target.value)}
              className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
            >
              <option value="promotion">Promotion</option>
              <option value="gym-news">Gym News</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm text-slate-600 mb-1">Title</label>
            <input
              type="text"
              value={broadcastForm.title}
              onChange={(e) => handleBroadcastChange('title', e.target.value)}
              className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent"
              placeholder="Enter alert title"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-sm text-slate-600 mb-1">Message</label>
          <textarea
            value={broadcastForm.message}
            onChange={(e) => handleBroadcastChange('message', e.target.value)}
            rows={4}
            className="w-full px-4 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent resize-y"
            placeholder="Write the message to send to all users"
            required
          />
        </div>

        <button
          type="submit"
          disabled={broadcasting}
          className="inline-flex items-center px-5 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-semibold transition-colors"
        >
          {broadcasting ? 'Sending...' : 'Send Broadcast'}
        </button>
      </form>

      <ConfirmModal
        isOpen={clearLogsModalOpen}
        onClose={handleCloseClearLogsModal}
        onConfirm={handleClearLogsConfirm}
        title="Void All Gym Logs"
        message={
          voidableLogCount === null
            ? 'Void non-voided gym log entries? Records will be preserved for administrative review.'
            : `Void ${voidableLogCount} non-voided gym log ${
                voidableLogCount === 1 ? 'entry' : 'entries'
              }? Existing voided records will remain unchanged.`
        }
        loading={clearing}
        confirmLabel="Void Logs"
        loadingLabel="Voiding..."
      />

      {lockdownModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-red-900/20 backdrop-blur-sm p-4" onClick={handleCloseLockdownModal}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full ring-1 ring-red-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-lg font-semibold">Activate Lockdown Mode</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Set a secret 6-digit pin. After activation, all pages except Gym Logs are restricted.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseLockdownModal}
                className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-red-800 transition-colors"
              >
                <HiOutlineX size={18} />
              </button>
            </div>

            <form onSubmit={handleActivateLockdown} className="space-y-4">
              <div>
                <label className="block text-sm text-slate-600 mb-1">Secret 6-Digit Pin</label>
                <div className="relative">
                  <input
                    type={showLockdownPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={lockdownPin}
                    onChange={(e) => setLockdownPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full px-4 pr-12 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent tracking-[0.35em]"
                    placeholder="••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowLockdownPin((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                    aria-label={showLockdownPin ? 'Hide pin' : 'Show pin'}
                  >
                    {showLockdownPin ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-sm text-slate-600 mb-1">Confirm Pin</label>
                <div className="relative">
                  <input
                    type={showConfirmPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full px-4 pr-12 py-3 rounded-lg bg-rose-50 border border-red-200 text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400 focus:border-transparent tracking-[0.35em]"
                    placeholder="••••••"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPin((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 transition-colors"
                    aria-label={showConfirmPin ? 'Hide pin confirmation' : 'Show pin confirmation'}
                  >
                    {showConfirmPin ? <HiOutlineEyeOff size={18} /> : <HiOutlineEye size={18} />}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                To disable lockdown later, visit <span className="font-semibold text-slate-700">{LOCKDOWN_UNLOCK_PATH}</span>
              </p>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleCloseLockdownModal}
                  disabled={activatingLockdown}
                  className="flex-1 py-2.5 rounded-lg bg-rose-100 hover:bg-rose-200 disabled:opacity-50 text-slate-700 font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={activatingLockdown}
                  className="flex-1 py-2.5 rounded-lg bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white font-medium transition-colors"
                >
                  {activatingLockdown ? 'Activating...' : 'Confirm Lockdown'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
