import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  LayoutDashboard,
  Quote,
  SlidersHorizontal,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { MagicCard } from '@/components/ui/magic-card';
import { NumberTicker } from '@/components/ui/number-ticker';
import { ACTIVITY_LEVELS, GOAL_PRESETS } from '@/utils/constants';

const MotionDiv = motion.div;

const PILLARS = [
  {
    index: '01',
    title: 'Data-Driven Planning',
    copy: 'Track goals, calories, and long-term progress with clarity.',
    Icon: Target,
    detailLabel: 'Included Modules',
    details: [
      'Mifflin-St Jeor calorie targets',
      'Daily food & macro logging',
      'Weekly progress trend tracking',
    ],
  },
  {
    index: '02',
    title: 'Coach + Client Sync',
    copy: 'Centralized records so everyone works from one source of truth.',
    Icon: Users,
    detailLabel: 'Shared Workspace',
    details: [
      'Active client profile switching',
      'Centralized goal & log updates',
      'Consistent phase check-ins',
    ],
  },
];

const WORKFLOW_STEPS = [
  { index: '01', label: 'Set Targets' },
  { index: '02', label: 'Log Daily' },
  { index: '03', label: 'Review Trends' },
];

const REASONS = [
  { Icon: LayoutDashboard, text: 'Clean, practical dashboards for coaches and clients.' },
  { Icon: SlidersHorizontal, text: 'Fast goal updates that adapt to each training phase.' },
  { Icon: TrendingUp, text: 'Reliable progress visibility to reinforce consistency.' },
];

const PILLAR_CARD_CLASS =
  'h-full rounded-3xl border border-slate-200/90 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-slate-300 hover:shadow-lg hover:shadow-slate-900/[0.05]';

