import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useInView, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, ChevronDown, Minus } from 'lucide-react';
import { MagicCard } from '@/components/ui/magic-card';
import { BorderBeam } from '@/components/ui/border-beam';
import { NumberTicker } from '@/components/ui/number-ticker';

const MotionDiv = motion.div;

const PLAN_BADGES = {
  Starter: 'Daily Access',
  Performance: 'Most Popular',
  Elite: 'Full Coaching',
};

function parsePrice(price) {
  const match = String(price).match(/^([^\d]*)([\d,]+(?:\.\d+)?)/);
  if (!match) return { prefix: '', amount: 0 };
  return { prefix: match[1], amount: Number(match[2].replace(/,/g, '')) };
}

function getBadge(plan) {
  if (plan.featured) return PLAN_BADGES.Performance;
  return PLAN_BADGES[plan.name] ?? plan.name.toUpperCase();
}

function PlanBadge({ plan }) {
  if (plan.featured) {
    return (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-red-400">
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75 motion-reduce:animate-none" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-500" />
        </span>
        {getBadge(plan)}
      </span>
    );
  }

  return (
    <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-600">
      {getBadge(plan)}
    </span>
  );
}

function PriceDisplay({ prefix, amount, reduceMotion, delay = 0 }) {
  return (
    <>
      <span>{prefix}</span>
      {reduceMotion ? (
        <span>{amount.toLocaleString('en-US')}</span>
      ) : (
        <NumberTicker value={amount} delay={delay} />
      )}
    </>
  );
}

