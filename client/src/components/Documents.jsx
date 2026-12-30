import { FileText, Upload } from 'lucide-react';
import { useState } from 'react';
import { useConfig, useToast } from '../context/index.jsx';
import { api, openPrivateFile } from '../lib/api.js';
import { dateOnly } from '../lib/format.js';
import { Button, Field, FormError, Status, useAction, useForm } from './ui.jsx';

/** Lists uploaded documents. Pass onReview to show the admin controls. */
export function DocumentList({ documents, onReview }) {
  const { documentTypes } = useConfig();
  const { busy, run } = useAction();
  const [note, setNote] = useState({});
  if (!documents.length) return <p className="text-soft">No documents uploaded yet.</p>;
  return (
    <ul className="divide-y divide-line">{[...documents].reverse().map((d) => (
      <li key={d._id} className="py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><FileText size={18} className="text-brand" /><b>{documentTypes[d.type]}</b><Status value={d.status} /><Button small variant="ghost" busy={busy === d.file} onClick={() => run(d.file, () => openPrivateFile(d.file))}>View</Button></div>
        <p className="text-sm text-soft">{[d.number && `No. ${d.number}`, d.expiresAt && `Valid until ${dateOnly(d.expiresAt)}`, `Uploaded ${dateOnly(d.createdAt)}`].filter(Boolean).join(', ')}</p>
        {d.reviewNote && <p className="text-sm">Note: {d.reviewNote}</p>}
        {onReview && <div className="mt-2 flex flex-wrap gap-2"><input className="input !w-56 !py-1.5 text-sm" aria-label={`Note for ${documentTypes[d.type]}`} placeholder="Reason, needed to reject" value={note[d._id] ?? ''} onChange={(e) => setNote({ ...note, [d._id]: e.target.value })} />
          {d.status !== 'verified' && <Button small busy={busy === `${d._id}v`} onClick={() => run(`${d._id}v`, () => onReview(d._id, { status: 'verified', note: note[d._id] || undefined }), 'Document verified')}>Verify</Button>}
          {d.status !== 'rejected' && <Button small variant="secondary" disabled={!note[d._id]} busy={busy === `${d._id}r`} onClick={() => run(`${d._id}r`, () => onReview(d._id, { status: 'rejected', note: note[d._id] }), 'Document rejected')}>Reject</Button>}</div>}
      </li>))}
    </ul>
  );
}

export function DocumentUpload({ url, types, onDone }) {
  const { documentTypes } = useConfig();
  const toast = useToast();
  const [fileKey, setFileKey] = useState(0);
  const f = useForm({ type: types[0], number: '', expiresAt: '', file: null }, async (v) => {
    if (!v.file) throw new Error('Choose a file');
    const body = new FormData();
    body.append('type', v.type);
    if (v.number) body.append('number', v.number);
    if (v.expiresAt) body.append('expiresAt', new Date(`${v.expiresAt}T23:59:59+05:30`).toISOString());
    body.append('file', v.file);
    onDone(await api.post(url, body));
    f.setValues((x) => ({ ...x, number: '', expiresAt: '', file: null }));
    setFileKey((k) => k + 1);
    toast('Document uploaded. We will review it.', 'success');
  });
  return (
    <form onSubmit={f.submit} className="grid gap-3 rounded-xl bg-mist p-4 sm:grid-cols-2">
      <Field label="Document"><select {...f.bind('type')}>{types.map((t) => <option key={t} value={t}>{documentTypes[t]}</option>)}</select></Field>
      <Field label="Document number (optional)"><input {...f.bind('number')} /></Field>
      <Field label="Valid until" hint="Leave empty if it does not expire" error={f.errors.expiresAt}><input type="date" {...f.bind('expiresAt')} /></Field>
      <Field label="File" hint="JPG, PNG, WebP or PDF, up to 5 MB"><input key={fileKey} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => f.setValues((v) => ({ ...v, file: e.target.files[0] }))} /></Field>
      <div className="space-y-2 sm:col-span-2"><FormError>{f.errors.form}</FormError><Button type="submit" small busy={f.busy}><Upload size={16} />Upload</Button></div>
    </form>
  );
}
