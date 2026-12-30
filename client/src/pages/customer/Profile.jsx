import { Plus } from 'lucide-react';
import { useState } from 'react';
import { AddressForm } from '../../components/AddressForm.jsx';
import { AddressText } from '../../components/order.jsx';
import { Badge, Button, Field, FormError, Note, PageTitle, useAction, useForm } from '../../components/ui.jsx';
import { useAuth, useConfig, useToast } from '../../context/index.jsx';
import { api } from '../../lib/api.js';

export function PasswordForm() {
  const { changePassword } = useAuth();
  const toast = useToast();
  const f = useForm({ currentPassword: '', newPassword: '' }, async (v) => { await changePassword(v); f.setValues({ currentPassword: '', newPassword: '' }); toast('Password changed. Other devices have been signed out.', 'success'); });
  return (
    <form onSubmit={f.submit} className="card space-y-4 p-5"><h2 className="text-lg font-bold">Change password</h2>
      <Field label="Current password"><input type="password" required autoComplete="current-password" {...f.bind('currentPassword')} /></Field>
      <Field label="New password" hint="At least 8 characters with a letter and a number" error={f.errors.newPassword}><input type="password" required autoComplete="new-password" {...f.bind('newPassword')} /></Field>
      <FormError>{f.errors.form}</FormError><Button type="submit" variant="secondary" busy={f.busy}>Change password</Button></form>
  );
}

export function VerifyEmailNote() {
  const { user } = useAuth();
  const { email } = useConfig();
  const { busy, run } = useAction();
  if (user.emailVerified || !email) return null;
  return <Note tone="amber" className="mb-6">Your email is not verified yet. <button type="button" disabled={Boolean(busy)} className="font-semibold underline" onClick={() => run('v', async () => { const { sent } = await api.post('/auth/resend-verification'); if (!sent) throw new Error('The email could not be sent. Please try again later.'); }, 'Verification email sent')}>Send the link again</button></Note>;
}

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(null);
  const f = useForm({ name: user.name, phone: user.phone.slice(3) }, async (v) => { setUser(await api.put('/customer/profile', v)); toast('Profile saved', 'success'); });
  return (
    <div className="wrap max-w-4xl py-8">
      <PageTitle>Profile</PageTitle><VerifyEmailNote />
      <div className="grid gap-6 md:grid-cols-2">
        <section className="card p-5 md:col-span-2"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Delivery addresses</h2><Button small variant="secondary" onClick={() => setEditing('new')}><Plus size={16} />Add</Button></div>
          {user.addresses.length ? <ul className="divide-y divide-line">{user.addresses.map((a) => <li key={a._id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="min-w-0 flex-1"><b className="mr-2">{a.label}</b>{a.isDefault && <Badge tone="blue">Default</Badge>}<span className="block text-[15px] text-soft"><AddressText a={a} /></span></span><span className="flex gap-1"><Button small variant="ghost" onClick={() => setEditing(a)}>Edit</Button><Button small variant="ghost" busy={busy === a._id} onClick={() => run(a._id, async () => setUser({ ...user, addresses: await api.delete(`/customer/addresses/${a._id}`) }), 'Address removed')}>Remove</Button></span></li>)}</ul> : <p className="text-soft">No addresses yet. Add one to order faster.</p>}
        </section>
        <form onSubmit={f.submit} className="card space-y-4 p-5"><h2 className="text-lg font-bold">Your details</h2>
          <Field label="Name" error={f.errors.name}><input required autoComplete="name" {...f.bind('name')} /></Field>
          <Field label="Mobile number" error={f.errors.phone}><input required type="tel" autoComplete="tel-national" {...f.bind('phone')} /></Field>
          <Field label="Email"><input disabled value={user.email} readOnly /></Field>
          <FormError>{f.errors.form}</FormError><Button type="submit" busy={f.busy}>Save</Button></form>
        <PasswordForm />
      </div>
      {editing && <AddressForm address={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast('Address saved', 'success'); }} />}
    </div>
  );
}
