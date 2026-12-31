import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PlaceFields } from '../components/AddressForm.jsx';
import { PointPicker } from '../components/maps.jsx';
import { Button, Check, Field, FormError, Note, Spinner, useForm } from '../components/ui.jsx';
import { useAuth, useConfig } from '../context/index.jsx';
import { placeAt } from '../lib/places.js';
import { api } from '../lib/api.js';
import { label } from '../lib/format.js';

const Shell = ({ title, sub, children, wide }) => <div className={`mx-auto w-full px-4 py-10 ${wide ? 'max-w-2xl' : 'max-w-md'}`}><h1 className="text-3xl font-bold">{title}</h1>{sub && <p className="mt-1.5 text-soft">{sub}</p>}<div className="mt-6">{children}</div></div>;
const home = (role) => ({ supplier: '/supplier', admin: '/admin' }[role] ?? '/');
const PASSWORD_HINT = 'At least 8 characters with a letter and a number';

function useAfterSignIn() {
  const navigate = useNavigate();
  const { state } = useLocation();
  return (user) => navigate(user.role === 'customer' && state?.from ? state.from : home(user.role), { replace: true });
}

const DEMO_ROLES = [['customer', 'Customer', 'Order water and track it'], ['supplier', 'Supplier', 'Accept and deliver orders'], ['admin', 'Admin', 'Verify and manage']];
function DemoSignIn({ onDone }) {
  const { demoLogin } = useAuth();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const open = async (role) => {
    setBusy(role); setError('');
    try { onDone(await demoLogin(role)); } catch (e) { setError(e.message); setBusy(''); }
  };
  return (
    <section aria-labelledby="demo-title" className="card mb-6 p-4">
      <h2 id="demo-title" className="font-bold">Try the demo</h2><p className="mb-3 text-sm text-soft">One tap, no password needed.</p>
      <div className="space-y-2">{DEMO_ROLES.map(([role, name, text]) => <Button key={role} variant="secondary" className="w-full" busy={busy === role} disabled={Boolean(busy)} onClick={() => open(role)}>{name}<span className="font-normal text-soft">{text}</span></Button>)}</div>
      <FormError>{error}</FormError>
    </section>
  );
}

export function Login() {
  const { demo } = useConfig();
  const { user, login } = useAuth();
  const { state } = useLocation();
  const done = useAfterSignIn();
  const f = useForm({ email: '', password: '' }, async (v) => done(await login(v)));
  if (user && !f.busy) return <Navigate to={(user.role === 'customer' && state?.from) || home(user.role)} replace />;
  return (
    <Shell title="Sign in" sub="For customers, suppliers and administrators.">
      {demo && <DemoSignIn onDone={done} />}
      <form onSubmit={f.submit} className="space-y-4">
        <Field label="Email" error={f.errors.email}><input type="email" required autoComplete="email" {...f.bind('email')} /></Field>
        <Field label="Password"><input type="password" required autoComplete="current-password" {...f.bind('password')} /></Field>
        <FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy}>Sign in</Button>
      </form>
      <p className="mt-4"><Link to="/forgot-password" className="font-semibold text-brand">Forgot password?</Link></p>
      <p className="mt-6 border-t border-line pt-5">New here? <Link to="/register" state={state} className="font-semibold text-brand">Create an account</Link>, or <Link to="/become-a-supplier" className="font-semibold text-brand">become a supplier</Link></p>
    </Shell>
  );
}

export function Register() {
  const { register } = useAuth();
  const { state } = useLocation();
  const done = useAfterSignIn();
  const f = useForm({ name: '', email: '', phone: '', password: '' }, async (v) => done(await register(v)), { draft: 'register' });
  return (
    <Shell title="Create your account">
      <div className="mb-6 grid grid-cols-2 gap-3" role="group" aria-label="Account type"><span aria-current="true" className="rounded-xl border-2 border-brand bg-mist p-3"><b className="block">Customer</b><span className="text-sm text-soft">I need water</span></span><Link to="/become-a-supplier" className="rounded-xl border-2 border-line p-3 hover:border-brand"><b className="block">Supplier</b><span className="text-sm text-soft">I sell or deliver water</span></Link></div>
      <form onSubmit={f.submit} className="space-y-4">
        <Field label="Full name" error={f.errors.name}><input required autoComplete="name" {...f.bind('name')} /></Field>
        <Field label="Email" error={f.errors.email}><input type="email" required autoComplete="email" {...f.bind('email')} /></Field>
        <Field label="Mobile number" hint="The supplier uses this to reach you about a delivery" error={f.errors.phone}><input type="tel" required autoComplete="tel-national" placeholder="98765 43210" {...f.bind('phone')} /></Field>
        <Field label="Password" hint={PASSWORD_HINT} error={f.errors.password}><input type="password" required autoComplete="new-password" {...f.bind('password')} /></Field>
        <FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy}>Create account</Button>
        <p className="text-sm text-soft">By creating an account you agree to the <Link to="/terms" className="underline">terms</Link> and <Link to="/privacy" className="underline">privacy policy</Link>.</p>
      </form>
      <p className="mt-6 border-t border-line pt-5">Have an account? <Link to="/login" state={state} className="font-semibold text-brand">Sign in</Link></p>
    </Shell>
  );
}

