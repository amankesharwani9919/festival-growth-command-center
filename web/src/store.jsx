// Workspace store: one React context, two persistence adapters.
//  - API mode (default build): Express + SQLite server; AI runs server-side (key never in the browser).
//  - Artifact mode (single-file build hosted as a Claude artifact): per-viewer Claude artifact db, falling back to
//    localStorage; AI runs through the artifact's `sample` capability with the same tools, executed in the page.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { seedWorkspace } from '../../shared/seed.js';
import { validateCampaign, validateTask, validateExperiment } from '../../shared/engine.js';

export const IS_ARTIFACT = typeof __ARTIFACT__ !== 'undefined' && __ARTIFACT__;
const COLS = ['campaigns', 'experiments', 'tasks'];
const newId = (p) => p + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();

// ---------------------------------------------------------------- API adapter
const apiAdapter = {
  label: 'Saved to server database (SQLite)',
  async loadSource() { const r = await fetch('/api/source'); if (!r.ok) throw new Error('Could not load source data'); return r.json(); },
  async load() { const r = await fetch('/api/workspace'); if (!r.ok) throw new Error('Could not load workspace'); return r.json(); },
  async create(col, doc) { return call('POST', `/api/${col}`, doc); },
  async update(col, id, doc) { return call('PUT', `/api/${col}/${id}`, doc); },
  async remove(col, id) { return call('DELETE', `/api/${col}/${id}`); },
  async saveSettings(s) { return call('PUT', `/api/settings/settings`, s); },
  async reset() { return call('POST', '/api/reset'); },
};
async function call(method, url, body) {
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.errors || [j.error || r.statusText]).join('; '));
  return j;
}

// ---------------------------------------------------------------- artifact adapter (db per viewer → localStorage fallback)
function makeArtifactAdapter(source) {
  const LS = 'gcc-workspace-v1';
  let db = null, uid = null, useLocal = false;
  const queues = {};
  const ls = {
    read() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } },
    write(ws) { try { localStorage.setItem(LS, JSON.stringify(ws)); return true; } catch { return false; } },
  };
  let mem = null;
  const ad = {
    label: 'Saving…',
    async loadSource() { return source; },
    async init() {
      try {
        const c = window.claude;
        if (c?.use) {
          const [d, u] = await Promise.all([withTimeout(c.use('db'), 10000), withTimeout(c.use('user'), 10000)]);
          if (d && u) { const id = await u.id(); if (id) { db = d; uid = id; } }
        }
      } catch { db = null; }
      if (!db) useLocal = true;
      ad.label = useLocal ? 'Saved in this browser (local storage)' : 'Saved to your private Claude workspace';
    },
    ref(name) { return db.collection('data/users/' + uid).doc('ws-' + name); },
    async load() {
      await ad.init();
      if (!useLocal) {
        try {
          const snaps = await withTimeout(Promise.all([...COLS, 'settings'].map((n) => ad.ref(n).get())), 10000);
          if (snaps.every((s) => s.exists)) {
            mem = { campaigns: snaps[0].data().items, experiments: snaps[1].data().items, tasks: snaps[2].data().items, settings: snaps[3].data().item };
            return mem;
          }
        } catch { useLocal = true; ad.label = 'Saved in this browser (local storage)'; }
      }
      mem = (useLocal && ls.read()) || seedWorkspace(source);
      await ad.persistAll();
      return mem;
    },
    async persist(name) {
      if (useLocal) { ls.write(mem); return; }
      const body = name === 'settings' ? { item: mem.settings } : { items: mem[name] };
      queues[name] = (queues[name] || Promise.resolve()).then(() => ad.ref(name).set(JSON.parse(JSON.stringify(body)))).catch((e) => {
        if (e?.code === 'invalid_argument' || e?.code === 'revoked' || e?.code === 'not_granted') { useLocal = true; ad.label = 'Saved in this browser (local storage)'; ls.write(mem); }
        else throw e;
      });
      return queues[name];
    },
    async persistAll() { for (const n of [...COLS, 'settings']) await ad.persist(n); },
    async create(col, doc) {
      const d = { ...doc, id: doc.id && !mem[col].some((x) => x.id === doc.id) ? doc.id : newId(col === 'campaigns' ? 'U' : col === 'tasks' ? 'T' : 'X') };
      if (col === 'campaigns') { d.origin = 'user'; d.overrides = d.overrides || {}; d.status = d.status || 'auto'; }
      const errs = VALIDATORS[col](d); if (errs.length) throw new Error(errs.join('; '));
      mem[col] = [...mem[col], d]; await ad.persist(col); return d;
    },
    async update(col, id, patch) {
      const prev = mem[col].find((x) => x.id === id); if (!prev) throw new Error('Not found');
      const d = { ...prev, ...patch, id };
      if (col === 'campaigns') { d.origin = prev.origin; d.source_id = prev.source_id; }
      const errs = VALIDATORS[col](d); if (errs.length) throw new Error(errs.join('; '));
      mem[col] = mem[col].map((x) => (x.id === id ? d : x)); await ad.persist(col); return d;
    },
    async remove(col, id) {
      const prev = mem[col].find((x) => x.id === id); if (!prev) return;
      if (col === 'campaigns' && prev.origin === 'source') mem[col] = mem[col].map((x) => (x.id === id ? { ...x, deleted: true } : x));
      else mem[col] = mem[col].filter((x) => x.id !== id);
      await ad.persist(col);
    },
    async saveSettings(s) { mem.settings = { ...mem.settings, ...s }; await ad.persist('settings'); return mem.settings; },
    async reset() { mem = seedWorkspace(source); await ad.persistAll(); },
  };
  return ad;
}
const VALIDATORS = { campaigns: validateCampaign, tasks: validateTask, experiments: validateExperiment };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

