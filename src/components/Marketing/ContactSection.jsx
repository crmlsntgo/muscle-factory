import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, Clock, Copy, Mail, Phone } from 'lucide-react';

const CONTACT_FORM_ENDPOINT = (import.meta.env.VITE_CONTACT_FORM_ENDPOINT || '').trim();
const CONTACT_RECEIVER_EMAIL = (import.meta.env.VITE_CONTACT_RECEIVER_EMAIL || '').trim();

const CONTACT_EMAIL = 'support@musclefactory.com';
const CONTACT_PHONE = '+63 999 123 4567';
const CONTACT_HOURS = 'Mon-Sat, 8:00 AM - 10:00 PM';
const CONTACT_PHONE_TEL = `tel:+${CONTACT_PHONE.replace(/\D/g, '')}`;

const FIELD_LIMITS = {
  name: { min: 2, max: 80 },
  email: { min: 5, max: 120 },
  message: { min: 10, max: 1000 },
};
const SUBMIT_COOLDOWN_MS = 20000;

const CTRL_CHAR_CODES = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 127,
];
const CTRL_CHARS = new RegExp(`[${CTRL_CHAR_CODES.map((c) => `\\x${c.toString(16).padStart(2, '0')}`).join('')}]`, 'g');

function stripControlChars(value, { allowNewlines = false } = {}) {
  let out = value.replace(CTRL_CHARS, '');
  if (!allowNewlines) {
    out = out.replace(/[\r\n]/g, '');
  }
  return out;
}

