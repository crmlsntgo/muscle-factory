export const formatNumber = (n) => (n != null ? Math.round(n).toLocaleString() : '—');

export const formatDate = (timestamp) => {
  if (!timestamp) return '—';
  const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
};

export const todayString = () => {
  const d = new Date();
  return d.toISOString().split('T')[0];
};
