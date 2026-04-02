import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FaUserCircle } from 'react-icons/fa';
import landingLogo from '../../../landinglogo.png';

const links = [
  { id: 'locations', label: 'Locations' },
  { id: 'membership', label: 'Membership' },
  { id: 'about', label: 'About Us' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'contact', label: 'Contact' },
];

export default function MarketingNavbar({ hideOnScroll = false }) {
  const location = useLocation();
  const [isVisible, setIsVisible] = useState(true);
  const previousScrollY = useRef(0);

  useEffect(() => {
    if (!hideOnScroll) {
      setIsVisible(true);
      return;
    }

    previousScrollY.current = window.scrollY;

    const handleScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - previousScrollY.current;

      if (currentY <= 16) {
        setIsVisible(true);
      } else if (delta > 4) {
        setIsVisible(false);
      } else if (delta < -4) {
        setIsVisible(true);
      }

      previousScrollY.current = currentY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hideOnScroll]);

  const navItemClass =
    'relative px-1 text-sm font-semibold text-slate-600 transition-all duration-300 hover:text-slate-900 after:absolute after:-bottom-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-0 after:rounded-full after:bg-red-600 after:transition-transform after:duration-300 hover:after:scale-x-100';

  const getLinkTarget = (id) => (location.pathname === '/' ? `#${id}` : `/#${id}`);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-[1200] border-b border-slate-200/85 bg-white/90 backdrop-blur-lg transition-transform duration-300 ${
        isVisible ? 'translate-y-0' : '-translate-y-full'
      }`}
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 overflow-visible">
        <div className="grid h-24 grid-cols-[1fr_auto_1fr] items-center gap-4">
          <Link to="/" className="justify-self-start inline-flex items-center">
            <img
              src={landingLogo}
              alt="Mutant Factory"
              className="h-20 w-auto translate-y-4 md:h-24 md:translate-y-1 drop-shadow-[0_10px_18px_rgba(15,23,42,0.35)]"
            />
          </Link>

          <nav className="hidden md:flex items-center gap-8 justify-self-center">
            {links.map((link) => (
              <a key={link.id} href={getLinkTarget(link.id)} className={navItemClass}>
                {link.label}
              </a>
            ))}
          </nav>

          <Link
            to="/login"
            className="justify-self-end inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-all duration-300 hover:-translate-y-0.5 hover:border-red-400 hover:text-red-700 hover:shadow-md"
          >
            <FaUserCircle className="text-base" />
            My Account
          </Link>
        </div>

        <nav className="md:hidden pb-3 flex items-center justify-center gap-5">
          {links.map((link) => (
            <a key={link.id} href={getLinkTarget(link.id)} className={navItemClass}>
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
