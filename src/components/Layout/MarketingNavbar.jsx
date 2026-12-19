import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FaBars, FaTimes, FaUserCircle } from 'react-icons/fa';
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const previousScrollY = useRef(0);

  useEffect(() => {
    if (!hideOnScroll) {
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

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;

    if (mobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    }

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleEscape);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('keydown', handleEscape);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileMenuOpen]);

  const navItemClass =
    'relative px-1 text-sm font-semibold text-slate-600 transition-all duration-300 hover:text-slate-900 after:absolute after:-bottom-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-0 after:rounded-full after:bg-red-600 after:transition-transform after:duration-300 hover:after:scale-x-100';

  const mobileNavItemClass =
    'block rounded-xl border border-transparent px-4 py-3 text-base font-semibold text-slate-700 transition-all duration-300 hover:border-red-100 hover:bg-red-50 hover:text-red-700';

  const getLinkTarget = (id) => (location.pathname === '/' ? `#${id}` : `/#${id}`);

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';

  const handleLogoClick = (event) => {
    if (location.pathname === '/') {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-[1200] border-b border-slate-200/85 transition-transform duration-300 ${
          isAuthPage ? 'bg-white' : 'bg-white/90 backdrop-blur-lg'
        } ${isVisible || mobileMenuOpen ? 'translate-y-0' : '-translate-y-full'}`}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 overflow-visible">
          <div className="flex h-20 items-center justify-between gap-3 md:grid md:h-24 md:grid-cols-[1fr_auto_1fr] md:gap-4">
            <Link to="/" onClick={handleLogoClick} className="inline-flex items-center">
              <img
                src={landingLogo}
                alt="Muscle Factory"
                className="h-14 w-auto translate-y-2 md:h-24 md:translate-y-1 drop-shadow-[0_10px_18px_rgba(15,23,42,0.35)]"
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
              className="hidden md:inline-flex justify-self-end items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-all duration-300 hover:-translate-y-0.5 hover:border-red-400 hover:text-red-700 hover:shadow-md"
            >
              <FaUserCircle className="text-base" />
              My Account
            </Link>

            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-sm transition-all duration-300 hover:border-red-400 hover:text-red-700 md:hidden"
            >
              <FaBars className="text-lg" />
            </button>
          </div>
        </div>
      </header>

      <div
        className={`fixed inset-0 z-[1300] md:hidden transition-opacity duration-300 ${
          mobileMenuOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          aria-label="Close mobile menu"
          onClick={closeMobileMenu}
          className={`absolute inset-0 bg-slate-900/30 backdrop-blur-[3px] transition-opacity duration-300 ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <aside
          className={`absolute right-0 top-0 h-full w-[min(82vw,22rem)] border-l border-slate-200 bg-white shadow-2xl transition-transform duration-300 ease-out ${
            mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Navigation</p>
            <button
              type="button"
              onClick={closeMobileMenu}
              aria-label="Close menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-700 transition-colors duration-300 hover:bg-red-100"
            >
              <FaTimes className="text-xl" />
            </button>
          </div>

          <nav className="px-4 py-5 space-y-2">
            {links.map((link) => (
              <a
                key={link.id}
                href={getLinkTarget(link.id)}
                onClick={closeMobileMenu}
                className={mobileNavItemClass}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="px-4 pb-6 pt-2">
            <Link
              to="/login"
              onClick={closeMobileMenu}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-700 px-4 py-3 text-sm font-semibold text-white transition-all duration-300 hover:bg-red-800"
            >
              <FaUserCircle className="text-base" />
              My Account
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}
