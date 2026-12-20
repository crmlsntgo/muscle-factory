import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion as Motion } from 'motion/react';
import { ArrowUpRight, RotateCcw, Search, X } from 'lucide-react';
import { FaArrowRight } from 'react-icons/fa';
import MarketingNavbar from '../components/Layout/MarketingNavbar';
import { ScrollProgress } from '../components/ui/scroll-progress';
import {
  ScrollVelocityContainer,
  ScrollVelocityRow,
} from '../components/ui/scroll-based-velocity';
import PlatformShowcase from '../components/Marketing/PlatformShowcase';
import FeatureCarousel from '../components/Marketing/FeatureCarousel';
import MembershipSection from '../components/Marketing/MembershipSection';
import AboutSection from '../components/Marketing/AboutSection';
import ReviewsSection from '../components/Marketing/ReviewsSection';
import ContactSection from '../components/Marketing/ContactSection';
import FooterSection from '../components/Marketing/FooterSection';
import { gymLocations } from '../utils/gymLocations';
import landingLogo from '../../landinglogo.png';

const GymMap = lazy(() => import('../components/Marketing/GymMap'));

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

export default function LandingPage() {
  const [gymQuery, setGymQuery] = useState('');
  const [selectedGymId, setSelectedGymId] = useState('');
  const sectionRefs = useRef({});
  const branchRefs = useRef({});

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

            <p className="mt-3 max-w-md text-xs sm:text-sm text-slate-400 leading-relaxed">
              Built for Day-1 members and seasoned lifters—plain-English tooltips guide every target, no spreadsheet needed.
            </p>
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
        <Motion.div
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
                                  <Motion.span
                                    layoutId="activeBranchWash"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 rounded-xl border border-red-500/40 bg-red-500/[0.09]"
                                  />
                                  <Motion.span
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
        </Motion.div>
      </section>

      <main className="relative mx-auto max-w-7xl px-4 pb-14 pt-14 sm:px-6 sm:pt-16 lg:px-8 lg:pb-20 lg:pt-20 space-y-24">
        <MembershipSection plans={plans} sectionRef={setSectionRef('membership')} />

        <AboutSection
          gymCount={gymLocations.length}
          planCount={plans.length}
          photoSrc={gymLocations[5]?.image || gymLocations[0]?.image}
          sectionRef={setSectionRef('about')}
        />

        <ReviewsSection testimonials={testimonials} sectionRef={setSectionRef('reviews')} />

        <ContactSection sectionRef={setSectionRef('contact')} />
      </main>

      <FooterSection
        logoSrc={landingLogo}
        plans={plans}
        gymCount={gymLocations.length}
        contactInfo={{
          email: 'support@musclefactory.com',
          phone: '+63 999 123 4567',
          hours: 'Mon-Sat, 8:00 AM - 10:00 PM',
        }}
      />
    </div>
  );
}
