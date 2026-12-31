import { Bell, ClipboardList, Droplet, House, LogOut, MapPin, Menu, ShoppingCart, Truck, User, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useCart, useConfig, useData, useDeliveryLocation, useLive, useToast } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { dateTime } from '../lib/format.js';
import { Assistant } from './Assistant.jsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { PointPicker } from './maps.jsx';
import { Button, Modal, Spinner } from './ui.jsx';

export const Logo = ({ light }) => (
  <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Frigga Aqua home">
    <img src="/favicon.svg" alt="" width="42" height="42" className={light ? 'rounded-lg bg-white p-1' : ''} />
    <span className={`text-center text-[19px] font-black leading-[0.95] tracking-tight ${light ? 'text-white' : 'text-ink'}`}>FRIGGA<span className={`block text-[15px] tracking-wide ${light ? 'text-sky-300' : 'text-[#1277d6]'}`}>AQUA</span></span>
  </Link>
);

function Notifications() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const toast = useToast();
  const { subscribe } = useLive();
  const state = useData(() => api.page('/notifications', { limit: 12 }), [], { live: true });
  const unread = state.data?.meta.unread ?? 0;
  useEffect(() => subscribe((e) => { if (e.event === 'notification') toast(e.title); }), [subscribe, toast]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !box.current.contains(e.target))) setOpen(false); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const toggle = async () => {
    setOpen(!open);
    if (!open && unread) { await api.post('/notifications/read').catch(() => {}); state.reload(); }
  };
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={`Notifications, ${unread} unread`} className="relative rounded-lg p-2.5 hover:bg-mist">
        <Bell size={21} />{unread > 0 && <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-red-700 px-1 text-center text-xs font-bold leading-5 text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-40 max-h-[70dvh] overflow-y-auto rounded-2xl border border-line bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          {state.data?.items.length ? state.data.items.map((n) => (
            <Link key={n._id} to={n.link ?? '#'} onClick={() => setOpen(false)} className="block border-b border-line px-4 py-3 last:border-0 hover:bg-mist">
              <p className="font-semibold leading-snug">{n.title}</p>{n.body && <p className="mt-0.5 text-sm text-soft">{n.body}</p>}<p className="mt-1 text-xs text-soft">{dateTime(n.createdAt)}</p>
            </Link>
          )) : <p className="px-4 py-8 text-center text-soft">Nothing yet. Order updates will show up here.</p>}
        </div>
      )}
    </div>
  );
}

function LocationDialog() {
  const { location, setLocation, picking, closePicker } = useDeliveryLocation();
  const { user } = useAuth();
  const [point, setPoint] = useState(location);
  useEffect(() => { if (picking) setPoint(location); }, [picking]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!picking) return null;
  const use = (p) => { setLocation({ lat: p.lat, lng: p.lng, label: p.label }); closePicker(); };
  return (
    <Modal title="Where should we deliver?" onClose={closePicker}>
      {user?.addresses?.length > 0 && <div className="mb-4 space-y-2">{user.addresses.map((a) => (
        <button key={a._id} type="button" onClick={() => use({ lat: a.location.coordinates[1], lng: a.location.coordinates[0], label: `${a.label}, ${a.locality}` })} className="flex w-full items-start gap-2 rounded-xl border border-line px-3 py-2.5 text-left hover:bg-mist"><MapPin size={18} className="mt-0.5 shrink-0 text-brand" /><span><b>{a.label}</b><span className="block text-sm text-soft">{a.line1}, {a.locality}</span></span></button>
      ))}</div>}
      <PointPicker value={point} onChange={setPoint} browse />
      <Button className="mt-4 w-full" disabled={!point} onClick={() => use(point)}>Deliver here</Button>
    </Modal>
  );
}

const HOME = { customer: ['/orders', 'My orders'], supplier: ['/supplier', 'Dashboard'], admin: ['/admin', 'Admin'] };

