export const OBSERVABILITY_SETTINGS = {
  // Number of days shown in the dashboard attendance heatmap.
  heatmapDays: 14,

  // Window used for no-show risk calculations.
  noShowWindowDays: 14,

  // A client is considered adherent if they logged nutrition within this many days.
  adherenceWindowDays: 2,

  // A client is flagged as overdue if no nutrition log exists within this many days.
  overdueLogWindowDays: 3,

  // Recent pending submissions are counted within this many days.
  pendingReviewWindowDays: 1,
};
