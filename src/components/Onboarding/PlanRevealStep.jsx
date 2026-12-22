export default function PlanRevealStep({
  statsConfigured,
  stats,
  answeredAny,
  onGoDashboard,
  onSetStatsNow,
}) {
  if (statsConfigured && stats) {
    const total =
      (stats.macros?.protein || 0) + (stats.macros?.carbs || 0) + (stats.macros?.fats || 0) || 1;
    return (
      <div className="flex flex-1 flex-col justify-center space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Your plan is ready</h1>
          <p className="text-zinc-300">Here is your personalized daily target.</p>
        </div>

        <div className="mx-auto w-full max-w-xl space-y-6 rounded-xl border border-white/10 bg-[#10131a]/90 p-6 shadow-2xl sm:p-8">
          <div className="text-center">
            <p className="text-[11px uppercase] text-zinc-400">Daily Target kcal</p>
            <p className="mt-1 text-5xl font-black tabular-nums text-white sm:text-6xl">{Math.round(stats.targetCalories || 0)}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs tabular-nums text-zinc-200">BMR {Math.round(stats.bmr || 0)}</span>
            <span className="rounded-full border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs tabular-nums text-zinc-200">TDEE {Math.round(stats.tdee || 0)}</span>
            <span className="rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">{stats.goal || 'maintain'}</span>
          </div>
          <div className="space-y-3">
            {['protein', 'carbs', 'fats'].map((key) => (
              <div key={key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="capitalize text-zinc-300">{key}</span>
                  <span className="tabular-nums text-white">{Math.round(stats.macros?.[key] || 0)} g</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-red-500"
                    style={{ width: `${Math.min(100, ((stats.macros?.[key] || 0) / total) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onGoDashboard('completed')}
            className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col justify-center space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">You&apos;re all set</h1>
        <p className="text-zinc-300">Customize your targets anytime from Profile.</p>
      </div>

      <div className="mx-auto w-full max-w-xl rounded-xl border border-white/10 bg-[#10131a]/90 p-6 shadow-2xl sm:p-8">
        <p className="text-zinc-300">
          Body stats were skipped, so live targets are using baseline defaults. Set them now for a
          personalized plan.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onSetStatsNow}
          className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
        >
          Set body stats now
        </button>
        <button
          type="button"
          onClick={() => onGoDashboard(answeredAny ? 'completed' : 'skipped')}
          className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500"
        >
          Go to Dashboard
        </button>
      </div>
    </div>
  );
}