function PlanFeature({ feature, featured = false }) {
  return (
    <li className={`flex items-start gap-3 text-sm ${featured ? 'text-zinc-200' : 'text-slate-700'}`}>
      <span
        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
          featured ? 'bg-red-500/15 text-red-400' : 'bg-red-50 text-red-600'
        }`}
      >
        <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
      </span>
      <span>{feature}</span>
    </li>
  );
}

function getFeaturedMotion({ reduceMotion, isDesktop, cardsInView, index }) {
  if (reduceMotion) {
    return {
      initial: false,
      animate: { opacity: 1, x: '0%', y: 0, scale: 1 },
      transition: { duration: 0 },
    };
  }

  if (isDesktop) {
    return {
      initial: { opacity: 0, y: 24, scale: 0.92 },
      animate: cardsInView ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 24, scale: 0.92 },
      transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
    };
  }

  return {
    initial: { opacity: 0, y: 20 },
    animate: cardsInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 },
    transition: { duration: 0.5, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] },
  };
}

function getSideMotion({ reduceMotion, isDesktop, cardsInView, side, index }) {
  if (reduceMotion) {
    return {
      initial: false,
      animate: { opacity: 1, x: '0%', y: 0, scale: 1 },
      transition: { duration: 0 },
    };
  }

  if (isDesktop) {
    const startX = side === 'left' ? '106%' : '-106%';
    return {
      initial: { opacity: 0, x: startX, scale: 0.92 },
      animate: cardsInView
        ? { opacity: 1, x: '0%', scale: 1 }
        : { opacity: 0, x: startX, scale: 0.92 },
      transition: {
        opacity: { duration: 0.22, delay: 0.22 },
        x: { type: 'spring', stiffness: 170, damping: 24, mass: 0.9, delay: 0.24 },
        scale: { duration: 0.42, delay: 0.24, ease: [0.22, 1, 0.36, 1] },
      },
    };
  }

  return {
    initial: { opacity: 0, y: 20 },
    animate: cardsInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 },
    transition: { duration: 0.5, delay: index * 0.08, ease: [0.22, 1, 0.36, 1] },
  };
}

function SidePlanCard({ plan, reduceMotion, index, isDesktop, cardsInView, side }) {
  const { prefix, amount } = parsePrice(plan.price);
  const cardMotion = getSideMotion({ reduceMotion, isDesktop, cardsInView, side, index });

  return (
    <MotionDiv
      initial={cardMotion.initial}
      animate={cardMotion.animate}
      transition={cardMotion.transition}
      className="relative z-10 h-full hover:z-30 focus-within:z-30"
    >
      <MagicCard
        gradientSize={260}
        gradientColor="#fee2e2"
        gradientOpacity={0.35}
        gradientFrom="#fecaca"
        gradientTo="#e2e8f0"
        className="h-full rounded-3xl transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-slate-900/[0.06]"
      >
        <div className="flex h-full flex-col p-7 sm:p-8">
          <PlanBadge plan={plan} />

          <h3 className="mt-5 text-xl font-bold tracking-tight text-slate-900">{plan.name}</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-500 lg:min-h-[3rem]">{plan.description}</p>

          <p className="mt-6 flex items-baseline gap-1 text-4xl font-black tracking-tight text-slate-900 tabular-nums sm:text-[2.75rem]">
            <PriceDisplay prefix={prefix} amount={amount} reduceMotion={reduceMotion} delay={0.34} />
            <span className="text-sm font-semibold text-slate-500">{plan.period}</span>
          </p>

          <div className="my-6 h-px w-full bg-slate-200" aria-hidden="true" />

          <ul className="flex-1 space-y-3">
            {plan.features.map((feature) => (
              <PlanFeature key={feature} feature={feature} />
            ))}
          </ul>

          <div className="mt-auto pt-8">
            <Link
              to="/register"
              className="group/btn inline-flex w-full items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white"
            >
              Get started
              <ArrowRight
                className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </MagicCard>
    </MotionDiv>
  );
}

function FeaturedPlanCard({ plan, reduceMotion, index, isDesktop, cardsInView }) {
  const { prefix, amount } = parsePrice(plan.price);
  const cardMotion = getFeaturedMotion({ reduceMotion, isDesktop, cardsInView, index });

  return (
    <MotionDiv
      initial={cardMotion.initial}
      animate={cardMotion.animate}
      transition={cardMotion.transition}
      className="relative z-20 h-full"
    >
      <div className="relative h-full overflow-hidden rounded-3xl border border-white/15 bg-[#09090d] text-white shadow-[0_28px_70px_-24px_rgba(9,9,13,0.55)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-red-600/[0.16] blur-3xl"
        />

        <div
          className="h-full rounded-3xl"
          style={{ '--color-background': '#09090d', '--color-border': 'transparent' }}
        >
          <MagicCard
            gradientSize={280}
            gradientColor="#ef4444"
            gradientOpacity={0.09}
            gradientFrom="#7f1d1d"
            gradientTo="rgba(239,68,68,0.35)"
            className="h-full rounded-3xl transition-all duration-300 hover:shadow-[0_32px_80px_-24px_rgba(9,9,13,0.7)]"
          >
            <div className="relative flex h-full flex-col p-7 sm:p-8">
              <PlanBadge plan={plan} />

              <h3 className="mt-5 text-xl font-bold tracking-tight text-white">{plan.name}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400 lg:min-h-[3rem]">{plan.description}</p>

              <p className="mt-6 flex items-baseline gap-1 text-4xl font-black tracking-tight text-white tabular-nums sm:text-[2.75rem]">
                <PriceDisplay prefix={prefix} amount={amount} reduceMotion={reduceMotion} delay={0.1} />
                <span className="text-sm font-semibold text-zinc-400">{plan.period}</span>
              </p>

              <div className="my-6 h-px w-full bg-white/10" aria-hidden="true" />

              <ul className="flex-1 space-y-3">
                {plan.features.map((feature) => (
                  <PlanFeature key={feature} feature={feature} featured />
                ))}
              </ul>

              <div className="mt-auto pt-8">
                <Link
                  to="/register"
                  className="group/btn inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-red-600/25 transition-colors hover:bg-red-500"
                >
                  Get started
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </div>
            </div>
          </MagicCard>
        </div>

        <BorderBeam
          size={180}
          duration={8}
          borderWidth={1.5}
          colorFrom="#f87171"
          colorTo="#7f1d1d"
        />
      </div>
    </MotionDiv>
  );
}

function ComparePanel({ plans }) {
  const allFeatures = Array.from(new Set(plans.flatMap((plan) => plan.features)));

  const rows = [
    {
      label: 'Billing cycle',
      render: (plan) => (plan.period === '/day' ? 'Daily' : 'Monthly'),
    },
    {
      label: 'Price',
      render: (plan) => `${plan.price} ${plan.period}`,
    },
    ...allFeatures.map((feature) => ({
      label: feature,
      feature,
    })),
  ];

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200">
              <th
                scope="col"
                className="px-5 py-4 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500"
              >
                Plan
              </th>
              {plans.map((plan) => (
                <th
                  key={plan.name}
                  scope="col"
                  className={`px-5 py-4 align-bottom ${plan.featured ? 'bg-red-50/50' : ''}`}
                >
                  <span
                    className={`block text-base font-bold ${
                      plan.featured ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {plan.name}
                  </span>
                  <span className="mt-0.5 block text-xs font-medium text-slate-500">
                    {plan.price} {plan.period}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="px-5 py-3.5 text-sm font-medium text-slate-700">
                  {row.label}
                </th>
                {plans.map((plan) => {
                  const included = row.feature ? plan.features.includes(row.feature) : null;
                  return (
                    <td
                      key={plan.name}
                      className={`px-5 py-3.5 text-sm ${plan.featured ? 'bg-red-50/50' : ''}`}
                    >
                      {row.feature ? (
                        included ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-50 text-red-600">
                            <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                          </span>
                        ) : (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                            <Minus className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )
                      ) : (
                        <span className="font-medium text-slate-700">{row.render(plan)}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MembershipSection({ plans, sectionRef }) {
  const reduceMotion = useReducedMotion();
  const [showCompare, setShowCompare] = useState(false);
  const cardsRef = useRef(null);
  const cardsInView = useInView(cardsRef, { once: true, amount: 0.25 });
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(min-width: 1024px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;

    const query = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event) => setIsDesktop(event.matches);

    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', handleChange);
      return () => query.removeEventListener('change', handleChange);
    }

    query.addListener(handleChange);
    return () => query.removeListener(handleChange);
  }, []);

  const featuredIndex = plans.findIndex((plan) => plan.featured);

  return (
    <section
      id="membership"
      data-reveal="membership"
      ref={sectionRef}
      className="scroll-mt-28 space-y-8 overflow-x-clip"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-600">
            <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
            Membership
          </p>
          <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.65rem]">
            Programs Built For <span className="text-red-600">Every Stage</span>
          </h2>
          <p className="mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
            Clear daily and monthly plans in PHP — pick the tier that matches your training stage.
          </p>
        </div>

        <button
          type="button"
          aria-expanded={showCompare}
          aria-controls="membership-compare-panel"
          onClick={() => setShowCompare((open) => !open)}
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-red-500 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
        >
          Compare all features
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-300 ${showCompare ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
      </div>

      <div ref={cardsRef} className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
        {plans.map((plan, index) =>
          plan.featured ? (
            <FeaturedPlanCard
              key={plan.name}
              plan={plan}
              index={index}
              reduceMotion={Boolean(reduceMotion)}
              isDesktop={isDesktop}
              cardsInView={cardsInView}
            />
          ) : (
            <SidePlanCard
              key={plan.name}
              plan={plan}
              index={index}
              reduceMotion={Boolean(reduceMotion)}
              isDesktop={isDesktop}
              cardsInView={cardsInView}
              side={featuredIndex >= 0 && index < featuredIndex ? 'left' : 'right'}
            />
          )
        )}
      </div>

      <AnimatePresence initial={false}>
        {showCompare ? (
          <MotionDiv
            key="membership-compare-panel"
            id="membership-compare-panel"
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="pt-8">
              <ComparePanel plans={plans} />
            </div>
          </MotionDiv>
        ) : null}
      </AnimatePresence>

      <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:text-sm">
        <p>All plans listed in Philippine Peso (PHP).</p>
        <p>
          Questions for a gym or team?{' '}
          <a href="#contact" className="font-semibold text-red-600 hover:text-red-700">
            Talk to our team
          </a>
        </p>
      </div>
    </section>
  );
}
