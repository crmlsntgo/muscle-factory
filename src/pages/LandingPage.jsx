import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { motion } from 'motion/react';
import { ArrowUpRight, RotateCcw, Search, X } from 'lucide-react';
import {
  FaArrowRight,
  FaCheckCircle,
  FaEnvelope,
  FaFacebookF,
  FaInstagram,
  FaLinkedinIn,
  FaPhoneAlt,
  FaQuoteLeft,
  FaRegClock,
  FaStar,
} from 'react-icons/fa';
import { FaTiktok } from 'react-icons/fa6';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import { ScrollProgress } from '../components/ui/scroll-progress';
import {
  ScrollVelocityContainer,
  ScrollVelocityRow,
} from '../components/ui/scroll-based-velocity';
import PlatformShowcase from '../components/Marketing/PlatformShowcase';
import FeatureCarousel from '../components/Marketing/FeatureCarousel';
import { gymLocations } from '../utils/gymLocations';
import { validateEmail } from '../utils/validators';
import landingLogo from '../../landinglogo.png';

const GymMap = lazy(() => import('../components/Marketing/GymMap'));

const navLinks = [
  { href: '#locations', label: 'Locations' },
  { href: '#membership', label: 'Membership' },
  { href: '#about', label: 'About Us' },
  { href: '#reviews', label: 'Reviews' },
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

const testimonials = [
  {
    quote:
      'The dashboard made weekly check-ins effortless. I finally understand my calorie targets and my progress trend every month.',
    name: 'Alyssa D.',
    role: 'Member, 8 months',
  },
  {
    quote:
      'As a coach, I can manage multiple clients with clarity. The insights help me make better adjustments faster.',
    name: 'Coach Miguel R.',
    role: 'Strength Coach',
  },
  {
    quote:
      'Our team consistency improved dramatically after switching to this platform. It keeps everyone aligned and accountable.',
    name: 'Janelle P.',
    role: 'Operations Lead',
  },
  {
    quote:
      'I used to guess my nutrition targets. Now every metric is clear, and I can adjust fast without losing momentum.',
    name: 'Rico M.',
    role: 'Member, 5 months',
  },
  {
    quote:
      'The system gave our coaches one shared view of progress. We spend less time on admin and more time coaching.',
    name: 'Coach Nina S.',
    role: 'Head Coach',
  },
  {
    quote:
      'From onboarding to weekly tracking, the experience is clean and reliable. It keeps our members engaged.',
    name: 'Mark T.',
    role: 'Gym Manager',
  },
  {
    quote:
      'The reminders and progress visuals helped me stay accountable. I hit my first major body-composition milestone this year.',
    name: 'Patricia L.',
    role: 'Member, 1 year',
  },
];

const CONTACT_FORM_ENDPOINT = (import.meta.env.VITE_CONTACT_FORM_ENDPOINT || '').trim();
const CONTACT_RECEIVER_EMAIL = (import.meta.env.VITE_CONTACT_RECEIVER_EMAIL || '').trim();

export default function LandingPage() {
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [contactErrors, setContactErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [contactNotice, setContactNotice] = useState('');
  const [gymQuery, setGymQuery] = useState('');
  const [selectedGymId, setSelectedGymId] = useState('');
  const [visibleSections, setVisibleSections] = useState({
    locations: false,
    membership: false,
    about: false,
    reviews: false,
    contact: false,
  });
  const [membershipStage, setMembershipStage] = useState(0);
  const [testimonialIndex, setTestimonialIndex] = useState(0);
  const [testimonialPaused, setTestimonialPaused] = useState(false);
  const [draggingTestimonials, setDraggingTestimonials] = useState(false);
  const [testimonialDragOffset, setTestimonialDragOffset] = useState(0);
  const [visibleTestimonialsCount, setVisibleTestimonialsCount] = useState(3);
  const testimonialDragStartRef = useRef(0);
  const sectionRefs = useRef({});
  const branchRefs = useRef({});

  const maxCarouselIndex = Math.max(testimonials.length - visibleTestimonialsCount, 0);

  const filteredGyms = useMemo(() => {
    const term = gymQuery.trim().toLowerCase();
    if (!term) return gymLocations;

    return gymLocations.filter((gym) => {
      const name = gym.name.toLowerCase();
      const address = gym.address.toLowerCase();
      return name.includes(term) || address.includes(term);
    });
  }, [gymQuery]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;

          const key = entry.target.dataset.reveal;
          if (!key) return;

          setVisibleSections((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
          observer.unobserve(entry.target);
        });
      },
      {
        threshold: 0.2,
        rootMargin: '0px 0px -8% 0px',
      }
    );

    Object.values(sectionRefs.current).forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visibleSections.membership) return;

    const stageOne = setTimeout(() => setMembershipStage(1), 760);
    const stageTwo = setTimeout(() => setMembershipStage(2), 1360);

    return () => {
      clearTimeout(stageOne);
      clearTimeout(stageTwo);
    };
  }, [visibleSections.membership]);

  useEffect(() => {
    if (draggingTestimonials || testimonials.length <= 1 || testimonialPaused) return;

    if (maxCarouselIndex <= 0) return;

    const interval = setInterval(() => {
      setTestimonialIndex((prev) => (prev >= maxCarouselIndex ? 0 : prev + 1));
    }, 5000);

    return () => clearInterval(interval);
  }, [draggingTestimonials, maxCarouselIndex, testimonialPaused]);

  useEffect(() => {
    const updateVisibleCount = () => {
      if (window.innerWidth < 768) {
        setVisibleTestimonialsCount(1);
      } else if (window.innerWidth < 1280) {
        setVisibleTestimonialsCount(2);
      } else {
        setVisibleTestimonialsCount(3);
      }
    };

    updateVisibleCount();
    window.addEventListener('resize', updateVisibleCount);

    return () => window.removeEventListener('resize', updateVisibleCount);
  }, []);

  useEffect(() => {
    if (testimonialIndex > maxCarouselIndex) {
      setTestimonialIndex(maxCarouselIndex);
    }
  }, [testimonialIndex, maxCarouselIndex]);

  useEffect(() => {
    if (!selectedGymId) return;

    const node = branchRefs.current[selectedGymId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedGymId]);

  const selectedGym =
    gymLocations.find((gym) => gym.id === selectedGymId) || null;

  const visibleMapGyms = filteredGyms;

  const defaultMapCenter = useMemo(() => {
    if (!gymLocations.length) return [14.5995, 120.9842];

    const total = gymLocations.reduce(
      (acc, gym) => ({ lat: acc.lat + gym.lat, lng: acc.lng + gym.lng }),
      { lat: 0, lng: 0 }
    );

    return [total.lat / gymLocations.length, total.lng / gymLocations.length];
  }, []);

  const mapCenter = selectedGym ? [selectedGym.lat, selectedGym.lng] : defaultMapCenter;
  const mapZoom = selectedGym ? 16 : 12;

  const setSectionRef = (key) => (node) => {
    sectionRefs.current[key] = node;
  };

  const revealClass = (key) =>
    visibleSections[key]
      ? 'opacity-100 translate-y-0'
      : 'opacity-0 translate-y-8';

  const revealStyle = (key, delay = 0) => ({
    transitionProperty: 'opacity, transform',
    transitionDuration: '720ms',
    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
    transitionDelay: visibleSections[key] ? `${delay}ms` : '0ms',
  });

  const goToNextTestimonial = () => {
    setTestimonialIndex((prev) => (prev >= maxCarouselIndex ? 0 : prev + 1));
  };

  const goToPreviousTestimonial = () => {
    setTestimonialIndex((prev) => (prev <= 0 ? maxCarouselIndex : prev - 1));
  };

  const handleTestimonialPointerDown = (event) => {
    testimonialDragStartRef.current = event.clientX;
    setDraggingTestimonials(true);
    setTestimonialDragOffset(0);

    if (event.currentTarget.setPointerCapture) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handleTestimonialPointerMove = (event) => {
    if (!draggingTestimonials) return;

    const delta = event.clientX - testimonialDragStartRef.current;
    setTestimonialDragOffset(Math.max(-180, Math.min(180, delta)));
  };

  const handleTestimonialPointerEnd = () => {
    if (!draggingTestimonials) return;

    const threshold = 80;
    if (testimonialDragOffset <= -threshold) {
      goToNextTestimonial();
    } else if (testimonialDragOffset >= threshold) {
      goToPreviousTestimonial();
    }

    setDraggingTestimonials(false);
    setTestimonialDragOffset(0);
  };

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
      const body = encodeURIComponent(
        `Name: ${name}\nEmail: ${email}\n\nMessage:\n${message}`
      );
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

  const starterPlan = plans.find((plan) => plan.name === 'Starter') || plans[0];
  const performancePlan = plans.find((plan) => plan.featured) || plans[1] || plans[0];
  const elitePlan = plans.find((plan) => plan.name === 'Elite') || plans[plans.length - 1];

  const renderPlanCard = (plan, extraClass = '') => (
    <article
      key={`${plan.name}-${extraClass}`}
      className={`flex h-full flex-col rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${
        plan.featured
          ? 'border-red-400 bg-gradient-to-b from-red-50 to-white shadow-lg shadow-red-100/70'
          : 'border-slate-200 bg-white'
      } ${extraClass}`}
    >
      {plan.featured && (
        <p className="mb-4 inline-flex w-fit rounded-full bg-red-700 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-white">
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
      <div className="mt-auto pt-7">
        <Link
          to="/register"
          className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-all ${
            plan.featured
              ? 'bg-red-700 text-white hover:bg-red-800'
              : 'border border-slate-300 text-slate-700 hover:border-red-400 hover:text-red-700'
          }`}
        >
          Get started
          <FaArrowRight className="text-[10px]" />
        </Link>
      </div>
    </article>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <MarketingNavbar hideOnScroll />
      <ScrollProgress className="pointer-events-none fixed inset-x-0 top-0 z-[1400] h-[2px] bg-linear-to-r from-red-700 via-red-500 to-red-400 shadow-[0_0_10px_rgba(239,68,68,0.55)]" />

      {/* Full-bleed hero section: edge-to-edge beneath navbar, zero top gap */}
      <section className="relative w-full h-[calc(100vh-80px)] min-h-[560px] max-h-[760px] mt-20 md:mt-24 overflow-hidden bg-black flex items-center">
        <img
          src="/hero-training.png"
          alt="Athlete training"
          className="absolute inset-0 w-full h-full object-cover object-[65%_top] md:object-contain md:object-right pointer-events-none select-none"
        />
        <div className="absolute inset-0 bg-black/55 md:bg-transparent md:bg-gradient-to-r md:from-black md:via-black/50 md:to-transparent"></div>
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent"></div>

        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 lg:px-8">
          <div className="max-w-lg">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.2em] uppercase text-red-400 mb-3">
              <span className="w-1 h-1 rounded-full bg-red-500"></span>
              PRECISION TRAINING PLATFORM
            </p>

            <h1 className="mt-0 text-3xl sm:text-4xl lg:text-[2.75rem] font-extrabold tracking-tight leading-[1.12]">
              <span className="text-slate-100">Build Stronger Habits.</span>
              <span className="block mt-2 text-red-500">Measure every win with precision.</span>
            </h1>

            <p className="mt-4 text-sm sm:text-base text-slate-300 leading-relaxed max-w-md">
              Muscle Factory helps coaches and members manage nutrition targets, monitor performance trends,
              and stay consistent with clear data-driven insights.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a
                href="#membership"
                className="inline-flex items-center gap-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-semibold px-5 py-2.5 transition"
              >
                View Memberships
                <FaArrowRight className="text-xs" />
              </a>
              <Link
                to="/register"
                className="inline-flex items-center rounded-full border border-white/25 hover:border-white/50 hover:bg-white/10 text-white text-sm font-semibold px-5 py-2.5 rounded-full backdrop-blur-sm transition"
              >
                Start Free Account
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label="Platform capabilities"
        className="relative w-full select-none overflow-x-clip border-y border-white/[0.08] bg-[#060608] py-7 sm:py-9"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-20 bg-gradient-to-r from-[#060608] via-[#060608]/85 to-transparent sm:w-32"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-20 bg-gradient-to-l from-[#060608] via-[#060608]/85 to-transparent sm:w-32"
        />

        <ScrollVelocityContainer className="relative">
          <ScrollVelocityRow baseVelocity={2} direction={1} scrollReactivity={false}>
            <span className="flex items-center gap-5 pr-5 text-2xl font-black uppercase tracking-tight text-zinc-100 sm:gap-8 sm:pr-8 sm:text-3xl lg:text-4xl">
              <span>Calorie Precision</span>
              <span className="text-red-500" aria-hidden="true">/</span>
              <span>Macro Targets</span>
              <span className="text-red-500" aria-hidden="true">/</span>
              <span>Attendance Streaks</span>
              <span className="text-red-500" aria-hidden="true">/</span>
              <span>Coach Sync</span>
              <span className="text-red-500" aria-hidden="true">/</span>
            </span>
          </ScrollVelocityRow>

          <div className="mt-3 sm:mt-4">
            <ScrollVelocityRow baseVelocity={2} direction={-1} scrollReactivity={false}>
              <span className="flex items-center gap-5 pr-5 text-2xl font-black uppercase tracking-tight text-zinc-500 sm:gap-8 sm:pr-8 sm:text-3xl lg:text-4xl">
                <span>6 Metro Manila Branches</span>
                <span className="text-red-500/70" aria-hidden="true">/</span>
                <span>Real-Time Logging</span>
                <span className="text-red-500/70" aria-hidden="true">/</span>
                <span>Progress Analytics</span>
                <span className="text-red-500/70" aria-hidden="true">/</span>
                <span>Built for Consistency</span>
                <span className="text-red-500/70" aria-hidden="true">/</span>
              </span>
            </ScrollVelocityRow>
          </div>
        </ScrollVelocityContainer>
      </section>

      <section
        aria-label="Interactive platform preview"
        className="relative w-full overflow-x-clip bg-slate-50"
      >
        <PlatformShowcase />
      </section>

      <FeatureCarousel />

      <section
        id="locations"
        data-reveal="locations"
        ref={setSectionRef('locations')}
        className="w-full scroll-mt-28 bg-slate-50"
      >
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-7xl px-4 pt-8 sm:px-6 lg:px-8 lg:pt-12"
        >
          <div className="relative overflow-hidden rounded-[2rem] border border-zinc-800/80 bg-[#060608] shadow-[0_32px_90px_-30px_rgba(15,23,42,0.45)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 right-[-6%] h-[460px] w-[460px] rounded-full bg-red-600/[0.12] blur-[140px]"
            />

            <div className="relative border-b border-white/[0.08] px-6 pb-8 pt-10 sm:px-8 lg:px-10 lg:pb-10 lg:pt-12">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-3xl">
                  <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-400">
                    <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:animate-none" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
                    </span>
                    LOCATIONS
                  </p>
                  <h2 className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight text-white sm:text-4xl lg:text-[2.65rem] lg:text-balance">
                    Find Your <span className="text-red-500">Muscle Factory</span> Gym
                  </h2>
                  <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-base">
                    Explore every branch, select a location, and jump straight to its exact spot on the map.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
                  <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-300">
                    {filteredGyms.length} / {gymLocations.length} Branches
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setGymQuery('');
                      setSelectedGymId('');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-200 transition-colors duration-200 hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Reset Map
                  </button>
                </div>
              </div>
            </div>

            <div className="grid w-full grid-cols-1 lg:h-[620px] lg:grid-cols-[400px_1fr] xl:grid-cols-[430px_1fr]">
              <div className="flex min-h-[340px] max-h-[460px] flex-col overflow-hidden border-b border-white/[0.08] bg-[#09090d]/95 backdrop-blur-xl lg:max-h-none lg:border-b-0 lg:border-r">
                <div className="border-b border-white/[0.06] p-4">
                  <label htmlFor="gym-search" className="sr-only">
                    Search branches by name or address
                  </label>
                  <div className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 focus-within:border-red-500/60 focus-within:ring-2 focus-within:ring-red-500/20">
                    <Search className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                    <input
                      id="gym-search"
                      type="text"
                      value={gymQuery}
                      onChange={(e) => setGymQuery(e.target.value)}
                      placeholder="Search by branch name or address"
                      className="w-full bg-transparent py-3 text-base text-white outline-none placeholder:text-zinc-500"
                    />
                    {gymQuery ? (
                      <button
                        type="button"
                        onClick={() => setGymQuery('')}
                        aria-label="Clear search"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors duration-200 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="relative min-h-0 flex-1">
                  {filteredGyms.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                      <p className="text-sm font-medium text-zinc-300">
                        No branches match &ldquo;{gymQuery.trim()}&rdquo;.
                      </p>
                      <p className="text-xs text-zinc-500">Try a different name, street, or city.</p>
                      <button
                        type="button"
                        onClick={() => setGymQuery('')}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors duration-200 hover:bg-white/10"
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    <ul
                      aria-label="Gym branches"
                      className="locations-scroll h-full space-y-2 overflow-y-auto px-3 pb-12 pt-3"
                    >
                      {filteredGyms.map((gym) => {
                        const active = gym.id === selectedGymId;
                        return (
                          <li key={gym.id}>
                            <button
                              type="button"
                              ref={(node) => {
                                if (node) branchRefs.current[gym.id] = node;
                                else delete branchRefs.current[gym.id];
                              }}
                              onClick={() => setSelectedGymId(gym.id)}
                              aria-pressed={active}
                              className={`group relative flex w-full cursor-pointer items-center gap-3.5 rounded-xl border p-3 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 ${
                                active
                                  ? 'border-transparent bg-white/[0.02]'
                                  : 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.055]'
                              }`}
                            >
                              {active ? (
                                <>
                                  <motion.span
                                    layoutId="activeBranchWash"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 rounded-xl border border-red-500/40 bg-red-500/[0.09]"
                                  />
                                  <motion.span
                                    layoutId="activeBranchBar"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute left-1 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full bg-red-500"
                                  />
                                </>
                              ) : null}

                              <img
                                src={gym.image}
                                alt=""
                                loading="lazy"
                                className="w-16 h-16 rounded-lg object-cover border border-white/10 shrink-0 group-hover:scale-105 transition-transform duration-300"
                              />

                              <span className="relative min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-white">
                                  {gym.name}
                                </span>
                                <span className="mt-1 block line-clamp-1 text-xs text-zinc-400">
                                  {gym.address.trim()}
                                </span>
                              </span>

                              <ArrowUpRight
                                aria-hidden="true"
                                className={`relative h-4 w-4 shrink-0 transition-colors duration-200 ${
                                  active ? 'text-red-400' : 'text-zinc-500 group-hover:text-zinc-200'
                                }`}
                              />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#09090d] to-transparent"
                  />
                </div>
              </div>

              <div className="relative h-[400px] w-full min-w-0 sm:h-[460px] lg:h-full">
                <Suspense
                  fallback={
                    <div className="grid h-full w-full place-items-center bg-[#09090d]">
                      <div className="flex flex-col items-center gap-3 text-zinc-500">
                        <span
                          aria-hidden="true"
                          className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-red-500 motion-reduce:animate-none"
                        />
                        <span className="text-xs font-medium uppercase tracking-[0.18em]">
                          Loading map
                        </span>
                      </div>
                    </div>
                  }
                >
                  <GymMap
                    center={mapCenter}
                    zoom={mapZoom}
                    selectedGym={selectedGym}
                    visibleGyms={visibleMapGyms}
                    onSelectGym={setSelectedGymId}
                    onClearSelection={() => setSelectedGymId('')}
                  />
                </Suspense>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      <main className="relative mx-auto max-w-7xl px-4 pb-14 pt-16 sm:px-6 lg:px-8 lg:pb-20 lg:pt-24 space-y-24">
        <section
          id="membership"
          data-reveal="membership"
          ref={setSectionRef('membership')}
          style={revealStyle('membership')}
          className={`space-y-8 scroll-mt-28 transition-all transform-gpu ${revealClass('membership')}`}
        >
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

          <div className="hidden lg:grid lg:grid-cols-3 gap-6 items-stretch">
            <div
              className={`relative h-full transition-all duration-700 ease-out ${
                membershipStage >= 2
                  ? 'opacity-100 translate-x-0 scale-100 z-30'
                  : 'opacity-0 translate-x-[112%] scale-90 z-10'
              }`}
            >
              {renderPlanCard(starterPlan)}
            </div>

            <div
              className={`relative h-full transition-all duration-700 ease-out ${
                membershipStage >= 1
                  ? 'opacity-100 scale-100 translate-y-0 z-30'
                  : 'opacity-0 scale-75 translate-y-8 z-20'
              }`}
            >
              {renderPlanCard(performancePlan)}
            </div>

            <div
              className={`relative h-full transition-all duration-700 ease-out ${
                membershipStage >= 2
                  ? 'opacity-100 translate-x-0 scale-100 z-30'
                  : 'opacity-0 -translate-x-[112%] scale-90 z-10'
              }`}
            >
              {renderPlanCard(elitePlan)}
            </div>
          </div>

          <div className="grid gap-6 lg:hidden">
            {[starterPlan, performancePlan, elitePlan].map((plan, index) => (
              <div
                key={`${plan.name}-mobile`}
                className={`transition-all duration-500 ease-out ${
                  visibleSections.membership ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
                }`}
                style={{ transitionDelay: visibleSections.membership ? `${220 + index * 140}ms` : '0ms' }}
              >
                {renderPlanCard(plan)}
              </div>
            ))}
          </div>
        </section>

        <section
          id="about"
          data-reveal="about"
          ref={setSectionRef('about')}
          style={revealStyle('about')}
          className={`scroll-mt-28 grid gap-8 lg:grid-cols-[1fr_1fr] items-stretch transition-all transform-gpu ${revealClass('about')}`}
        >
          <div
            className={`rounded-3xl border border-slate-200 bg-white p-7 shadow-lg shadow-slate-200/70 transition-all duration-700 ease-out ${
              visibleSections.about ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-10'
            }`}
          >
            <p className="text-sm font-semibold uppercase tracking-widest text-red-700">About Us</p>
            <h2 className="mt-2 text-3xl font-bold text-slate-900">A Coaching-First Platform That Scales</h2>
            <p className="mt-4 text-slate-600 leading-relaxed">
              We designed Muscle Factory to help coaches manage multiple clients with precision while giving each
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

          <div
            className={`rounded-3xl bg-slate-900 p-7 text-slate-100 shadow-xl shadow-slate-300/30 transition-all duration-700 ease-out ${
              visibleSections.about ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-10'
            }`}
            style={{ transitionDelay: visibleSections.about ? '760ms' : '0ms' }}
          >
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

        <section
          id="reviews"
          data-reveal="reviews"
          ref={setSectionRef('reviews')}
          style={revealStyle('reviews')}
          className={`scroll-mt-28 rounded-3xl border border-slate-200 bg-gradient-to-b from-white to-rose-50/40 p-7 shadow-lg shadow-slate-200/70 transition-all transform-gpu ${revealClass('reviews')}`}
        >
          <div className="space-y-7">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-sm font-semibold uppercase tracking-widest text-red-700">Reviews</p>
                <h2 className="mt-2 text-3xl font-bold text-slate-900">What Members And Coaches Say</h2>
                <p className="mt-2 max-w-2xl text-slate-600">
                  Real feedback from users who rely on Muscle Factory daily for coaching decisions and progress tracking.
                </p>
              </div>

            </div>

            <div className="space-y-4">
              <div
                className="overflow-hidden select-none"
                onPointerDown={handleTestimonialPointerDown}
                onPointerMove={handleTestimonialPointerMove}
                onPointerUp={handleTestimonialPointerEnd}
                onPointerCancel={handleTestimonialPointerEnd}
                onMouseEnter={() => setTestimonialPaused(true)}
                onMouseLeave={() => setTestimonialPaused(false)}
                onFocusCapture={() => setTestimonialPaused(true)}
                onBlurCapture={() => setTestimonialPaused(false)}
                style={{ touchAction: 'pan-y', userSelect: 'none', WebkitUserSelect: 'none', MozUserSelect: 'none' }}
              >
                <div
                  className={`flex ${draggingTestimonials ? '' : 'transition-transform duration-500 ease-out'}`}
                  style={{
                    transform: `translateX(calc(${-testimonialIndex * (100 / visibleTestimonialsCount)}% + ${testimonialDragOffset}px))`,
                  }}
                >
                  {testimonials.map((testimonial) => (
                    <article
                      key={testimonial.name}
                      className="p-2 md:p-3"
                      style={{
                        width: `${100 / visibleTestimonialsCount}%`,
                        flex: `0 0 ${100 / visibleTestimonialsCount}%`,
                      }}
                    >
                      <div className="h-full rounded-2xl border border-slate-200 bg-white p-5 md:p-6 shadow-sm shadow-slate-200/60">
                        <div className="mb-3 flex items-center justify-between">
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-red-100 text-red-700">
                            <FaQuoteLeft size={14} />
                          </span>
                          <div className="inline-flex items-center gap-1 text-red-600">
                            {[...Array(5)].map((_, idx) => (
                              <FaStar key={`${testimonial.name}-${idx}`} size={12} />
                            ))}
                          </div>
                        </div>

                        <p className="text-sm leading-relaxed text-slate-700 md:text-base">"{testimonial.quote}"</p>

                        <div className="mt-5 border-t border-slate-100 pt-3">
                          <p className="text-sm font-semibold text-slate-900">{testimonial.name}</p>
                          <p className="text-xs text-slate-500">{testimonial.role}</p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-center gap-2">
                {Array.from({ length: maxCarouselIndex + 1 }, (_, index) => (
                  <button
                    key={`testimonial-step-${index}`}
                    type="button"
                    onClick={() => setTestimonialIndex(index)}
                    className={`h-2.5 rounded-full transition-all duration-300 ${
                      index === testimonialIndex ? 'w-6 bg-red-700' : 'w-2.5 bg-red-200 hover:bg-red-300'
                    }`}
                    aria-label={`View testimonial group ${index + 1}`}
                    aria-current={index === testimonialIndex ? 'true' : undefined}
                  />
                ))}
              </div>

              <p className="text-center text-xs uppercase tracking-widest text-slate-500">
                Swipe or drag to browse reviews
              </p>
            </div>
          </div>
        </section>

        <section
          id="contact"
          data-reveal="contact"
          ref={setSectionRef('contact')}
          style={revealStyle('contact')}
          className={`scroll-mt-28 rounded-3xl border border-slate-200 bg-white p-7 shadow-lg shadow-slate-200/70 transition-all transform-gpu ${revealClass('contact')}`}
        >
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div>
              <p className="text-sm font-semibold uppercase tracking-widest text-red-700">Contact</p>
              <h2 className="mt-2 text-3xl font-bold text-slate-900">Talk To Our Team</h2>
              <p className="mt-3 text-slate-600">
                Want a guided walkthrough for your gym or coaching team? Send a message and we will get back to you.
              </p>
              <div className="mt-6 space-y-3 text-sm text-slate-700">
                <p className="inline-flex items-center gap-2">
                  <FaEnvelope className="text-red-600" /> support@musclefactory.com
                </p> <br></br>
                <p className="inline-flex items-center gap-2">
                  <FaPhoneAlt className="text-red-600" /> +63 999 123 4567
                </p> <br></br>
                <p className="inline-flex items-center gap-2">
                  <FaRegClock className="text-red-600" /> Mon-Sat, 8:00 AM - 10:00 PM
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="mb-1 block text-sm font-medium text-slate-700">Name</label>
                <input
                  id="contact-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  aria-invalid={Boolean(contactErrors.name)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="Your full name"
                  required
                />
                {contactErrors.name && <p className="mt-1 text-sm text-red-600">{contactErrors.name}</p>}
              </div>

              <div>
                <label htmlFor="contact-email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
                <input
                  id="contact-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  aria-invalid={Boolean(contactErrors.email)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="name@company.com"
                  required
                />
                {contactErrors.email && <p className="mt-1 text-sm text-red-600">{contactErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="contact-message" className="mb-1 block text-sm font-medium text-slate-700">Message</label>
                <textarea
                  id="contact-message"
                  value={form.message}
                  onChange={(e) => handleChange('message', e.target.value)}
                  aria-invalid={Boolean(contactErrors.message)}
                  className="min-h-28 w-full rounded-xl border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
                  placeholder="Tell us what you need help with"
                  required
                />
                {contactErrors.message && <p className="mt-1 text-sm text-red-600">{contactErrors.message}</p>}
              </div>

              <button
                type="submit"
                disabled={sending}
                className="inline-flex items-center gap-2 rounded-full bg-red-700 px-6 py-3 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:bg-red-800 disabled:opacity-70"
              >
                {sending ? 'Sending...' : 'Send Message'}
                <FaArrowRight className="text-xs" />
              </button>
              {contactNotice && <p className="text-sm text-slate-600" role="status">{contactNotice}</p>}
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 text-slate-200">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-4">
              <img src={landingLogo} alt="Muscle Factory" className="h-12 w-auto" />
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
                  <FaEnvelope className="text-red-400" /> support@musclefactory.com
                </li>
                <li className="inline-flex items-center gap-2">
                  <FaPhoneAlt className="text-red-400" /> +63 999 123 4567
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

          <div className="mt-10 flex flex-col gap-3 border-t border-slate-800 pt-6 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Muscle Factory. All rights reserved.</p>
            <div className="flex items-center gap-4">
              <a href="#contact" className="transition-colors duration-300 hover:text-red-300">Support</a>
              <a href="/legal/terms-and-privacy" className="transition-colors duration-300 hover:text-red-300">Privacy</a>
              <a href="/legal/terms-and-privacy" className="transition-colors duration-300 hover:text-red-300">Terms</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
