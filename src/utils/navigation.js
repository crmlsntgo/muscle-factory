import {
  FaChartLine,
  FaClipboardCheck,
  FaCalculator,
  FaDumbbell,
  FaIdCard,
  FaTachometerAlt,
  FaUserCircle,
  FaUserShield,
  FaUtensils,
} from 'react-icons/fa';

export const MEMBER_NAV_LINKS = [
  { to: '/dashboard', label: 'Dashboard', icon: FaTachometerAlt },
  { to: '/calculator', label: 'Calculator', icon: FaCalculator },
  { to: '/nutrition', label: 'Nutrition', icon: FaDumbbell },
  { to: '/progress', label: 'Progress', icon: FaChartLine },
  { to: '/food-log', label: 'Food Log', icon: FaUtensils },
];

export const ADMIN_NAV_LINKS = [
  { to: '/client', label: 'Client', icon: FaUserCircle },
  { to: '/memberships', label: 'Memberships', icon: FaIdCard },
  { to: '/gym-logs', label: 'Gym Logs', icon: FaClipboardCheck },
];

export const SUPER_ADMIN_NAV_LINKS = [
  { to: '/admin-users', label: 'Admin Users', icon: FaUserShield },
];

export const getVisibleAdminLinks = (isSuperAdmin) =>
  isSuperAdmin ? [...ADMIN_NAV_LINKS, ...SUPER_ADMIN_NAV_LINKS] : ADMIN_NAV_LINKS;

export const isRouteDisabledDuringLockdown = (to, lockdownActive) =>
  Boolean(lockdownActive && to !== '/gym-logs');

