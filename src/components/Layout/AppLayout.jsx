import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import Sidebar from './Sidebar';
import ActiveClientBanner from './ActiveClientBanner';
import { useLockdown } from '../../context/useLockdown';

const UNLOCK_ROUTE_RE = /^\/unlock-control\/[^/]+$/;

export default function AppLayout() {
  const location = useLocation();
  const { lockdownActive } = useLockdown();

  const interactionsDisabled =
    lockdownActive &&
    location.pathname !== '/gym-logs' &&
    !UNLOCK_ROUTE_RE.test(location.pathname);

  return (
    <div className="flex flex-col h-screen bg-canvas text-text-primary overflow-hidden relative">
      <Navbar />
      <ActiveClientBanner />
      <div className="flex flex-1 min-h-0 flex-col md:flex-row">
        <Sidebar />
        <main
          className={`flex-1 min-w-0 min-h-0 overflow-y-auto relative z-0 ${
            interactionsDisabled ? 'pointer-events-none select-none opacity-70' : ''
          }`}
        >
          <div className="max-w-7xl w-full mx-auto px-4 py-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
