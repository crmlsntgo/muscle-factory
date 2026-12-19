import { useContext } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Carousel, Card, CardModalContext } from '@/components/ui/apple-cards-carousel';
import { gymLocations } from '@/utils/gymLocations';

const FEATURES = [
  {
    category: 'NUTRITION & MACROS',
    title: 'Personalized Targets Without Guesswork',
    imageIndex: 0,
    overview:
      'Daily calories and macro targets are derived from your real body metrics using the Mifflin-St Jeor equation. Pick a goal and every number adjusts immediately — no spreadsheets, no guesswork.',
    highlights: [
      'Mifflin-St Jeor BMR and TDEE calculation built into your profile',
      'Goal presets for Cut, Maintain, Lean Bulk, and Bulk',
      'Seamless kg/lb and cm/ft unit toggles that convert as you switch',
    ],
  },
  {
    category: 'DAILY FOOD LOG',
    title: 'Gram-Accurate Meal Tracking',
    imageIndex: 1,
    overview:
      'Log meals by weight instead of estimating portions by eye. Every entry updates your remaining calories and macro totals in real time, so you always know what is left for the day.',
    highlights: [
      'Built-in food database lookup for fast entry',
      'Gram-based portion logging with instant recalculation',
      'Real-time remaining daily calories plus protein, carb, and fat totals',
    ],
  },
  {
    category: 'PROGRESS ANALYTICS',
    title: 'Weekly Trends Over Daily Noise',
    imageIndex: 2,
    overview:
      'Daily readings fluctuate; weekly trends tell the truth. Track body-weight and consistency progression across training blocks so adjustments are based on evidence, not emotion.',
    highlights: [
      'Body-weight trend views across weeks and training blocks',
      'Visual progress tracking that highlights real momentum',
      'Clear checkpoints to decide when calories need adjusting',
    ],
  },
  {
    category: 'ATTENDANCE & LOGS',
    title: 'Consistency You Can Actually See',
    imageIndex: 3,
    overview:
      'Consistency is the habit that compounds. Fast check-ins and visible streaks turn showing up into a metric you can protect — and your session history keeps every visit accounted for.',
    highlights: [
      'Fast gym check-in logging from any device',
      'Streak visibility that rewards showing up',
      'Organized session history across visits',
    ],
  },
  {
    category: 'COACH & CLIENT SYNC',
    title: 'One Shared View For Teams',
    imageIndex: 4,
    overview:
      'Coaches and members finally work from the same source of truth. Switch between active clients, keep goal updates centralized, and align accountability without chasing messages.',
    highlights: [
      'Active client switching for coaches managing multiple members',
      'Centralized goal updates visible to both sides',
      'Aligned accountability between trainer and member',
    ],
  },
];

function FeatureModalActions() {
  const { closeModal } = useContext(CardModalContext);

  return (
    <div className="mt-6 flex flex-wrap items-center gap-4">
      <Link
        to="/register"
        onClick={closeModal}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60"
      >
        Start Free Account
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <a
        href="#locations"
        onClick={closeModal}
        className="text-sm font-semibold text-zinc-400 underline-offset-4 transition-colors hover:text-white hover:underline"
      >
        Explore Branches
      </a>
    </div>
  );
}

function FeatureModalContent({ feature, image }) {
  return (
    <div>
      <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">{feature.overview}</p>

      <div className="mt-5 h-48 w-full overflow-hidden rounded-2xl border border-white/10 sm:h-60">
        {image ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : null}
      </div>

      <ul className="mt-5 space-y-2.5">
        {feature.highlights.map((highlight) => (
          <li
            key={highlight}
            className="flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4 text-sm text-zinc-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
            <span>{highlight}</span>
          </li>
        ))}
      </ul>

      <FeatureModalActions />
    </div>
  );
}

export default function FeatureCarousel() {
  const cards = FEATURES.map((feature, index) => {
    const image = gymLocations[feature.imageIndex]?.image;
    return (
      <Card
        key={feature.category}
        index={index}
        layout={false}
        card={{
          category: feature.category,
          title: feature.title,
          src: image,
          content: <FeatureModalContent feature={feature} image={image} />,
        }}
      />
    );
  });

  return (
    <section aria-label="Platform features" className="relative w-full overflow-x-clip bg-slate-50 py-12 sm:py-16 lg:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-600">
          <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
          Built for Consistency
        </p>
        <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.65rem]">
          Every Tool You <span className="text-red-600">Actually Need</span>
        </h2>
        <p className="mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
          Click any pillar below to see how nutrition, logging, coaching, and analytics work together inside
          Muscle Factory.
        </p>
      </div>

      <div className="mt-8 sm:mt-10">
        <Carousel items={cards} />
      </div>
    </section>
  );
}