function PillarCard({ pillar }) {
  const { index, title, copy, Icon: PillarIcon, detailLabel, details } = pillar;

  return (
    <MagicCard
      gradientSize={240}
      gradientColor="#fee2e2"
      gradientOpacity={0.3}
      gradientFrom="#fecaca"
      gradientTo="#e2e8f0"
      className={PILLAR_CARD_CLASS}
    >
      <div className="flex h-full flex-col p-6 sm:p-7">
        <div className="flex items-center justify-between">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-red-100 bg-red-50 text-red-600">
            <PillarIcon className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-[11px] font-semibold tabular-nums tracking-[0.2em] text-slate-400">
            {index}
          </span>
        </div>
        <h3 className="mt-5 text-lg font-bold tracking-tight text-slate-900">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{copy}</p>

        <div className="mt-auto pt-6">
          <div className="border-t border-slate-100 pt-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              {detailLabel}
            </p>
            <ul className="mt-3 space-y-2">
              {details.map((detail) => (
                <li key={detail} className="flex items-start gap-2.5 text-xs text-slate-600 sm:text-[13px]">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500"
                    aria-hidden="true"
                  />
                  <span>{detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </MagicCard>
  );
}

function WorkflowStrip() {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500">
        Built-in Workflow
      </p>

      <ol className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        {WORKFLOW_STEPS.map((step, stepIndex) => (
          <li key={step.index} className="flex items-center gap-3 sm:flex-1">
            <span className="flex items-center gap-2.5">
              <span className="inline-flex items-center rounded-full border border-red-100 bg-red-50 px-2.5 py-1 text-[10px] font-bold tabular-nums tracking-[0.14em] text-red-600">
                {step.index}
              </span>
              <span className="text-sm font-semibold text-slate-900">{step.label}</span>
            </span>
            {stepIndex < WORKFLOW_STEPS.length - 1 ? (
              <ArrowRight className="hidden h-4 w-4 shrink-0 text-slate-300 sm:block" aria-hidden="true" />
            ) : null}
          </li>
        ))}
      </ol>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <Link
          to="/register"
          className="group/btn inline-flex items-center gap-2 rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-red-600/20 transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
        >
          Start Free Account
          <ArrowRight
            className="h-4 w-4 transition-transform group-hover/btn:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
        <a
          href="#locations"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 transition-colors hover:text-red-600"
        >
          Explore Branches
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

export default function AboutSection({ gymCount, planCount, photoSrc, sectionRef }) {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion);

  const proofStats = [
    { value: gymCount, label: 'Metro Manila Branches' },
    { value: planCount, label: 'Membership Tiers' },
    { value: Object.keys(GOAL_PRESETS).length, label: 'Goal Presets' },
    { value: ACTIVITY_LEVELS.length, label: 'Activity Multipliers' },
  ];

  return (
    <section
      id="about"
      data-reveal="about"
      ref={sectionRef}
      className="scroll-mt-28 space-y-8 overflow-x-clip"
    >
      <div>
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-600">
          <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
          About Us
        </p>
        <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.65rem]">
          A Coaching-First Platform <span className="text-red-600">That Scales</span>
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
          We designed Muscle Factory to help coaches manage multiple clients with precision while giving each
          member an experience that feels personalized, accountable, and motivating.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.08fr_0.92fr] lg:items-stretch">
        <MotionDiv
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.18 }}
          transition={{ duration: reduceMotion ? 0 : 0.48, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-5"
        >
          <div className="grid flex-1 grid-cols-1 gap-5 sm:grid-cols-2">
            {PILLARS.map((pillar) => (
              <PillarCard key={pillar.index} pillar={pillar} />
            ))}
          </div>
          <WorkflowStrip />
        </MotionDiv>

        <MotionDiv
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.18 }}
          transition={{
            duration: reduceMotion ? 0 : 0.48,
            delay: reduceMotion ? 0 : 0.08,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="relative flex flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#09090d] text-white shadow-[0_28px_70px_-28px_rgba(9,9,13,0.55)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-red-600/[0.16] blur-3xl"
          />

          {photoSrc ? (
            <div className="relative h-36 w-full shrink-0 overflow-hidden sm:h-40">
              <img
                src={photoSrc}
                alt=""
                loading="lazy"
                className="h-full w-full object-cover object-center opacity-55"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#09090d] via-[#09090d]/55 to-black/25"
              />
            </div>
          ) : null}

          <div className={`relative flex flex-1 flex-col p-6 sm:p-8 ${photoSrc ? '-mt-4' : ''}`}>
            <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-400">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden="true" />
              Why Teams Choose Us
            </p>

            <ul className="mt-5 space-y-3">
              {REASONS.map((reason) => {
                const ReasonIcon = reason.Icon;
                return (
                  <li
                    key={reason.text}
                    className="flex items-start gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 transition-colors duration-200 hover:border-red-500/35 hover:bg-white/[0.055]"
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/25 bg-red-500/10 text-red-400">
                      <ReasonIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-sm leading-relaxed text-zinc-200">{reason.text}</span>
                  </li>
                );
              })}
            </ul>

            <div className="mt-auto pt-6">
              <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-4 sm:p-5">
                <Quote className="h-4 w-4 text-red-400" aria-hidden="true" />
                <p className="mt-2 text-sm leading-relaxed text-zinc-200 sm:text-base">
                  "Our clients finally understand where they are improving week over week."
                </p>
              </div>
            </div>
          </div>
        </MotionDiv>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {proofStats.map((item, index) => (
          <div
            key={item.label}
            className="rounded-2xl border border-slate-200/90 bg-white px-5 py-5 shadow-sm transition-colors duration-200 hover:border-slate-300"
          >
            <p className="text-3xl font-black tracking-tight text-slate-900 tabular-nums sm:text-4xl">
              {reduceMotion ? (
                item.value
              ) : (
                <NumberTicker
                  value={item.value}
                  delay={0.1 + index * 0.06}
                  className="text-slate-900"
                />
              )}
            </p>
            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              {item.label}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