export function Layout() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const { location, openPicker } = useDeliveryLocation();
  const { support, payments, demo } = useConfig();
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  const isStaff = user && user.role !== 'customer';
  const links = isStaff ? [] : [['/water', 'Drinking water'], ['/tankers', 'Water tankers'], ['/suppliers', 'Suppliers'], ...(user ? [] : [['/become-a-supplier', 'Become a supplier']])];
  const signOut = async () => { await logout().catch(() => {}); navigate('/'); };
  const navClass = ({ isActive }) => `rounded-lg px-3 py-2 font-semibold ${isActive ? 'text-brand' : 'hover:text-brand'}`;

  return (
    <div className="watermark flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-lg bg-white p-3 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      {payments.mode === 'test' && <p className="bg-amber-100 px-4 py-1.5 text-center text-sm font-medium text-amber-950">Payments are in test mode. No real money is charged.</p>}
      {demo && <p className="bg-sky-100 px-4 py-1.5 text-center text-sm font-medium text-deep">Demo site. Suppliers marked "Demo data" are not real, and nothing will be delivered.</p>}
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="wrap flex h-16 items-center gap-2">
          <Logo />
          {!isStaff && <button type="button" onClick={openPicker} className="ml-3 hidden max-w-52 items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-mist md:flex"><MapPin size={17} className="shrink-0 text-brand" /><span className="truncate font-medium">{location?.label ?? 'Set your location'}</span></button>}
          <nav aria-label="Main" className="ml-auto hidden items-center text-[15px] lg:flex">{links.map(([to, name]) => <NavLink key={to} to={to} className={navClass}>{name}</NavLink>)}</nav>
          <div className="ml-auto flex items-center lg:ml-2">
            {user && <Notifications />}
            {!isStaff && <Link to="/cart" aria-label={`Cart, ${count} items`} className="relative rounded-lg p-2.5 hover:bg-mist"><ShoppingCart size={21} />{count > 0 && <span className="absolute right-0.5 top-0.5 min-w-5 rounded-full bg-brand px-1 text-center text-xs font-bold leading-5 text-white">{count}</span>}</Link>}
            {user ? (
              <div className="hidden items-center lg:flex">
                <NavLink to={HOME[user.role][0]} className={navClass}>{HOME[user.role][1]}</NavLink>
                {!isStaff && <NavLink to="/profile" aria-label="Profile" className="rounded-lg p-2.5 hover:bg-mist"><User size={21} /></NavLink>}
                <button type="button" onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded-lg p-2.5 hover:bg-mist"><LogOut size={20} /></button>
              </div>
            ) : <Button to="/login" small className="ml-2 hidden sm:inline-flex">Sign in</Button>}
            <button type="button" className="rounded-lg p-2.5 hover:bg-mist lg:hidden" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}>{menu ? <X size={22} /> : <Menu size={22} />}</button>
          </div>
        </div>
        {!isStaff && <button type="button" onClick={openPicker} className="flex w-full items-center gap-2 border-t border-line px-4 py-2 text-left text-sm md:hidden"><MapPin size={16} className="shrink-0 text-brand" /><span className="truncate font-medium">{location?.label ?? 'Set your delivery location'}</span></button>}
        {menu && (
          <nav aria-label="Menu" className="wrap flex flex-col border-t border-line py-3 lg:hidden">
            {links.map(([to, name]) => <NavLink key={to} to={to} className={navClass}>{name}</NavLink>)}
            {user ? <>
              <NavLink to={HOME[user.role][0]} className={navClass}><ClipboardList size={18} className="mr-2 inline" />{HOME[user.role][1]}</NavLink>
              {!isStaff && <NavLink to="/profile" className={navClass}><User size={18} className="mr-2 inline" />Profile and addresses</NavLink>}
              <button type="button" onClick={signOut} className="rounded-lg px-3 py-2 text-left font-semibold"><LogOut size={18} className="mr-2 inline" />Sign out</button>
            </> : <NavLink to="/login" className={navClass}>Sign in</NavLink>}
          </nav>
        )}
      </header>
      <main id="main" className="flex-1"><ErrorBoundary resetKey={pathname}><Suspense fallback={<Spinner />}><Outlet /></Suspense></ErrorBoundary></main>
      {!isStaff && (
        <nav aria-label="Quick menu" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {[['/', 'Home', House], ['/water', 'Water', Droplet], ['/tankers', 'Tankers', Truck], ['/orders', 'Orders', ClipboardList], user ? ['/profile', 'Account', User] : ['/login', 'Sign in', User]].map(([to, name, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${isActive ? 'text-brand' : 'text-soft'}`}><Icon size={21} />{name}</NavLink>))}
        </nav>
      )}
      <LocationDialog />
      <Assistant raised={!isStaff} />
      <footer className={`mt-16 bg-ink text-sky-100 ${isStaff ? '' : 'pb-16 lg:pb-0'}`}>
        <div className="wrap grid gap-8 py-10 text-[15px] sm:grid-cols-[1.4fr_1fr_1fr]">
          <div><Logo light /><p className="mt-3 max-w-xs">One Platform. Every Water Need.</p><p className="mt-2 max-w-xs text-sm text-sky-200/80">A Frigga Cloud Labs marketplace. Water is sold and delivered by independent suppliers across India.</p></div>
          <nav aria-label="Services" className="flex flex-col gap-2"><Link to="/water">Drinking water</Link><Link to="/tankers">Water tankers</Link>{!isStaff && <><Link to="/orders">Track an order</Link><Link to="/become-a-supplier">Become a supplier</Link></>}</nav>
          <nav aria-label="Help and policies" className="flex flex-col gap-2"><Link to="/contact">Contact and support</Link><Link to="/privacy">Privacy policy</Link><Link to="/terms">Terms and conditions</Link><Link to="/refunds">Cancellation and refunds</Link>{support.phone && <a href={`tel:${support.phone}`}>{support.phone}</a>}</nav>
        </div>
      </footer>
    </div>
  );
}

/** Sidebar layout shared by the supplier portal and the admin panel. */
export function Dashboard({ title, links }) {
  return (
    <div className="wrap grid gap-6 py-6 lg:grid-cols-[13rem_1fr]">
      <nav aria-label={title} className="flex gap-1 overflow-x-auto lg:sticky lg:top-24 lg:flex-col lg:self-start">
        {links.map(([to, name, Icon]) => <NavLink key={to} to={to} end={to.split('/').length === 2} className={({ isActive }) => `flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2.5 text-[15px] font-semibold ${isActive ? 'bg-sky-100 text-deep' : 'text-soft hover:bg-mist hover:text-ink'}`}><Icon size={18} />{name}</NavLink>)}
      </nav>
      <div className="min-w-0"><Suspense fallback={<Spinner />}><Outlet /></Suspense></div>
    </div>
  );
}