// ---------------------------------------------------------------- context
const Ctx = createContext(null);
export function WorkspaceProvider({ children, bundledSource }) {
  const adapterRef = useRef(null);
  if (!adapterRef.current) adapterRef.current = IS_ARTIFACT ? makeArtifactAdapter(bundledSource) : apiAdapter;
  const adapter = adapterRef.current;
  const [source, setSource] = useState(null);
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    const w = await adapter.load();
    setState({ campaigns: w.campaigns, experiments: w.experiments, tasks: w.tasks, settings: w.settings, activity: w.activity || [] });
    setVersion((v) => v + 1);
  }, [adapter]);

  useEffect(() => {
    (async () => {
      try { setSource(await adapter.loadSource()); await reload(); } catch (e) { setError(String(e.message || e)); }
    })();
  }, [adapter, reload]);

  const notify = useCallback((msg, kind = 'ok') => { setToast({ msg, kind, at: Date.now() }); setTimeout(() => setToast((t) => (t && Date.now() - t.at > 2500 ? null : t)), 2800); }, []);
  const wrap = useCallback((fn, okMsg) => async (...a) => {
    try { const r = await fn(...a); await reload(); if (okMsg) notify(okMsg); return r; } catch (e) { notify(String(e.message || e), 'error'); throw e; }
  }, [reload, notify]);

  const actions = useMemo(() => ({
    create: wrap((col, doc) => adapter.create(col, doc), 'Saved'),
    update: wrap((col, id, doc) => adapter.update(col, id, doc), 'Saved'),
    remove: wrap((col, id) => adapter.remove(col, id), 'Deleted'),
    saveSettings: wrap((s) => adapter.saveSettings({ ...state?.settings, ...s }), null),
    reset: wrap(() => adapter.reset(), 'Workspace reset to original dataset'),
    reload, notify,
  }), [adapter, wrap, state?.settings, reload, notify]);

  const ws = useMemo(() => (source && state ? { source, ...state } : null), [source, state]);
  return <Ctx.Provider value={{ ws, actions, error, toast, storageLabel: adapter.label, version }}>{children}</Ctx.Provider>;
}
export const useWorkspace = () => useContext(Ctx);
