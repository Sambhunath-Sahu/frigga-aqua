import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { draft } from '../lib/draft.js';
import { api, getAccessToken, refreshSession, setAccessToken, setSignedOutHandler } from '../lib/api.js';

const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

/* ---------- Toasts ---------- */
const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const show = useCallback((message, tone = 'info') => {
    const id = crypto.randomUUID();
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-20 z-50 lg:bottom-4 flex flex-col items-center gap-2">
        {toasts.map((t) => (
          <p key={t.id} className={`max-w-md rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${t.tone === 'error' ? 'bg-red-700' : t.tone === 'success' ? 'bg-emerald-700' : 'bg-ink'}`}>{t.message}</p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Platform settings from the server ---------- */
const ConfigContext = createContext(null);
export const useConfig = () => useContext(ConfigContext);
export function ConfigProvider({ children, fallback, failed }) {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(null);
  const [waking, setWaking] = useState(false);
  // A sleeping free server needs about a minute to start, so keep asking for a while before giving up.
  const load = useCallback(() => {
    let stop = false;
    const giveUpAt = Date.now() + 150_000;
    const slow = setTimeout(() => setWaking(true), 5000);
    setError(null);
    const ask = () => api.get('/config').then((c) => { if (!stop) setConfig(c); }, (e) => {
      if (stop) return;
      if (e.temporary && Date.now() < giveUpAt) { setWaking(true); setTimeout(ask, 3000); } else setError(e);
    });
    ask();
    return () => { stop = true; clearTimeout(slow); };
  }, []);
  useEffect(load, [load]);
  if (error) return failed(error, load);
  return config ? <ConfigContext.Provider value={config}>{children}</ConfigContext.Provider> : fallback(waking);
}

/* ---------- Session ---------- */
/** Where each role starts. Suppliers and admins work from their dashboard. */
export const homeOf = (role) => ({ supplier: '/supplier', admin: '/admin' }[role] ?? '/');
const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // Skips a pointless refresh call for visitors who have never signed in.
  const [ready, setReady] = useState(() => !store.get('fa_session'));
  const begin = useCallback((s) => { setAccessToken(s.accessToken); store.set('fa_session', true); setUser(s.user); return s.user; }, []);
  const end = useCallback(() => { setAccessToken(null); store.set('fa_session', null); draft.clearAll(); setUser(null); }, []);

  useEffect(() => {
    setSignedOutHandler(end);
    // Only a clear "no" from the server signs someone out. If it is restarting, ask again.
    const restore = (tries) => refreshSession().then(begin).catch((e) => {
      if (e.response?.status === 401) return end();
      return tries ? new Promise((r) => { setTimeout(r, 2000); }).then(() => restore(tries - 1)) : undefined;
    });
    if (!ready) restore(5).finally(() => setReady(true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo(() => ({
    user, ready, setUser,
    login: (body) => api.post('/auth/login', body).then(begin),
    demoLogin: (role) => api.post('/auth/demo', { role }).then(begin),
    register: (body) => api.post('/auth/register', body).then(begin),
    registerSupplier: (body) => api.post('/auth/register-supplier', body).then(begin),
    changePassword: (body) => api.post('/auth/change-password', body).then(begin),
    logout: () => api.post('/auth/logout').finally(end),
  }), [user, ready, begin, end]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/* ---------- Live updates ---------- */
const LiveContext = createContext({ connected: false, subscribe: () => () => {} });
export const useLive = () => useContext(LiveContext);
export function LiveProvider({ children }) {
  const { user } = useAuth();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set());
  const userId = user?._id;
  useEffect(() => {
    if (!userId) return undefined;
    // "auth" is a function so that every reconnect sends the current token, not the one from page load.
    const socket = io(import.meta.env.VITE_SOCKET_URL || undefined, { auth: (cb) => cb({ token: getAccessToken() }), transports: ['websocket', 'polling'] });
    socket.on('connect', () => { setConnected(true); listeners.current.forEach((fn) => fn({ event: 'reconnect' })); });
    socket.on('disconnect', (reason) => { setConnected(false); if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 3000); });
    let timer;
    socket.on('connect_error', (e) => {
      if (e.message !== 'UNAUTHORIZED') return; // anything else, socket.io retries by itself
      timer = setTimeout(() => refreshSession().then(() => socket.connect(), () => {}), 1000);
    });
    socket.onAny((event, data) => listeners.current.forEach((fn) => fn({ event, ...data })));
    return () => { clearTimeout(timer); socket.close(); setConnected(false); };
  }, [userId]);
  const subscribe = useCallback((fn) => { listeners.current.add(fn); return () => listeners.current.delete(fn); }, []);
  const value = useMemo(() => ({ connected, subscribe }), [connected, subscribe]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/**
 * Loads data and keeps it fresh. With "live", it refetches on matching socket events, and falls back to
 * polling every 20 seconds (live="location" also follows the driver) whenever the socket is down.
 */
export function useData(load, deps, { live = false, enabled = true, keep = false } = {}) {
  const key = JSON.stringify(deps);
  const [state, setState] = useState({ key, data: null, error: null, loading: enabled });
  const { connected, subscribe } = useLive();
  const seq = useRef(0);
  const now = useRef();
  now.current = { load, key };
  const reload = useCallback(async ({ quiet = true } = {}) => {
    const mine = (seq.current += 1);
    const { load: run, key: at } = now.current;
    if (!quiet) setState((s) => ({ ...s, loading: true }));
    try {
      const data = await run();
      if (mine === seq.current) setState({ key: at, data, error: null, loading: false }); // ignore replies that arrive out of order
    } catch (error) {
      if (mine === seq.current) setState((s) => { const old = quiet && s.key === at ? s.data : null; return { key: at, data: old, error: old ? null : error, loading: false }; });
    }
  }, []);
  useEffect(() => { if (enabled) reload({ quiet: false }); else { seq.current += 1; setState({ key, data: null, error: null, loading: false }); } }, [enabled, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (live && enabled ? subscribe((e) => { if (e.event !== 'order:location' || live === 'location') reload(); }) : undefined), [live, enabled, subscribe, reload]);
  useEffect(() => {
    if (!live || !enabled || connected) return undefined;
    const t = setInterval(() => reload(), 20_000);
    return () => clearInterval(t);
  }, [live, enabled, connected, reload]);
  const setData = useCallback((data) => { seq.current += 1; setState({ key: now.current.key, data, error: null, loading: false }); }, []);
  // Data loaded for one question must never be drawn as the answer to another: a list of water orders shown on the
  // tanker tab has the wrong fields and breaks the page. "keep" opts in where old and new results have the same shape.
  const current = state.key === key ? state : { data: keep ? state.data : null, error: null, loading: enabled };
  return { data: current.data, error: current.error, loading: current.loading, reload, setData };
}

/* ---------- Delivery location ---------- */
const LocationContext = createContext(null);
export const useDeliveryLocation = () => useContext(LocationContext);
export function LocationProvider({ children }) {
  const [location, setLocation] = useState(() => store.get('fa_location'));
  const [open, setOpen] = useState(false);
  const save = useCallback((l) => { store.set('fa_location', l); setLocation(l); }, []);
  const { user } = useAuth();
  // A returning customer starts from their saved default address.
  useEffect(() => {
    if (location || user?.role !== 'customer') return;
    const a = user.addresses.find((x) => x.isDefault);
    if (a) save({ lat: a.location.coordinates[1], lng: a.location.coordinates[0], label: `${a.label}, ${a.locality}` });
  }, [user, location, save]);
  const value = useMemo(() => ({ location, setLocation: save, picking: open, openPicker: () => setOpen(true), closePicker: () => setOpen(false) }), [location, save, open]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

/* ---------- Cart (stored on the server) ---------- */
const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);
export function CartProvider({ children }) {
  const { user } = useAuth();
  const isCustomer = user?.role === 'customer';
  const { data: cart, setData, reload } = useData(() => api.get('/customer/cart'), [user?._id], { enabled: isCustomer });
  const setItem = useCallback(async (productId, quantity, replaceCart = false) => {
    const next = await api.put('/customer/cart/items', { productId, quantity, replaceCart });
    setData(next);
    return next;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ cart, setItem, reload, count: cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0 }), [cart, setItem, reload]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
