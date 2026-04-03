import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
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
import { gymLocations } from '../utils/gymLocations';
import landingLogo from '../../landinglogo.png';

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

const heroRotatingLines = [
  'Track progress with confidence.',
  'Measure every win with precision.',
  'Stay consistent with clear insights.',
  'Turn daily effort into visible results.',
  'Train smarter with data you trust.',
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

function MapCenterUpdater({ lat, lng }) {
  const map = useMap();

  useEffect(() => {
    map.setView([lat, lng], 16, { animate: true });
  }, [lat, lng, map]);

  return null;
}

export default function LandingPage() {
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [sending, setSending] = useState(false);
  const [gymQuery, setGymQuery] = useState('');
  const [selectedGymId, setSelectedGymId] = useState('');
  const [heroVisible, setHeroVisible] = useState(false);
  const [visibleSections, setVisibleSections] = useState({
    locations: false,
    membership: false,
    about: false,
    reviews: false,
    contact: false,
  });
  const [membershipStage, setMembershipStage] = useState(0);
  const [heroLineIndex, setHeroLineIndex] = useState(0);
  const [retentionValue, setRetentionValue] = useState(0);
  const [goalHitValue, setGoalHitValue] = useState(0);
  const [consistencyValue, setConsistencyValue] = useState(0);
  const [testimonialIndex, setTestimonialIndex] = useState(0);
  const [draggingTestimonials, setDraggingTestimonials] = useState(false);
  const [testimonialDragOffset, setTestimonialDragOffset] = useState(0);
  const [visibleTestimonialsCount, setVisibleTestimonialsCount] = useState(3);
  const testimonialDragStartRef = useRef(0);
  const countTimersRef = useRef([]);
  const sectionRefs = useRef({});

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
    const timer = setTimeout(() => setHeroVisible(true), 60);
    return () => clearTimeout(timer);
  }, []);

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
    const interval = setInterval(() => {
      setHeroLineIndex((prev) => (prev + 1) % heroRotatingLines.length);
    }, 3800);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const runStep = (target, durationMs, decimals, setter) =>
      new Promise((resolve) => {
        const tick = 20;
        const steps = Math.max(1, Math.round(durationMs / tick));
        let currentStep = 0;

        const timer = setInterval(() => {
          currentStep += 1;
          const progress = Math.min(currentStep / steps, 1);
          const value = Number((target * progress).toFixed(decimals));
          setter(value);

          if (progress >= 1) {
            clearInterval(timer);
            resolve();
          }
        }, tick);

        countTimersRef.current.push(timer);
      });

    let cancelled = false;

    const runLadderSequence = async () => {
      setRetentionValue(0);
      setGoalHitValue(0);
      setConsistencyValue(0);

      await runStep(92, 900, 0, (value) => !cancelled && setRetentionValue(value));
      await runStep(4.8, 900, 1, (value) => !cancelled && setGoalHitValue(value));
      await runStep(18, 900, 0, (value) => !cancelled && setConsistencyValue(value));
    };

    runLadderSequence();

    return () => {
      cancelled = true;
      countTimersRef.current.forEach((timer) => clearInterval(timer));
      countTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (draggingTestimonials || testimonials.length <= 1) return;

    if (maxCarouselIndex <= 0) return;

    const interval = setInterval(() => {
      setTestimonialIndex((prev) => (prev >= maxCarouselIndex ? 0 : prev + 1));
    }, 5000);

    return () => clearInterval(interval);
  }, [draggingTestimonials, maxCarouselIndex]);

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

  const selectedGym =
    gymLocations.find((gym) => gym.id === selectedGymId) || null;

  const visibleMapGyms = filteredGyms.length ? filteredGyms : gymLocations;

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

  const starterPlan = plans.find((plan) => plan.name === 'Starter') || plans[0];
  const performancePlan = plans.find((plan) => plan.featured) || plans[1] || plans[0];
  const elitePlan = plans.find((plan) => plan.name === 'Elite') || plans[plans.length - 1];

  const renderPlanCard = (plan, extraClass = '') => (
    <article
      key={`${plan.name}-${extraClass}`}
      className={`rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg ${
        plan.featured
          ? 'border-red-400 bg-gradient-to-b from-red-50 to-white shadow-lg shadow-red-100/70'
          : 'border-slate-200 bg-white'
      } ${extraClass}`}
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
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-28 h-80 w-80 rounded-full bg-red-300/20 blur-3xl" />
        <div className="absolute top-24 right-8 h-72 w-72 rounded-full bg-rose-300/20 blur-3xl" />
      </div>

      <MarketingNavbar hideOnScroll />

      <main className="relative mx-auto max-w-7xl px-4 pt-40 pb-14 sm:px-6 lg:px-8 lg:pt-44 lg:pb-20 space-y-24">
        <section
          className={`grid gap-12 lg:grid-cols-[1.1fr_0.9fr] items-center transition-all duration-700 ease-out transform-gpu ${
            heroVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-10'
          }`}
        >
          <div className="space-y-7">
            <p className="inline-flex items-center rounded-full bg-red-100 px-4 py-1 text-xs font-semibold uppercase tracking-widest text-red-700">
              Precision Training Platform
            </p>
            <h1 className="text-4xl font-black leading-tight text-slate-900 sm:text-5xl">
              Build Stronger Habits.
              <span className="mt-1 block min-h-[3.2rem] text-red-700 transition-all duration-500">
                {heroRotatingLines[heroLineIndex]}
              </span>
            </h1>
            <p className="max-w-xl text-lg leading-relaxed text-slate-600">
              Muscle Factory helps coaches and members manage nutrition targets, monitor performance trends,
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
                <p className="mt-2 text-3xl font-bold text-slate-900">{Math.round(retentionValue)}%</p>
              </div>
              <div className="rounded-2xl bg-red-50 p-5">
                <p className="text-xs uppercase tracking-widest text-red-700">Average Goal Hit</p>
                <p className="mt-2 text-3xl font-bold text-red-800">{goalHitValue.toFixed(1)}x</p>
              </div>
              <div className="col-span-2 rounded-2xl bg-slate-900 p-5 text-slate-100">
                <p className="text-xs uppercase tracking-widest text-slate-300">Weekly Success Snapshot</p>
                <p className="mt-2 text-xl font-semibold">+{Math.round(consistencyValue)}% training consistency across active members</p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="locations"
          data-reveal="locations"
          ref={setSectionRef('locations')}
          style={revealStyle('locations')}
          className={`scroll-mt-28 rounded-[2rem] border border-slate-200 bg-white from-slate-950 via-slate-950 to-slate-900 px-5 py-8 sm:px-7 lg:px-8 transition-all transform-gpu ${revealClass('locations')}`}
        >
          <div className="mx-auto space-y-7">
            <div className="text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-red-700">Locations</p>
              <h2 className="mt-3 text-4xl font-black leading-tight text-white sm:text-5xl">
                <span className='text-black'>Find Your</span> <span className="text-red-700">Muscle Factory Gym</span>
              </h2>
              
              <p className="mt-3 text-lg text-slate-600">
                Explore branch previews, select your preferred gym, and jump straight to its exact map location.
              </p>
            </div>

            <div className="mx-auto max-w-3xl">
              
              <input
                type="text"
                value={gymQuery}
                onChange={(e) => setGymQuery(e.target.value)}
                placeholder="Search by branch name or address"
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-200"
              />
            </div>

            {filteredGyms.length === 0 ? (
              <p className="mx-auto max-w-3xl rounded-xl border border-red-100 bg-rose-50 px-4 py-3 text-center text-sm text-slate-600">
                No gyms matched your search.
              </p>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredGyms.map((gym) => {
                  const active = gym.id === selectedGym?.id;
                  return (
                    <article
                      key={gym.id}
                      className={`group overflow-hidden rounded-2xl border bg-white transition-all duration-300 ${
                        active
                          ? 'border-red-400 shadow-lg shadow-red-100/70 -translate-y-0.5'
                          : 'border-slate-200 hover:border-red-400 hover:-translate-y-0.5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedGymId(gym.id)}
                        className="w-full text-left"
                      >
                        <div className="relative h-56 overflow-hidden">
                          <img
                            src={gym.image}
                            alt={gym.name}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            loading="lazy"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/50 via-transparent to-transparent" />
                          {active && (
                            <span className="absolute right-3 top-3 rounded-full bg-red-700 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                              Selected
                            </span>
                          )}
                        </div>

                        <div className="space-y-2 p-4">
                          <h3 className="text-2xl font-bold text-slate-900">{gym.name}</h3>
                          <p className="text-sm text-slate-600">{gym.address}</p>
                          
                        </div>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}

            <div className="rounded-3xl border border-slate-200 bg-white p-4">
              <div className="mb-3 px-2">
                {selectedGym ? (
                  <>
                    <h3 className="text-xl font-bold text-slate-900">{selectedGym.name}</h3>
                    <p className="mt-1 text-sm text-slate-600">{selectedGym.address}</p>
                  </>
                ) : (
                  <>
                    <h3 className="text-xl font-bold text-slate-900">Choose a gym branch</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Select a location card to highlight details and jump to its exact map coordinates.
                    </p>
                  </>
                )}
              </div>

              <div className="relative z-0 h-[26rem] overflow-hidden rounded-2xl border border-slate-200">
                <MapContainer
                  center={mapCenter}
                  zoom={mapZoom}
                  scrollWheelZoom={false}
                  className="h-full w-full z-0"
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  {selectedGym && <MapCenterUpdater lat={selectedGym.lat} lng={selectedGym.lng} />}

                  {visibleMapGyms.map((gym) => {
                    const active = gym.id === selectedGym?.id;
                    return (
                      <CircleMarker
                        key={gym.id}
                        center={[gym.lat, gym.lng]}
                        radius={active ? 10 : 7}
                        pathOptions={{
                          color: active ? '#b91c1c' : '#334155',
                          fillColor: active ? '#ef4444' : '#94a3b8',
                          fillOpacity: 0.92,
                          weight: 2,
                        }}
                        eventHandlers={{
                          click: () => setSelectedGymId(gym.id),
                        }}
                      >
                        <Popup>
                          <p className="font-semibold">{gym.name}</p>
                          <p>{gym.address}</p>
                        </Popup>
                      </CircleMarker>
                    );
                  })}
                </MapContainer>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-2">
                {selectedGym ? (
                  <>
                    <p className="text-xs uppercase tracking-widest text-slate-500">
                      Coordinates: {selectedGym.lat.toFixed(5)}, {selectedGym.lng.toFixed(5)}
                    </p>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${selectedGym.lat},${selectedGym.lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all duration-300 hover:-translate-y-0.5 hover:border-red-400 hover:text-red-700"
                    >
                      Open in Maps
                      <FaArrowRight className="text-[10px]" />
                    </a>
                  </>
                ) : (
                  <p className="text-xs uppercase tracking-widest text-slate-500">
                    No location selected yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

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

          <div className="hidden lg:grid lg:grid-cols-3 gap-6 items-start">
            <div
              className={`relative transition-all duration-700 ease-out ${
                membershipStage >= 2
                  ? 'opacity-100 translate-x-0 scale-100 z-30'
                  : 'opacity-0 translate-x-[112%] scale-90 z-10'
              }`}
            >
              {renderPlanCard(starterPlan)}
            </div>

            <div
              className={`relative transition-all duration-700 ease-out ${
                membershipStage >= 1
                  ? 'opacity-100 scale-100 translate-y-0 z-30'
                  : 'opacity-0 scale-75 translate-y-8 z-20'
              }`}
            >
              {renderPlanCard(performancePlan)}
            </div>

            <div
              className={`relative transition-all duration-700 ease-out ${
                membershipStage >= 2
                  ? 'opacity-100 translate-x-0 scale-100 z-30'
                  : 'opacity-0 -translate-x-[112%] scale-90 z-10'
              }`}
            >
              {renderPlanCard(elitePlan)}
            </div>
          </div>

          <div className="grid gap-6 lg:hidden">
            {[performancePlan, starterPlan, elitePlan].map((plan, index) => (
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
            style={{ transitionDelay: visibleSections.about ? '760ms' : '0ms' }}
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

              <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-right">
                <p className="text-xs uppercase tracking-widest text-red-700">Member Satisfaction</p>
                <p className="mt-1 text-3xl font-black text-red-800">4.9 / 5</p>
                <p className="mt-1 text-xs text-slate-600">Based on verified feedback check-ins</p>
              </div>
            </div>

            <div className="space-y-4">
              <div
                className="overflow-hidden select-none"
                onPointerDown={handleTestimonialPointerDown}
                onPointerMove={handleTestimonialPointerMove}
                onPointerUp={handleTestimonialPointerEnd}
                onPointerCancel={handleTestimonialPointerEnd}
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
                  <FaEnvelope className="text-red-600" /> support@mutantfactory.com
                </p> <br></br>
                <p className="inline-flex items-center gap-2">
                  <FaPhoneAlt className="text-red-600" /> +63 999 123 4567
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

          <div className="mt-10 flex flex-col gap-3 border-t border-slate-800 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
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
