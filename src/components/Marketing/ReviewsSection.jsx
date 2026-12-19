import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, Quote, Star } from 'lucide-react';
import { Marquee } from '@/components/ui/marquee';

const MotionArticle = motion.article;

function getInitials(name) {
  if (!name) return '';
  const parts = String(name)
    .trim()
    .replace(/^coach\s+/i, '')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ReviewCard({ item }) {
  const initials = getInitials(item.name);
  const hasRating = typeof item.rating === 'number';

  return (
    <article className="flex w-[19rem] shrink-0 flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition-all duration-300 hover:border-red-300 hover:shadow-lg hover:shadow-slate-900/[0.06] sm:w-[22.5rem]">
      <div>
        <div className="flex items-center justify-between gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-100 bg-red-50 text-red-600">
            <Quote className="h-4 w-4" aria-hidden="true" />
          </span>
          {hasRating ? (
            <div className="inline-flex items-center gap-0.5 text-red-600" aria-label={`Rated ${item.rating} out of 5`}>
              {Array.from({ length: 5 }, (_, starIndex) => (
                <Star
                  key={`${item.name}-${starIndex}`}
                  className={`h-3.5 w-3.5 ${starIndex < item.rating ? 'fill-current' : 'text-slate-300'}`}
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : null}
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-700 sm:text-[15px]">
          &ldquo;{item.quote}&rdquo;
        </p>
      </div>

      <div className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#09090d] text-xs font-bold text-white ring-1 ring-red-500/25">
          {initials}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold leading-tight text-slate-900">{item.name}</p>
          {item.role ? <p className="mt-0.5 text-xs text-slate-500">{item.role}</p> : null}
        </div>
      </div>
    </article>
  );
}

export default function ReviewsSection({ testimonials = [], sectionRef }) {
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = Boolean(prefersReducedMotion);
  const [paused, setPaused] = useState(false);

  const items = Array.isArray(testimonials) ? testimonials : [];
  const half = Math.ceil(items.length / 2);
  const hasTwoRows = items.length >= 4;
  const rowOne = hasTwoRows ? items.slice(0, half) : items;
  const rowTwo = hasTwoRows ? items.slice(half) : [...items].reverse();

  const pauseClass = paused ? '[&>div]:![animation-play-state:paused]' : '';

  return (
    <section
      id="reviews"
      data-reveal="reviews"
      ref={sectionRef}
      className="scroll-mt-28 space-y-8 overflow-x-clip"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-red-600">
            <span className="h-1.5 w-1.5 rounded-full bg-red-600" aria-hidden="true" />
            Member Reviews
          </p>
          <h2 className="mt-3 text-3xl font-extrabold leading-[1.08] tracking-tight text-slate-900 sm:text-4xl lg:text-[2.65rem]">
            What Members And <span className="text-red-600">Coaches Say</span>
          </h2>
          <p className="mt-3 max-w-3xl text-sm text-slate-600 sm:text-base">
            Real feedback from users who rely on Muscle Factory daily for coaching decisions and progress tracking.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">
            {items.length} Member Stories
          </span>
          {!reduceMotion ? (
            <button
              type="button"
              aria-pressed={paused}
              aria-label={paused ? 'Resume reviews marquee' : 'Pause reviews marquee'}
              onClick={() => setPaused((value) => !value)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:border-red-500 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
            >
              {paused ? (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {reduceMotion ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <MotionArticle
              key={item.name}
              initial={false}
              animate={{ opacity: 1, y: 0 }}
              className="h-full [&>article]:h-full [&>article]:w-full"
            >
              <ReviewCard item={item} />
            </MotionArticle>
          ))}
        </div>
      ) : (
        <div className="relative space-y-5 overflow-x-clip py-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-slate-50 via-slate-50/85 to-transparent sm:w-24 lg:w-32"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-slate-50 via-slate-50/85 to-transparent sm:w-24 lg:w-32"
          />

          <Marquee
            pauseOnHover
            repeat={3}
            className={`p-0 [--duration:38s] [--gap:1.25rem] ${pauseClass}`}
          >
            {rowOne.map((item) => (
              <ReviewCard key={`row-one-${item.name}`} item={item} />
            ))}
          </Marquee>

          <Marquee
            reverse
            pauseOnHover
            repeat={3}
            className={`p-0 [--duration:44s] [--gap:1.25rem] ${pauseClass}`}
          >
            {rowTwo.map((item) => (
              <ReviewCard key={`row-two-${item.name}`} item={item} />
            ))}
          </Marquee>
        </div>
      )}
    </section>
  );
}