function normalizeSingleLine(value) {
  return stripControlChars(value).replace(/\s+/g, ' ').trim();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmail(value) {
  const trimmed = value.trim();
  if (trimmed.includes('..')) return false;
  if (trimmed.split('@').length !== 2) return false;
  return EMAIL_RE.test(trimmed);
}

const NAME_CHARS_RE = /^[\p{L}\p{M}\s.'-,]*$/u;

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
  const [touched, setTouched] = useState({ name: false, email: false, message: false });
  const [attempted, setAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [, setTick] = useState(0);
  const [contactNotice, setContactNotice] = useState('');

  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const messageRef = useRef(null);
  const honeypotRef = useRef(null);

  const remainingCooldownMs = Math.max(0, cooldownUntil - Date.now());
  const coolingDown = remainingCooldownMs > 0;

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setContactNotice('');
    const err = validateField(key, value);
    setContactErrors((prev) => (err ? prev : { ...prev, [key]: '' }));
  };

  const validateField = (key, raw) => {
    const limits = FIELD_LIMITS[key];
    if (key === 'name') {
      const cleaned = normalizeSingleLine(raw);
      if (!cleaned) return 'Enter your name.';
      if (!/\p{L}/u.test(cleaned)) return 'Please enter a valid name.';
      if (!NAME_CHARS_RE.test(cleaned)) return 'Please enter a valid name.';
      if (cleaned.length < limits.min) return `Name must be at least ${limits.min} characters.`;
      if (cleaned.length > limits.max) return `Name must be at most ${limits.max} characters.`;
      return '';
    }
    if (key === 'email') {
      const cleaned = raw.replace(/\s/g, '').trim();
      if (!cleaned) return 'Enter your email.';
      if (cleaned.length < limits.min || cleaned.length > limits.max) {
        return `Email must be between ${limits.min} and ${limits.max} characters.`;
      }
      if (!isValidEmail(cleaned)) return 'Enter a valid email address.';
      return '';
    }
    const trimmed = raw.trim();
    if (!trimmed || !/\S/.test(raw)) return 'Tell us how we can help.';
    if (trimmed.length < limits.min) return `Message must be at least ${limits.min} characters.`;
    if (trimmed.length > limits.max) return `Message must be at most ${limits.max} characters.`;
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const honeypotValue = honeypotRef.current ? honeypotRef.current.value : '';
    if (honeypotValue.trim() !== '') {
      return;
    }

    if (coolingDown) {
      const secs = Math.ceil(remainingCooldownMs / 1000);
      setContactNotice(`Please wait ${secs}s before sending another message.`);
      return;
    }

    const name = normalizeSingleLine(form.name);
    const email = form.email.replace(/\s/g, '').trim();
    const message = form.message.trim();

    const nameErr = validateField('name', name);
    const emailErr = validateField('email', email);
    const messageErr = validateField('message', message);
    if (nameErr || emailErr || messageErr) {
      const any = {};
      if (nameErr) any.name = nameErr;
      if (emailErr) any.email = emailErr;
      if (messageErr) any.message = messageErr;
      setContactErrors(any);
      setTouched({ name: true, email: true, message: true });
      setAttempted(true);
      if (nameErr && nameRef.current) nameRef.current.focus();
      else if (emailErr && emailRef.current) emailRef.current.focus();
      else if (messageErr && messageRef.current) messageRef.current.focus();
      return;
    }

    const triggerMailFallback = () => {
      const rawReceiver = (CONTACT_RECEIVER_EMAIL || '').trim();
      if (!rawReceiver || rawReceiver.includes('your-email@example.com')) {
        return false;
      }

      const safeReceiver = normalizeSingleLine(rawReceiver);
      const unsafeReceiver = !isValidEmail(safeReceiver) || /[?&,;\s]/.test(safeReceiver);
      if (unsafeReceiver) {
        return false;
      }

      const subject = encodeURIComponent(`New Gym Inquiry From ${name}`);
      const body = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`);
      window.location.href = `mailto:${safeReceiver}?subject=${subject}&body=${body}`;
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

    setIsSubmitting(true);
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
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to send message');
      }

      setForm({ name: '', email: '', message: '' });
      setContactErrors({});
      setTouched({ name: false, email: false, message: false });
      setAttempted(false);
      setContactNotice('');
      setCooldownUntil(Date.now() + SUBMIT_COOLDOWN_MS);
      toast.success('Thanks! Your message has been sent.');
    } catch (err) {
      console.error('Contact submit error', err);
      const opened = triggerMailFallback();
      if (opened) {
        setContactNotice('The form service is unavailable, so your email app is ready as a fallback.');
        toast('Form service unavailable. Opened your email app instead.');
      } else {
        setContactNotice('Could not send your message right now. Please try again or email us directly.');
        toast.error('Failed to send message. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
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
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="contact-name" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                  Name
                </label>
                {form.name.length >= FIELD_LIMITS.name.max * 0.8 ? (
                  <span className="tabular-nums text-[11px] text-zinc-500">
                    {form.name.length} / {FIELD_LIMITS.name.max}
                  </span>
                ) : null}
              </div>
              <input
                id="contact-name"
                ref={nameRef}
                type="text"
                maxLength={FIELD_LIMITS.name.max}
                autoComplete="name"
                value={form.name}
                onChange={(e) => handleChange('name', stripControlChars(e.target.value).slice(0, FIELD_LIMITS.name.max))}
                onBlur={(e) => {
                  setTouched((prev) => ({ ...prev, name: true }));
                  const err = validateField('name', e.currentTarget.value);
                  setContactErrors((prev) => ({ ...prev, name: err }));
                }}
                aria-invalid={Boolean(contactErrors.name)}
                aria-describedby={contactErrors.name ? 'contact-name-error' : undefined}
                className={`w-full rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20${contactErrors.name ? ' border-red-500/70 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                placeholder="Your full name"
                required
              />
              {contactErrors.name && (touched.name || attempted) ? (
                <p id="contact-name-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {contactErrors.name}
                </p>
              ) : null}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="contact-email" className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                  Email
                </label>
                {form.email.length >= FIELD_LIMITS.email.max * 0.8 ? (
                  <span className="tabular-nums text-[11px] text-zinc-500">
                    {form.email.length} / {FIELD_LIMITS.email.max}
                  </span>
                ) : null}
              </div>
              <input
                id="contact-email"
                ref={emailRef}
                type="email"
                maxLength={FIELD_LIMITS.email.max}
                autoComplete="email"
                inputMode="email"
                value={form.email}
                onChange={(e) => handleChange('email', stripControlChars(e.target.value).replace(/\s/g, '').slice(0, FIELD_LIMITS.email.max))}
                onBlur={(e) => {
                  setTouched((prev) => ({ ...prev, email: true }));
                  const err = validateField('email', e.currentTarget.value);
                  setContactErrors((prev) => ({ ...prev, email: err }));
                }}
                aria-invalid={Boolean(contactErrors.email)}
                aria-describedby={contactErrors.email ? 'contact-email-error' : undefined}
                className={`w-full rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20${contactErrors.email ? ' border-red-500/70 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                placeholder="name@company.com"
                required
              />
              {contactErrors.email && (touched.email || attempted) ? (
                <p id="contact-email-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {contactErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="contact-message" className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-300">
                Message
              </label>
              <textarea
                id="contact-message"
                ref={messageRef}
                value={form.message}
                maxLength={FIELD_LIMITS.message.max}
                onChange={(e) => handleChange('message', stripControlChars(e.target.value, { allowNewlines: true }).slice(0, FIELD_LIMITS.message.max))}
                onBlur={(e) => {
                  setTouched((prev) => ({ ...prev, message: true }));
                  const err = validateField('message', e.currentTarget.value);
                  setContactErrors((prev) => ({ ...prev, message: err }));
                }}
                aria-invalid={Boolean(contactErrors.message)}
                aria-describedby={contactErrors.message ? 'contact-message-error' : undefined}
                className={`min-h-28 w-full resize-none rounded-xl border border-white/12 bg-[#0f0f15] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-zinc-500 focus:border-red-500/70 focus:ring-2 focus:ring-red-500/20${contactErrors.message ? ' border-red-500/70 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                placeholder="Tell us what you need help with"
                required
              />
              <div className="mt-1.5 flex justify-end">
                <span
                  className={`tabular-nums text-xs ${form.message.length === FIELD_LIMITS.message.max ? 'text-red-400' : form.message.length >= FIELD_LIMITS.message.max * 0.9 ? 'text-amber-400' : 'text-zinc-500'}`}
                >
                  {form.message.length} / {FIELD_LIMITS.message.max}
                </span>
              </div>
              {contactErrors.message && (touched.message || attempted) ? (
                <p id="contact-message-error" role="alert" className="mt-1.5 text-xs text-red-400">
                  {contactErrors.message}
                </p>
              ) : null}
            </div>

            <input
              ref={honeypotRef}
              type="text"
              name="website"
              defaultValue=""
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="sr-only"
            />

            <button
              type="submit"
              disabled={isSubmitting || coolingDown}
              className="group inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-red-600/25 transition-colors hover:bg-red-500 disabled:opacity-60"
            >
              {isSubmitting ? 'Sending...' : 'Send Message'}
              {isSubmitting ? (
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