/** The business details, for a supplier joining by themselves or an admin adding one. */
export function SupplierForm({ onSubmit, byAdmin }) {
  const { states } = useConfig();
  const f = useForm({ ownerName: '', businessName: '', email: '', phone: '', password: '', address: '', locality: '', city: '', state: '', businessType: 'individual', drinkingWater: false, tankerWater: false, serviceRadiusKm: 8, point: null }, async ({ point, drinkingWater, tankerWater, ...v }) => {
    if (!drinkingWater && !tankerWater) throw new Error('Choose at least one service');
    if (!point) throw new Error('Set your business location on the map');
    await onSubmit({ ...v, serviceRadiusKm: Number(v.serviceRadiusKm), services: { drinkingWater, tankerWater }, lat: point.lat, lng: point.lng });
  }, { draft: byAdmin ? 'admin-supplier' : 'supplier' });
  return (
      <form onSubmit={f.submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Owner name" error={f.errors.ownerName}><input required autoComplete="name" {...f.bind('ownerName')} /></Field>
          <Field label="Business name" error={f.errors.businessName}><input required autoComplete="organization" {...f.bind('businessName')} /></Field>
          <Field label="Email" error={f.errors.email}><input type="email" required autoComplete="email" {...f.bind('email')} /></Field>
          <Field label="Mobile number" error={f.errors.phone}><input type="tel" required autoComplete="tel-national" {...f.bind('phone')} /></Field>
          <Field label={byAdmin ? "First password" : "Password"} hint={byAdmin ? "Give this to the supplier. They can change it after signing in." : PASSWORD_HINT} error={f.errors.password}><input type={byAdmin ? "text" : "password"} required autoComplete="new-password" {...f.bind('password')} /></Field>
          <Field label="Business type"><select {...f.bind('businessType')}>{['individual', 'partnership', 'company', 'other'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></Field>
          <Field label="Business address" error={f.errors.address}><input required autoComplete="street-address" {...f.bind('address')} /></Field>
          <PlaceFields f={f} />
        </div>
        <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium">What do you supply?</legend><Check {...f.bindCheck('drinkingWater')}>Drinking water in sealed cans and bottles</Check><Check {...f.bindCheck('tankerWater')}>Water tankers</Check></fieldset>
        <Field label="How far do you deliver, in km?"><input type="number" min="1" max="40" required {...f.bind('serviceRadiusKm')} /></Field>
        <div><p className="mb-2 text-sm font-medium">Exact business location</p><PointPicker value={f.values.point} onChange={(p) => f.setValues((v) => placeAt(states, v, p))} /></div>
        <FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy}>{byAdmin ? 'Add supplier' : 'Register business'}</Button>
      </form>
  );
}

export function SupplierRegister() {
  const { registerSupplier } = useAuth();
  const { documentTypes, requiredDocuments } = useConfig();
  const navigate = useNavigate();
  const names = (list) => list.map((t) => documentTypes[t]).join(', ');
  return (
    <Shell wide title="Become a supplier" sub="Customers will not see your business until our team has verified your documents.">
      <Note className="mb-6"><p className="font-semibold">Documents to keep ready</p><p>{names(requiredDocuments.supplier.all)}.</p><p>For drinking water: {names(requiredDocuments.supplier.drinkingWater)}.</p><p>For each tanker: {names(requiredDocuments.tanker)}. A water quality report is needed for any potable claim.</p></Note>
      <SupplierForm onSubmit={async (body) => { await registerSupplier(body); navigate('/supplier/profile', { replace: true }); }} />
    </Shell>
  );
}

export function ForgotPassword() {
  const { support } = useConfig();
  const [result, setResult] = useState(null);
  const f = useForm({ email: '' }, async (v) => setResult(await api.post('/auth/forgot-password', v)));
  return (
    <Shell title="Reset your password" sub="Enter your email and we will send a link that works for one hour.">
      {result ? <Note tone={result.emailConfigured ? 'green' : 'amber'}>{result.emailConfigured ? result.message : `Email is not switched on yet, so no link was sent.${support.email ? ` Contact ${support.email} for help.` : ''}`}</Note>
        : <form onSubmit={f.submit} className="space-y-4"><Field label="Email" error={f.errors.email}><input type="email" required autoComplete="email" {...f.bind('email')} /></Field><FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy}>Send reset link</Button></form>}
    </Shell>
  );
}
export function ResetPassword() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const f = useForm({ password: '' }, async (v) => { await api.post('/auth/reset-password', { ...v, token: params.get('token') ?? '' }); setDone(true); });
  return (
    <Shell title="Choose a new password">
      {done ? <Note tone="green">Password changed. <Link to="/login" className="font-semibold underline">Sign in</Link></Note>
        : <form onSubmit={f.submit} className="space-y-4"><Field label="New password" hint={PASSWORD_HINT} error={f.errors.password}><input type="password" required autoComplete="new-password" {...f.bind('password')} /></Field><FormError>{f.errors.form}</FormError><Button type="submit" className="w-full" busy={f.busy}>Save password</Button></form>}
    </Shell>
  );
}
export function VerifyEmail() {
  const [params] = useSearchParams();
  const { user, setUser } = useAuth();
  const [result, setResult] = useState(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return; // the link works once, and React may run effects twice in development
    sent.current = true;
    api.post('/auth/verify-email', { token: params.get('token') ?? '' }).then(() => { setResult({ ok: true }); if (user) setUser({ ...user, emailVerified: true }); }, (e) => setResult({ error: e.message }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Shell title="Email verification">{!result ? <Spinner text="Checking your link" /> : result.ok ? <Note tone="green">Your email is verified. <Link to="/" className="font-semibold underline">Continue</Link></Note> : <Note tone="red">{result.error}. You can ask for a new one from your profile.</Note>}</Shell>;
}
