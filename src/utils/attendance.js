export const hasOpenGymCheckIn = (rows, excludedId = null) =>
  rows.some((row) => row.id !== excludedId && row.status !== 'void' && !row.timeOut);

export const getVoidableGymLogs = (rows) => rows.filter((row) => row.status !== 'void');
