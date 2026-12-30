import { Button, Note } from '../components/ui.jsx';
import { useConfig } from '../context/index.jsx';

const Page = ({ title, children, draft }) => (
  <article className="wrap max-w-3xl py-10 [&_h2]:mb-2 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-bold [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
    <h1 className="text-3xl font-bold">{title}</h1>
    {draft && <Note tone="amber" className="mt-5">Draft policy. It describes how the platform works today and must be reviewed by a lawyer before launch.</Note>}
    {children}
  </article>
);
function Contact_() {
  const { support } = useConfig();
  const known = support.email || support.phone;
  return known
    ? <ul>{support.email && <li>Email: <a className="font-semibold text-brand" href={`mailto:${support.email}`}>{support.email}</a></li>}{support.phone && <li>Phone: <a className="font-semibold text-brand" href={`tel:${support.phone}`}>{support.phone}</a></li>}{support.address && <li>Address: {support.address}</li>}</ul>
    : <p>Contact details have not been published yet.</p>;
}

export const Contact = () => (
  <Page title="Contact and support">
    <h2>A problem with an order</h2><p>Open the order and choose <b>Raise a complaint</b>. Our team and the supplier both see it, and you will be notified of the outcome.</p><Button to="/orders" className="mt-4">Go to my orders</Button>
    <h2>Anything else</h2><Contact_ />
  </Page>
);
export const Privacy = () => (
  <Page title="Privacy policy" draft>
    <h2>What we collect</h2><ul><li>Your name, email, mobile number and password. The password is stored only as a one-way hash.</li><li>Delivery addresses and the map coordinates you choose for them.</li><li>Orders, bookings, ratings and complaints.</li><li>From suppliers: business details, location, vehicles, drivers and verification documents.</li></ul>
    <h2>Who sees it</h2><ul><li>A supplier sees only your locality, PIN code and distance until they accept your order. After that they see your name, mobile number and address so they can deliver.</li><li>When a driver shares a live location, only that order's customer and supplier can see it. We keep the latest position only and delete it when the delivery ends.</li><li>Reviews show your first name only.</li><li>Verification documents are visible to the supplier who uploaded them and to our administrators.</li><li>Payments are handled by Razorpay. We never receive or store card numbers, CVV or banking passwords.</li><li>Address searches are sent to a map service without your name or account.</li></ul>
    <h2>Cookies and storage</h2><p>We use one essential cookie to keep you signed in. Your browser also remembers your chosen delivery location. There are no advertising cookies.</p>
    <h2>Your choices</h2><p>You can edit your profile and addresses at any time. To request a copy or deletion of your data, contact us.</p><Contact_ />
  </Page>
);
export const Terms = () => (
  <Page title="Terms and conditions" draft>
    <h2>What Frigga Aqua does</h2><p>Frigga Aqua, run by Frigga Cloud Labs, connects customers with independent water suppliers. The supplier sells and delivers the water.</p>
    <h2>Drinking and non-drinking water</h2><ul><li>Only sealed packaged water is sold as drinking water.</li><li>Tanker water is not sold for drinking. A tanker is labelled potable only while an administrator-verified water quality report is in date.</li></ul>
    <h2>Supplier verification</h2><p>We check the documents a supplier gives us before approving them. This is a platform check. It is not a government certification or a guarantee of water quality.</p>
    <h2>Prices and delivery times</h2><ul><li>You see the full price before you order.</li><li>Delivery times are estimates based on distance, preparation time and current orders. They are not guaranteed.</li></ul>
    <h2>Accounts</h2><p>We may suspend accounts that misuse the platform, give false documents or sell unsafe water.</p>
  </Page>
);
export const Refunds = () => (
  <Page title="Cancellation and refund policy" draft>
    <h2>When you can cancel</h2><ul><li>Drinking water: until the supplier starts preparing the order.</li><li>Tankers: until the tanker is dispatched.</li></ul><p>There is no cancellation charge in these cases. After that, please contact support.</p>
    <h2>If the supplier cannot deliver</h2><p>If a supplier declines or cancels, or we cancel an order, any online payment is refunded in full.</p>
    <h2>How refunds work</h2><ul><li>Refunds go to the original payment method through Razorpay. Your bank decides how long it takes to show.</li><li>If you pay after an order has closed, the payment is refunded automatically.</li><li>For cash orders, nothing is charged unless the water is delivered.</li></ul>
    <h2>Quality or quantity problems</h2><p>Raise a complaint from the order page. We review it with the supplier and can refund an online payment where it is justified.</p>
  </Page>
);
export const NotFound = () => <div className="wrap py-20 text-center"><div className="level mx-auto h-28 w-20 rounded-2xl border-2 border-deep/20" aria-hidden="true"><i style={{ height: '12%' }} /></div><h1 className="mt-6 text-3xl font-bold">This page has run dry</h1><p className="mt-2 text-soft">The address may be wrong, or the page may have moved.</p><Button to="/" className="mt-6">Go to the homepage</Button></div>;
