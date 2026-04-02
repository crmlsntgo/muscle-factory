import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FaArrowRight,
  FaCheckCircle,
  FaEnvelope,
  FaFacebookF,
  FaInstagram,
  FaLinkedinIn,
  FaPhoneAlt,
  FaRegClock,
} from 'react-icons/fa';
import { FaTiktok } from 'react-icons/fa6';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import landingLogo from '../../landinglogo.png';

const navLinks = [
  { href: '#membership', label: 'Membership' },
  { href: '#about', label: 'About Us' },
  { href: '#contact', label: 'Contact' },
];

const plans = [
  {
    name: 'Starter',
    price: '₱70',
    period: '/day',
    description: 'Ideal for beginners building consistency and healthy habits.',
    features: ['Personal dashboard', 'Food and progress tracking', 'Weekly check-in reminders'],
  },
  {
    name: 'Performance',
    price: '₱700',
    period: '/month',
    description: 'Built for athletes targeting measurable performance gains.',
    features: ['Advanced macro targets', 'Detailed progress analytics', 'Priority coach feedback'],
    featured: true,
  },
  {
    name: 'Elite',
    price: '₱1,200',
    period: '/month',
    description: 'Full optimization with strategy support and accountability.',
    features: ['Customized periodized plans', 'Real-time coaching notes', 'Monthly performance review'],
  },
];

const CONTACT_FORM_ENDPOINT = (import.meta.env.VITE_CONTACT_FORM_ENDPOINT || '').trim();
const CONTACT_RECEIVER_EMAIL = (import.meta.env.VITE_CONTACT_RECEIVER_EMAIL || '').trim();

