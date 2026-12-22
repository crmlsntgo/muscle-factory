import { formatNumber } from '../../utils/formatters';
import { GOAL_PRESETS } from '../../utils/constants';

const goalPillLabel = (goal) => {
  const preset = GOAL_PRESETS[goal];
  if (!preset) return 'Maintain · 0 kcal/day';
  const adj = preset.calorieAdjust;
  const adjStr = adj === 0 ? '0 kcal/day' : `${adj > 0 ? '+' : ''}${adj} kcal/day`;
  return `${preset.label} · ${adjStr}`;
};

export default function PlanRevealStep({
  statsConfigured,
  stats,
  answeredAny,
  onGoDashboard,
  onSetStatsNow,
}) {
  if (statsConfigured && stats) {
    const macroKcal = (key) => {
      if (key === 'fats') return Math.round((stats.macros?.[key] || 0) * 9);
      return Math.round((stats.macros?.[key] || 0) * 4);
    };
    const totalKcal =
      macroKcal('protein') + macroKcal('carbs') + macroKcal('fats') || 1;
    const kcalShare = (key) =>
      Math.min(100, ((macroKcal(key) || 0) / totalKcal) * 100);
    const macroPercent = (key) =>
      Math.min(100, Math.round((macroKcal(key) / totalKcal) * 100));
    return (
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center space-y-6 text-center">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Your plan is ready</h1>
          <p className="text-zinc-300">Here is your personalized daily target.</p>
        </div>

        <div className="w-full space-y-6 rounded-2xl border border-white/10 bg-gradient-to-b from-[#151923] to-[#0f1219] p-6 shadow-2xl shadow-black/40 sm:p-8">
          <div className="space-y-1 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400">Daily Target</p>
            <span className="inline-flex items-center rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white">
              {goalPillLabel(stats.goal || 'maintain')}
            </span>
          </div>
          <div className="flex items-baseline justify-center gap-2">
            <p className="text-5xl font-black tabular-nums tracking-tight text-white sm:text-6xl">{formatNumber(stats.targetCalories || 0)}</p>
            <p className="text-xs text-zinc-400">kcal / day</p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <span className="rounded-full border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs tabular-nums text-zinc-200">
              BMR {formatNumber(stats.bmr || 0)} kcal
            </span>
            <span className="rounded-full border border-white/15 bg-white/[0.03] px-2.5 py-1 text-xs tabular-nums text-zinc-200">
              TDEE {formatNumber(stats.tdee || 0)} kcal
            </span>
          </div>
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-400 text-center">Macros</p>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              <div className="h-full" style={{ width: `${kcalShare('protein')}%`, backgroundColor: '#ef4444' }} />
              <div className="h-full" style={{ width: `${kcalShare('carbs')}%`, backgroundColor: '#818cf8' }} />
              <div className="h-full" style={{ width: `${kcalShare('fats')}%`, backgroundColor: '#f59e0b' }} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { key: 'protein', label: 'Protein', color: '#ef4444' },
                { key: 'carbs', label: 'Carbs', color: '#818cf8' },
                { key: 'fats', label: 'Fats', color: '#f59e0b' },
              ].map((item) => (
                <div key={item.key} className="space-y-0.5 text-center">
                  <div className="flex items-center justify-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                    <span className="text-[11px] text-zinc-300">{item.label}</span>
                  </div>
                  <p className="text-sm font-black tabular-nums text-white">{Math.round(stats.macros?.[item.key] || 0)}g</p>
                  <p className="text-[11px] tabular-nums text-zinc-400">
                    {formatNumber(macroKcal(item.key))} kcal · {macroPercent(item.key)}%
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onGoDashboard('completed')}
            className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 shadow-lg shadow-red-600/20"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center space-y-6 text-center">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">You&apos;re all set</h1>
        <p className="text-zinc-300">Customize your targets anytime from Profile.</p>
      </div>

      <div className="w-full rounded-2xl border border-white/10 bg-gradient-to-b from-[#151923] to-[#0f1219] p-6 shadow-2xl shadow-black/40 sm:p-8">
        <p className="text-zinc-300">
          Body stats were skipped, so your profile is currently blank. Set them anytime from Profile or Calculator to unlock your personalized targets.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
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
          className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-500 shadow-lg shadow-red-600/20"
        >
          Go to Dashboard
        </button>
      </div>
    </div>
  );
}
