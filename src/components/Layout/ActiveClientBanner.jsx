import { useAuth } from '../../context/AuthContext';
import { useActiveUser } from '../../context/useActiveUser';
import toast from 'react-hot-toast';
import { HiOutlineEye, HiOutlineLogout } from 'react-icons/hi';

export default function ActiveClientBanner() {
  const { user } = useAuth();
  const { activeUserId, activeUserData, switchToMainAccount } = useActiveUser();

  const isSwitched = Boolean(
    user?.uid &&
    activeUserId &&
    activeUserId !== user.uid &&
    activeUserData
  );

  if (!isSwitched) return null;

  const clientName = activeUserData?.name || 'Selected Client';
  const clientEmail = activeUserData?.email;

  const handleReturnToAdmin = () => {
    if (!user?.uid) return;
    switchToMainAccount(user.uid);
    toast.success('Returned to your account');
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-16 z-40 w-full border-b border-warning-border bg-warning-subtle px-4 py-2.5 backdrop-blur-md transition-colors"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="flex min-w-0 items-center gap-2 text-warning">
          <HiOutlineEye className="h-5 w-5 shrink-0 text-warning" />
          <p className="truncate font-medium text-warning">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-warning">
              Active Client View:
            </span>{' '}
            <span className="font-bold underline decoration-warning/50 underline-offset-2 text-warning">
              {clientName}
            </span>
            {clientEmail && (
              <span className="ml-1 opacity-80 text-warning/80">({clientEmail})</span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={handleReturnToAdmin}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-warning/30 bg-warning px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-warning/90 active:bg-warning/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-warning"
        >
          <HiOutlineLogout className="text-sm" />
          <span>Return to My Account</span>
        </button>
      </div>
    </div>
  );
}