export default function LandingPage() {
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [sending, setSending] = useState(false);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const email = form.email.trim();
    const message = form.message.trim();

    if (!name || !email || !message) {
      toast.error('Please complete all contact fields.');
      return;
    }

    const triggerMailFallback = () => {
      if (!CONTACT_RECEIVER_EMAIL || CONTACT_RECEIVER_EMAIL.includes('your-email@example.com')) {
        return false;
      }

      const subject = encodeURIComponent(`New Gym Inquiry From ${name}`);
      const body = encodeURIComponent(
        `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`
      );
      window.location.href = `mailto:${CONTACT_RECEIVER_EMAIL}?subject=${subject}&body=${body}`;
      return true;
    };

    if (!CONTACT_FORM_ENDPOINT || CONTACT_FORM_ENDPOINT.includes('your_form_id')) {
      const opened = triggerMailFallback();
      if (opened) {
        toast.success('Opened your email app to send this message.');
      } else {
        toast.error('Contact service is not configured yet. Add VITE_CONTACT_FORM_ENDPOINT in .env.');
      }
      return;
    }

    setSending(true);
    try {
      const response = await fetch(CONTACT_FORM_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          name,
          email,
          message,
          source: 'mutant-factory-landing-page',
        }),
      });

      let result = null;
      try {
        result = await response.json();
      } catch {
        result = null;
      }

      if (!response.ok) {
        const apiMessage = result?.errors?.[0]?.message || result?.error;
        throw new Error(apiMessage || 'Failed to send message');
      }

      setForm({ name: '', email: '', message: '' });
      toast.success('Thanks! Your message has been sent.');
    } catch (err) {
      console.error('Contact submit error', err);
      const opened = triggerMailFallback();
      if (opened) {
        toast('Form service unavailable. Opened your email app instead.');
      } else {
        toast.error('Failed to send message. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-28 h-80 w-80 rounded-full bg-red-300/20 blur-3xl" />
        <div className="absolute top-24 right-8 h-72 w-72 rounded-full bg-rose-300/20 blur-3xl" />
      </div>

      <MarketingNavbar hideOnScroll />

      <main className="relative mx-auto max-w-7xl px-4 pt-40 pb-14 sm:px-6 lg:px-8 lg:pt-44 lg:pb-20 space-y-24">
        <section className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr] items-center">
          <div className="space-y-7">
            <p className="inline-flex items-center rounded-full bg-red-100 px-4 py-1 text-xs font-semibold uppercase tracking-widest text-red-700">
              Precision Training Platform
            </p>
            <h1 className="text-4xl font-black leading-tight text-slate-900 sm:text-5xl">
              Build Stronger Habits.
              <span className="block text-red-700">Track Progress With Confidence.</span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-slate-600">
              Mutant Factory helps coaches and members manage nutrition targets, monitor performance trends,
              and stay consistent with clear data-driven insights.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#membership"
                className="inline-flex items-center gap-2 rounded-full bg-red-700 px-6 py-3 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:bg-red-800"
              >
                View Memberships
                <FaArrowRight className="text-xs" />
              </a>
              <Link
                to="/register"
                className="inline-flex items-center rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 transition-all duration-300 hover:-translate-y-0.5 hover:border-red-400 hover:text-red-700"
              >
                Start Free Account
              </Link>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/70 sm:p-8">
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-2xl bg-slate-100 p-5">
                <p className="text-xs uppercase tracking-widest text-slate-500">Member Retention</p>
                <p className="mt-2 text-3xl font-bold text-slate-900">92%</p>
              </div>
              <div className="rounded-2xl bg-red-50 p-5">
                <p className="text-xs uppercase tracking-widest text-red-700">Average Goal Hit</p>
                <p className="mt-2 text-3xl font-bold text-red-800">4.8x</p>
              </div>
              <div className="col-span-2 rounded-2xl bg-slate-900 p-5 text-slate-100">
                <p className="text-xs uppercase tracking-widest text-slate-300">Weekly Success Snapshot</p>
                <p className="mt-2 text-xl font-semibold">+18% training consistency across active members</p>
              </div>
            </div>
          </div>
        </section>

        <section id="membership" className="space-y-8 scroll-mt-28">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-red-700">Membership</p>
              <h2 className="mt-2 text-3xl font-bold text-slate-900">Programs Built For Every Stage</h2>
            </div>
            <Link
              to="/register"
              className="text-sm font-semibold text-slate-700 transition-colors duration-300 hover:text-red-700"
            >
              Compare all features
            </Link>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {plans.map((plan) => (
              <article
                key={plan.name}
                className={`rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${
                  plan.featured
                    ? 'border-red-400 bg-gradient-to-b from-red-50 to-white shadow-lg shadow-red-100/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {plan.featured && (
                  <p className="mb-4 inline-flex rounded-full bg-red-700 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-white">
                    Most Popular
                  </p>
                )}
                <h3 className="text-xl font-bold text-slate-900">{plan.name}</h3>
                <p className="mt-2 text-slate-600">{plan.description}</p>
                <p className="mt-5 text-4xl font-black text-slate-900">
                  {plan.price}
                  <span className="text-lg font-semibold text-slate-500">{plan.period}</span>
                </p>
                <ul className="mt-6 space-y-3">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm text-slate-700">
                      <FaCheckCircle className="mt-0.5 text-red-600" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section id="about" className="scroll-mt-28 grid gap-8 lg:grid-cols-[1fr_1fr] items-stretch">
          <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-lg shadow-slate-200/70">
            <p className="text-sm font-semibold uppercase tracking-widest text-red-700">About Us</p>
            <h2 className="mt-2 text-3xl font-bold text-slate-900">A Coaching-First Platform That Scales</h2>
            <p className="mt-4 text-slate-600 leading-relaxed">
              We designed Mutant Factory to help coaches manage multiple clients with precision while giving each
              member an experience that feels personalized, accountable, and motivating.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-100 p-4">
                <p className="text-sm font-semibold text-slate-800">Data-Driven Planning</p>
                <p className="mt-1 text-sm text-slate-600">Track goals, calories, and long-term progress with clarity.</p>
              </div>
              <div className="rounded-xl bg-slate-100 p-4">
                <p className="text-sm font-semibold text-slate-800">Coach + Client Sync</p>
                <p className="mt-1 text-sm text-slate-600">Centralized records so everyone works from one source of truth.</p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl bg-slate-900 p-7 text-slate-100 shadow-xl shadow-slate-300/30">
            <p className="text-sm font-semibold uppercase tracking-widest text-red-300">Why Teams Choose Us</p>
            <ul className="mt-5 space-y-4">
              <li className="flex gap-3">
                <FaCheckCircle className="mt-1 text-red-300" />
                <span>Clean, practical dashboards for coaches and clients.</span>
              </li>
              <li className="flex gap-3">
                <FaCheckCircle className="mt-1 text-red-300" />
                <span>Fast goal updates that adapt to each training phase.</span>
              </li>
              <li className="flex gap-3">
                <FaCheckCircle className="mt-1 text-red-300" />
                <span>Reliable progress visibility to reinforce consistency.</span>
              </li>
            </ul>
            <div className="mt-8 rounded-2xl bg-white/10 p-4 text-sm">
              "Our clients finally understand where they are improving week over week."
            </div>
          </div>
        </section>

        <section id="contact" className="scroll-mt-28 rounded-3xl border border-slate-200 bg-white p-7 shadow-lg shadow-slate-200/70">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-red-700">Contact</p>
              <h2 className="mt-2 text-3xl font-bold text-slate-900">Talk To Our Team</h2>
              <p className="mt-3 text-slate-600">
                Want a guided walkthrough for your gym or coaching team? Send a message and we will get back to you.
              </p>
              <div className="mt-6 space-y-3 text-sm text-slate-700">
                <p className="inline-flex items-center gap-2">
                  <FaEnvelope className="text-red-600" /> support@mutantfactory.com
                </p> <br></br>
                <p className="inline-flex items-center gap-2">
                  <FaPhoneAlt className="text-red-600" /> +1 (555) 318-4477
                </p> <br></br>
                <p className="inline-flex items-center gap-2">
                  <FaRegClock className="text-red-600" /> Mon-Sat, 8:00 AM - 10:00 PM
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="Your full name"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="name@company.com"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Message</label>
                <textarea
                  value={form.message}
                  onChange={(e) => handleChange('message', e.target.value)}
                  className="min-h-28 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="Tell us what you need help with"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 rounded-full bg-red-700 px-6 py-3 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:bg-red-800 disabled:opacity-70"
              >
                {sending ? 'Sending...' : 'Send Message'}
                <FaArrowRight className="text-xs" />
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 text-slate-200">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-4">
              <img src={landingLogo} alt="Mutant Factory" className="h-12 w-auto" />
              <p className="text-sm leading-relaxed text-slate-400">
                Performance-focused coaching software for teams that want cleaner data, better accountability,
                and stronger client outcomes.
              </p>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 text-sm font-semibold text-red-300 transition-colors duration-300 hover:text-red-200"
              >
                Start your membership
                <FaArrowRight className="text-xs" />
              </Link>
            </div>

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-widest text-slate-400">Quick Links</h3>
              <ul className="mt-4 space-y-2 text-sm text-slate-300">
                {navLinks.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="transition-colors duration-300 hover:text-red-300">
                      {item.label}
                    </a>
                  </li>
                ))}
                <li>
                  <Link to="/login" className="transition-colors duration-300 hover:text-red-300">
                    My Account
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-widest text-slate-400">Memberships</h3>
              <ul className="mt-4 space-y-2 text-sm text-slate-300">
                {plans.map((plan) => (
                  <li key={plan.name} className="flex items-center justify-between">
                    <span>{plan.name}</span>
                    <span className="text-red-300">{plan.price}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold uppercase tracking-widest text-slate-400">Contact</h3>
              <ul className="mt-4 space-y-3 text-sm text-slate-300">
                <li className="inline-flex items-center gap-2">
                  <FaEnvelope className="text-red-400" /> support@mutantfactory.com
                </li>
                <li className="inline-flex items-center gap-2">
                  <FaPhoneAlt className="text-red-400" /> +1 (555) 318-4477
                </li>
                <li className="inline-flex items-center gap-2">
                  <FaRegClock className="text-red-400" /> Mon-Fri, 8:00 AM - 6:00 PM
                </li>
              </ul>

              <p className="mt-5 text-sm font-semibold uppercase tracking-widest text-slate-400">Follow Us</p>
              <div className="mt-3 flex items-center gap-3 text-slate-300">
                <a
                  href="#"
                  aria-label="Facebook"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 hover:border-red-400 hover:text-red-300 transition-colors"
                >
                  <FaFacebookF size={14} />
                </a>
                <a
                  href="#"
                  aria-label="Instagram"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 hover:border-red-400 hover:text-red-300 transition-colors"
                >
                  <FaInstagram size={15} />
                </a>
                <a
                  href="#"
                  aria-label="TikTok"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 hover:border-red-400 hover:text-red-300 transition-colors"
                >
                  <FaTiktok size={14} />
                </a>
                <a
                  href="#"
                  aria-label="LinkedIn"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-700 hover:border-red-400 hover:text-red-300 transition-colors"
                >
                  <FaLinkedinIn size={14} />
                </a>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-3 border-t border-slate-800 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Mutant Factory. All rights reserved.</p>
            <div className="flex items-center gap-4">
              <a href="#contact" className="transition-colors duration-300 hover:text-red-300">Support</a>
              <a href="#" className="transition-colors duration-300 hover:text-red-300">Privacy</a>
              <a href="#" className="transition-colors duration-300 hover:text-red-300">Terms</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
