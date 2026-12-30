import { useAuth, useConfig } from '../context/index.jsx';
import { api } from '../lib/api.js';
import { PointPicker } from './maps.jsx';
import { Button, Check, Field, FormError, Modal, useForm } from './ui.jsx';

export function AddressForm({ address, start, onClose, onSaved }) {
  const { localities } = useConfig();
  const { user, setUser } = useAuth();
  const point = address ? { lat: address.location.coordinates[1], lng: address.location.coordinates[0] } : start ? { lat: start.lat, lng: start.lng } : null;
  const f = useForm({ label: 'Home', line1: '', line2: '', landmark: '', locality: '', pincode: '', isDefault: false, ...address, point }, async ({ point: p, ...v }) => {
    if (!p) throw new Error('Set the exact location on the map');
    const body = { label: v.label, line1: v.line1, line2: v.line2 || undefined, landmark: v.landmark || undefined, locality: v.locality, pincode: v.pincode, isDefault: v.isDefault, lat: p.lat, lng: p.lng };
    const addresses = address ? await api.put(`/customer/addresses/${address._id}`, body) : await api.post('/customer/addresses', body);
    setUser({ ...user, addresses });
    onSaved(addresses, address?._id ?? addresses.at(-1)._id);
  });
  return (
    <Modal title={address ? 'Edit address' : 'Add a delivery address'} onClose={onClose}>
      <form onSubmit={f.submit} className="space-y-4">
        <PointPicker value={f.values.point} onChange={(p) => f.setValues((v) => ({ ...v, point: p }))} />
        <Field label="Flat, house or building" error={f.errors.line1}><input required {...f.bind('line1')} autoComplete="address-line1" /></Field>
        <Field label="Street or area (optional)"><input {...f.bind('line2')} autoComplete="address-line2" /></Field>
        <Field label="Landmark (optional)"><input {...f.bind('landmark')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Locality" error={f.errors.locality}><select required {...f.bind('locality')}><option value="">Choose</option>{localities.map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Field label="PIN code" error={f.errors.pincode}><input required inputMode="numeric" maxLength={6} {...f.bind('pincode')} autoComplete="postal-code" /></Field>
        </div>
        <Field label="Save as"><input required maxLength={30} {...f.bind('label')} /></Field>
        <Check {...f.bindCheck('isDefault')}>Use as my default address</Check>
        <FormError>{f.errors.form}</FormError>
        <Button type="submit" className="w-full" busy={f.busy}>Save address</Button>
      </form>
    </Modal>
  );
}
