import { lazy, StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary, Fail, reloadForNewVersion } from './components/ErrorBoundary.jsx';
import { Layout } from './components/Layout.jsx';
import { Button, Spinner } from './components/ui.jsx';
import { AuthProvider, CartProvider, ConfigProvider, LiveProvider, LocationProvider, ToastProvider, homeOf, useAuth } from './context/index.jsx';
import './index.css';
import Drive from './pages/Drive.jsx';
import { ForgotPassword, Login, Register, ResetPassword, SupplierRegister, VerifyEmail } from './pages/Auth.jsx';
import Cart from './pages/customer/Cart.jsx';
import Orders, { OrderDetail } from './pages/customer/Orders.jsx';
import Profile from './pages/customer/Profile.jsx';
import Home from './pages/Home.jsx';
import { Contact, NotFound, Privacy, Refunds, Terms } from './pages/Info.jsx';
import Suppliers, { SupplierDetail } from './pages/Suppliers.jsx';
import Tankers from './pages/Tankers.jsx';
import Water from './pages/Water.jsx';

// Customers never download the supplier or admin code.
const part = (load) => (name) => lazy(() => load().then((m) => ({ default: m[name] })));
const sup = part(() => import('./pages/supplier/index.jsx'));
const adm = part(() => import('./pages/admin/index.jsx'));
const S = { Layout: sup('SupplierLayout'), Overview: sup('Overview'), Orders: sup('SupplierOrders'), Products: sup('SupplierProducts'), Tankers: sup('SupplierTankers'), Drivers: sup('SupplierDrivers'), Complaints: sup('SupplierComplaints'), Profile: sup('SupplierProfile') };
const A = { Layout: adm('AdminLayout'), Overview: adm('AdminOverview'), Suppliers: adm('AdminSuppliers'), Supplier: adm('AdminSupplier'), NewSupplier: adm('AdminNewSupplier'), Tankers: adm('AdminTankers'), Compliance: adm('AdminCompliance'), Orders: adm('AdminOrders'), Complaints: adm('AdminComplaints'), Customers: adm('AdminCustomers'), Payments: adm('AdminPayments'), Audit: adm('AdminAudit') };

/** Convenience only. The API checks the role on every request, so hiding a page is not the security. */
function Require({ role }) {
  const { user, ready } = useAuth();
  const { pathname, search } = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" state={{ from: pathname + search }} replace />;
  return user.role === role ? <Outlet /> : <Navigate to={homeOf(user.role)} replace />;
}
/** Suppliers and admins go straight to their dashboard from the homepage and from addresses that do not exist. */
function OrDashboard({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  return user && user.role !== 'customer' ? <Navigate to={homeOf(user.role)} replace /> : children;
}
const TITLES = [[/^\/drive/, 'Driver'], [/^\/water/, 'Drinking water'], [/^\/tankers/, 'Book a water tanker'], [/^\/suppliers/, 'Suppliers near you'], [/^\/orders/, 'My orders'], [/^\/cart/, 'Cart'], [/^\/supplier/, 'Supplier dashboard'], [/^\/admin/, 'Admin'], [/^\/login/, 'Sign in'], [/^\/register/, 'Create account'], [/^\/become/, 'Become a supplier'], [/^\/privacy/, 'Privacy policy'], [/^\/terms/, 'Terms'], [/^\/refunds/, 'Refund policy'], [/^\/contact/, 'Contact']];
const homeTitle = document.title;
function Titles() {
  const { pathname } = useLocation();
  useEffect(() => { const t = TITLES.find(([re]) => re.test(pathname)); document.title = t ? `${t[1]} | Frigga Aqua` : homeTitle; }, [pathname]);
  return null;
}

// Chrome's page translation swaps text nodes behind React's back, and React then fails removing a node that has
// moved. Skipping those moves keeps the page alive for people who read it in Hindi, Kannada or any other language.
for (const method of ['removeChild', 'insertBefore']) {
  const original = Node.prototype[method];
  Node.prototype[method] = function guarded(...args) {
    const child = method === 'removeChild' ? args[0] : args[1];
    if (child && child.parentNode !== this) return method === 'removeChild' ? args[0] : original.call(this, args[0], null);
    return original.apply(this, args);
  };
}
window.addEventListener('vite:preloadError', (e) => { if (reloadForNewVersion()) e.preventDefault(); });

createRoot(document.getElementById('root')).render(
  <StrictMode><ErrorBoundary><BrowserRouter><ToastProvider>
    <ConfigProvider fallback={(waking) => <Spinner text={waking ? 'Waking up the server. After a quiet spell this can take a minute.' : 'Starting Frigga Aqua'} />} failed={(e, retry) => <Fail message={e.message} retry={retry} />}>
      <AuthProvider><LiveProvider><LocationProvider><CartProvider><Titles />
        <Routes><Route path="drive/:token" element={<Drive />} /><Route element={<Layout />}>
          <Route index element={<OrDashboard><Home /></OrDashboard>} /><Route path="water" element={<Water />} /><Route path="tankers" element={<Tankers />} /><Route path="suppliers" element={<Suppliers />} /><Route path="suppliers/:id" element={<SupplierDetail />} />
          <Route path="login" element={<Login />} /><Route path="register" element={<Register />} /><Route path="become-a-supplier" element={<SupplierRegister />} />
          <Route path="forgot-password" element={<ForgotPassword />} /><Route path="reset-password" element={<ResetPassword />} /><Route path="verify-email" element={<VerifyEmail />} />
          <Route path="privacy" element={<Privacy />} /><Route path="terms" element={<Terms />} /><Route path="refunds" element={<Refunds />} /><Route path="contact" element={<Contact />} />
          <Route element={<Require role="customer" />}><Route path="cart" element={<Cart />} /><Route path="orders" element={<Orders />} /><Route path="orders/:kind/:id" element={<OrderDetail />} /><Route path="profile" element={<Profile />} /></Route>
          <Route element={<Require role="supplier" />}><Route path="supplier" element={<S.Layout />}><Route index element={<S.Overview />} /><Route path="orders" element={<S.Orders />} /><Route path="products" element={<S.Products />} /><Route path="tankers" element={<S.Tankers />} /><Route path="drivers" element={<S.Drivers />} /><Route path="complaints" element={<S.Complaints />} /><Route path="profile" element={<S.Profile />} /></Route></Route>
          <Route element={<Require role="admin" />}><Route path="admin" element={<A.Layout />}><Route index element={<A.Overview />} /><Route path="suppliers" element={<A.Suppliers />} /><Route path="suppliers/new" element={<A.NewSupplier />} /><Route path="suppliers/:id" element={<A.Supplier />} /><Route path="tankers" element={<A.Tankers />} /><Route path="compliance" element={<A.Compliance />} /><Route path="orders" element={<A.Orders />} /><Route path="complaints" element={<A.Complaints />} /><Route path="customers" element={<A.Customers />} /><Route path="payments" element={<A.Payments />} /><Route path="audit" element={<A.Audit />} /></Route></Route>
          <Route path="*" element={<OrDashboard><NotFound /></OrDashboard>} />
        </Route></Routes>
      </CartProvider></LocationProvider></LiveProvider></AuthProvider>
    </ConfigProvider>
  </ToastProvider></BrowserRouter></ErrorBoundary></StrictMode>,
);
