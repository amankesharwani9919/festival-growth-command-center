import React from 'react';
import { fmtInt, fmtInr, fmtPct, campaignColor } from './format.js';

export function Kpi({ label, value, foot, progress, mark, tag, tone }) {
  return (
    <div className="card kpi">
      <div className="kpi-label">{label}{tag}</div>
      <div className="kpi-value" style={tone ? { color: `var(--${tone})` } : null}>{value}</div>
      {foot && <div className="kpi-foot">{foot}</div>}
      {progress != null && (
        <div className="bar-track" title={`${fmtPct(progress)} of target`}>
          <div className="bar-fill" style={{ width: Math.min(100, Math.max(0, progress * 100)) + '%', background: progress >= 1 ? 'var(--good)' : undefined }} />
          {mark != null && <div className="bar-mark" style={{ left: Math.min(100, mark * 100) + '%' }} />}
        </div>
      )}
    </div>
  );
}
export const SimTag = ({ children = 'simulated' }) => <span className="pill sim" title="Not in the source dataset — planning/simulated value">{children}</span>;
export const ProjTag = () => <span className="pill info" title="Forecast based on run-rate and stated assumptions">projection</span>;
export const ObsTag = () => <span className="pill good" title="Observed in source data">observed</span>;

const SEV_ICO = { critical: '!', serious: '▲', warning: '●', info: 'i' };
export function AlertList({ alerts, limit = 20, onAsk }) {
  if (!alerts.length) return <div className="muted small">No alerts for this snapshot.</div>;
  return (
    <div className="grid alerts-scroll" style={{ gap: 8 }}>
      {alerts.slice(0, limit).map((a, i) => (
        <div key={i} className={'alert ' + a.severity}>
          <div className="a-ico" aria-label={a.severity}>{SEV_ICO[a.severity]}</div>
          <div style={{ flex: 1 }}>
            <div className="alert-t">{a.title} <span className={'pill ' + ({ critical: 'crit', serious: 'serious', warning: 'warn', info: 'info' }[a.severity])}>{a.severity}</span></div>
            <div className="alert-d">{a.detail}</div>
            {a.action && <div className="alert-a">→ {a.action} {onAsk && <button className="btn sm ghost" style={{ padding: '0 4px', color: 'var(--accent)' }} onClick={() => onAsk(`Explain this alert and what we should do: "${a.title} — ${a.detail}"`)}>✦ Ask AI</button>}</div>}
          </div>
        </div>
      ))}
      {alerts.length > limit && <div className="small muted">+{alerts.length - limit} more alerts</div>}
    </div>
  );
}
export function ChartTip({ active, payload, label, fmt = fmtInt, labelFmt }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tt">
      <div style={{ fontWeight: 600, marginBottom: 4 }}>{labelFmt ? labelFmt(label) : label}</div>
      {payload.filter((p) => p.value != null).map((p) => (
        <div key={p.dataKey} className="row" style={{ justifyContent: 'space-between', gap: 16 }}>
          <span className="row"><span className="dot" style={{ background: p.color || p.stroke || p.fill }} />{p.name}</span><b>{fmt(p.value)}</b>
        </div>
      ))}
    </div>
  );
}
export function CampaignDot({ ws, id }) { return <span className="dot" style={{ background: campaignColor(ws, id) }} />; }
export function DecisionPill({ d }) {
  const cls = d === 'Scale' ? 'good' : d === 'Iterate' ? 'warn' : d === 'Insufficient data' ? '' : d === 'Pending' ? '' : 'crit';
  return <span className={'pill ' + cls}>{d}</span>;
}
export function Modal({ title, sub, children, onClose, footer }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {sub && <div className="small muted" style={{ marginBottom: 12 }}>{sub}</div>}
        {children}
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
export { fmtInt, fmtInr, fmtPct };

// In-page confirm dialog (window.confirm is blocked inside sandboxed artifact frames).
let confirmSetter = null;
export function confirmDialog(message, okLabel = 'Confirm') {
  return new Promise((resolve) => { if (!confirmSetter) return resolve(false); confirmSetter({ message, okLabel, resolve }); });
}
export function ConfirmHost() {
  const [req, setReq] = React.useState(null);
  React.useEffect(() => { confirmSetter = setReq; return () => { confirmSetter = null; }; }, []);
  if (!req) return null;
  const done = (v) => { req.resolve(v); setReq(null); };
  return (
    <Modal title="Please confirm" onClose={() => done(false)} footer={<><button className="btn" onClick={() => done(false)}>Cancel</button><button className="btn primary" onClick={() => done(true)}>{req.okLabel}</button></>}>
      <div className="small">{req.message}</div>
    </Modal>
  );
}
