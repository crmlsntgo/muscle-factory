import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUp, Clock, Mail, Phone } from 'lucide-react';
import { FaFacebookF, FaInstagram, FaLinkedinIn } from 'react-icons/fa';
import { FaTiktok } from 'react-icons/fa6';

const QUICK_LINKS = [
  { href: '#locations', label: 'Locations' },
  { href: '#membership', label: 'Membership' },
  { href: '#about', label: 'About Us' },
  { href: '#reviews', label: 'Reviews' },
  { href: '#contact', label: 'Contact' },
];

export default function FooterSection({ logoSrc, plans = [], gymCount, contactInfo }) {
  const email = contactInfo?.email || '';
  const phone = contactInfo?.phone || '';
  const hours = contactInfo?.hours || '';

  return (
    <footer className="relative mt-20 overflow-hidden border-t border-white/[0.08] bg-[#060608] text-white sm:mt-24">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-500/50 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 left-1/2 h-[320px] w-[680px] -translate-x-1/2 rounded-full bg-red-600/[0.07] blur-[120px]"
      />

      <div className="relative mx-auto max-w-7xl px-4 pb-8 pt-14 sm:px-6 sm:pt-16 lg:px-8">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.8fr_0.95fr_1.1fr] lg:gap-10">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img src={logoSrc} alt="Muscle Factory" className="h-11 w-11 object-contain" />
              <p className="text-sm font-black uppercase tracking-[0.16em] text-white">
                MUSCLE <span className="text-red-500">FACTORY</span>
              </p>
            </div>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-zinc-400">
              Performance-focused coaching software for teams that want cleaner data, better accountability,
              and stronger client outcomes.
            </p>
            <div className="mt-4 flex flex-col items-start gap-4">
              {gymCount > 0 ? (
                <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-zinc-300">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  {gymCount} Metro Manila branches
                </p>
              ) : null}
              <Link
                to="/register"
                className="group inline-flex items-center gap-1.5 text-sm font-semibold text-red-400 transition-colors hover:text-red-300"
              >
                Start your membership
                <ArrowRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1"
                />
              </Link>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Quick Links
            </h3>
            <ul className="mt-4 space-y-2">
              {QUICK_LINKS.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="inline-flex items-center text-sm text-zinc-300 transition-colors hover:translate-x-0.5 hover:text-white"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
              <li>
                <Link
                  to="/login"
                  className="inline-flex items-center text-sm text-zinc-300 transition-colors hover:translate-x-0.5 hover:text-white"
                >
                  My Account
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Memberships
            </h3>
            <ul className="mt-4 space-y-1">
              {plans.map((plan) => (
                <li key={plan.name}>
                  <a
                    href="#membership"
                    className="group flex items-center justify-between border-b border-white/[0.06] py-2 text-sm last:border-0"
                  >
                    <span className="text-zinc-300 transition-colors group-hover:text-white">{plan.name}</span>
                    <span className="tabular-nums text-sm font-semibold text-red-400">
                      {plan.price}
                      <span className="ml-0.5 text-xs font-normal text-zinc-500">{plan.period}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Contact
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-zinc-300">
              <li className="inline-flex items-center gap-2">
                <Mail className="h-4 w-4 text-red-400" aria-hidden="true" />
                <a href={`mailto:${email}`} className="transition-colors hover:text-white">
                  {email}
                </a>
              </li>
              <li className="inline-flex items-center gap-2">
                <Phone className="h-4 w-4 text-red-400" aria-hidden="true" />
                <a href={`tel:+${phone.replace(/\D/g, '')}`} className="transition-colors hover:text-white">
                  {phone}
                </a>
              </li>
              <li className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-red-400" aria-hidden="true" />
                <span>{hours}</span>
              </li>
            </ul>

            <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Follow Us
            </p>
            <div className="mt-3 flex items-center gap-3">
              <a
                href="#"
                aria-label="Facebook"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-red-500/50 hover:bg-red-500/15 hover:text-white"
              >
                <FaFacebookF size={14} />
              </a>
              <a
                href="#"
                aria-label="Instagram"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-red-500/50 hover:bg-red-500/15 hover:text-white"
              >
                <FaInstagram size={15} />
              </a>
              <a
                href="#"
                aria-label="TikTok"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-red-500/50 hover:bg-red-500/15 hover:text-white"
              >
                <FaTiktok size={14} />
              </a>
              <a
                href="#"
                aria-label="LinkedIn"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-zinc-300 transition-all hover:-translate-y-0.5 hover:border-red-500/50 hover:bg-red-500/15 hover:text-white"
              >
                <FaLinkedinIn size={14} />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-white/[0.08] pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-zinc-500">
            © {new Date().getFullYear()} Muscle Factory. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#contact" className="text-xs text-zinc-400 transition-colors hover:text-white">
              Support
            </a>
            <a href="/legal/terms-and-privacy" className="text-xs text-zinc-400 transition-colors hover:text-white">
              Privacy
            </a>
            <a href="/legal/terms-and-privacy" className="text-xs text-zinc-400 transition-colors hover:text-white">
              Terms
            </a>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-red-500/50 hover:bg-red-500/10 hover:text-white"
            >
              Back to top
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none select-none overflow-hidden pt-2 -mb-[0.18em] text-center text-[clamp(3rem,11.5vw,10.5rem)] font-black uppercase leading-[0.82] tracking-[-0.04em] text-white/[0.03] whitespace-nowrap"
      >
        MUSCLE FACTORY
      </div>
    </footer>
  );
}
