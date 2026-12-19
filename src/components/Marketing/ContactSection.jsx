import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, Clock, Copy, Mail, Phone } from 'lucide-react';
import { validateEmail } from '@/utils/validators';

const CONTACT_FORM_ENDPOINT = (import.meta.env.VITE_CONTACT_FORM_ENDPOINT || '').trim();
const CONTACT_RECEIVER_EMAIL = (import.meta.env.VITE_CONTACT_RECEIVER_EMAIL || '').trim();

const CONTACT_EMAIL = 'support@musclefactory.com';
const CONTACT_PHONE = '+63 999 123 4567';
const CONTACT_HOURS = 'Mon-Sat, 8:00 AM - 10:00 PM';
const CONTACT_PHONE_TEL = `tel:+${CONTACT_PHONE.replace(/\D/g, '')}`;

const frameClasses =
  'relative overflow-hidden rounded-[2rem] border border-zinc-800/80 bg-[#09090d] text-white shadow-[0_32px_90px_-30px_rgba(15,23,42,0.45)]';

function CopyValueButton({ value }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    timerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-zinc-300 transition-colors hover:border-red-500/40 hover:text-white"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

export default function ContactSection({ sectionRef }) {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion);

  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [contactErrors, setContactErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [contactNotice, setContactNotice] = useState('');

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setContactErrors((prev) => ({ ...prev, [key]: '' }));
    setContactNotice('');
  };

  const validateContactForm = () => {
    const errors = {};
    const name = form.name.trim();
    const email = form.email.trim();
    const message = form.message.trim();

    if (!name) errors.name = 'Enter your name.';
    if (!email) {
      errors.email = 'Enter your email.';
    } else if (!validateEmail(email)) {
      errors.email = 'Enter a valid email address.';
    }
    if (!message) errors.message = 'Tell us how we can help.';

    setContactErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateContactForm()) return;

    const name = form.name.trim();
    const email = form.email.trim();
    const message = form.message.trim();

    const triggerMailFallback = () => {
      if (!CONTACT_RECEIVER_EMAIL || CONTACT_RECEIVER_EMAIL.includes('your-email@example.com')) {
        return false;
      }

      const subject = encodeURIComponent(`New Gym Inquiry From ${name}`);
      const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`);
      window.location.href = `mailto:${CONTACT_RECEIVER_EMAIL}?subject=${subject}&body=${body}`;
      return true;
    };

    if (!CONTACT_FORM_ENDPOINT || CONTACT_FORM_ENDPOINT.includes('your_form_id')) {
      const opened = triggerMailFallback();
      if (opened) {
        setContactNotice('Your email app is ready with this message addressed to our team.');
        toast.success('Opened your email app to send this message.');
      } else {
        setContactNotice('Contact is not configured yet. Please email support@musclefactory.com directly.');
        toast.error('Contact service is not configured yet.');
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
          source: 'muscle-factory-landing-page',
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
      setContactNotice('');
      toast.success('Thanks! Your message has been sent.');
    } catch (err) {
      console.error('Contact submit error', err);
      const opened = triggerMailFallback();
      if (opened) {
        setContactNotice('The form service is unavailable, so your email app is ready as a fallback.');
        toast('Form service unavailable. Opened your email app instead.');
      } else {
        setContactNotice('We could not send your message. Please try again or email support@musclefactory.com.');
        toast.error('Failed to send message. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  const frameInner = (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -right-24 h-[420px] w-[420px] rounded-full bg-red-600/[0.15] blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-red-500/45 to-transparent"
      />

      <div className="relative grid grid-cols-1 gap-8 p-6 sm:p-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:p-12 lg:items-center">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-400">
            <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
            Contact
          </p>
          <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-4xl lg:text-[2.65rem] lg:text-balance">
            Talk To <span className="text-red-500">Our Team</span>
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            Want a guided walkthrough for your gym or coaching team? Send a message and we will get back to you.
          </p>

          <div className="mt-8 space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-red-500/35 hover:bg-white/[0.055]">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/[0.08] text-red-400">
                  <Mail className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                    Email
                  </p>
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="mt-0.5 block truncate text-sm font-medium text-white underline-offset-4 transition-colors hover:text-red-400 hover:underline"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </div>
              </div>
              <CopyValueButton value={CONTACT_EMAIL} />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-red-500/35 hover:bg-white/[0.055]">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/[0.08] text-red-400">
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                    Phone
                  </p>
                  <a
                    href={CONTACT_PHONE_TEL}
                    className="mt-0.5 block truncate text-sm font-medium text-white underline-offset-4 transition-colors hover:text-red-400 hover:underline"
                  >
                    {CONTACT_PHONE}
                  </a>
                </div>
              </div>
              <CopyValueButton value={CONTACT_PHONE} />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5 transition-colors hover:border-red-500/35 hover:bg-white/[0.055]">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/[0.08] text-red-400">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                    Hours
                  </p>
                  <p className="mt-0.5 truncate text-sm font-medium text-white">{CONTACT_HOURS}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-6 backdrop-blur-sm sm:p-8">
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label htmlFor="contact-name" className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Name
              </label>
              <input
                id="contact-name"
                type="text"
                value={form.name}
                onChange={(e) => handleChange('name', e.target.value)}
                aria-invalid={Boolean(contactErrors.name)}
                className="w-full rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20"
                placeholder="Your full name"
                required
              />
              {contactErrors.name && (
                <p className="mt-1 text-sm text-red-400">{contactErrors.name}</p>
              )}
            </div>

            <div>
              <label htmlFor="contact-email" className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Email
              </label>
              <input
                id="contact-email"
                type="email"
                value={form.email}
                onChange={(e) => handleChange('email', e.target.value)}
                aria-invalid={Boolean(contactErrors.email)}
                className="w-full rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20"
                placeholder="name@company.com"
                required
              />
              {contactErrors.email && (
                <p className="mt-1 text-sm text-red-400">{contactErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="contact-message" className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Message
              </label>
              <textarea
                id="contact-message"
                value={form.message}
                onChange={(e) => handleChange('message', e.target.value)}
                aria-invalid={Boolean(contactErrors.message)}
                className="min-h-28 w-full resize-none rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20"
                placeholder="Tell us what you need help with"
                required
              />
              {contactErrors.message && (
                <p className="mt-1 text-sm text-red-400">{contactErrors.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={sending}
              className="group inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/25 transition-colors hover:bg-red-500 disabled:opacity-60"
            >
              {sending ? 'Sending...' : 'Send Message'}
              {sending ? (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white"
                />
              ) : (
                <ArrowRight
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform group-hover:translate-x-1"
                />
              )}
            </button>

            <AnimatePresence mode="wait">
              {contactNotice ? (
                <Motion.p
                  key="contact-notice"
                  role="status"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                  className="text-sm text-zinc-300"
                >
                  {contactNotice}
                </Motion.p>
              ) : null}
            </AnimatePresence>
          </form>
        </div>
      </div>
    </>
  );

  const revealFrame = reduceMotion ? (
    <div className={frameClasses}>{frameInner}</div>
  ) : (
    <Motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className={frameClasses}
    >
      {frameInner}
    </Motion.div>
  );

  return (
    <section id="contact" data-reveal="contact" ref={sectionRef} className="scroll-mt-28">
      {revealFrame}
    </section>
  );
}
