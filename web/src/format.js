export const fmtInt = (v) => (v == null || !isFinite(v) ? '—' : Math.round(v).toLocaleString('en-IN'));
export const fmtInr = (v) => (v == null || !isFinite(v) ? '—' : (v < 0 ? '−₹' : '₹') + Math.abs(Math.round(v)).toLocaleString('en-IN'));
export const fmtInrK = (v) => (v == null || !isFinite(v) ? '—' : Math.abs(v) >= 100000 ? '₹' + (v / 100000).toFixed(2) + 'L' : Math.abs(v) >= 1000 ? '₹' + (v / 1000).toFixed(1) + 'k' : fmtInr(v));
export const fmtPct = (v, d = 1) => (v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d) + '%');
export const fmtDate = (d) => { if (!d) return '—'; const t = new Date(d.slice(0, 10) + 'T00:00:00Z'); return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
export const fmtShort = (d) => { if (!d) return ''; const t = new Date(d.slice(0, 10) + 'T00:00:00Z'); return t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
// Categorical palette (validated reference palette, light mode) — fixed per campaign id, never by rank.
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export function campaignColor(ws, id) {
  const list = (ws?.campaigns || []).map((c) => c.id);
  const i = list.indexOf(id);
  return i >= 0 && i < 7 ? SERIES[i] : '#8a8f98';
}
