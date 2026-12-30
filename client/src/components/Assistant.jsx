import { MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, useDeliveryLocation } from '../context/index.jsx';
import { api } from '../lib/api.js';

const START = { from: 'app', reply: 'Hello! I can tell you where your order is, how long it will take, and answer questions about prices, tankers, payments and refunds.', links: [], suggestions: ['Where is my order?', 'Price of 20L can', '5000 litre tanker price', 'Can I drink tanker water?'] };

/** Chat help. Every answer comes from the server, which reads it from the database. */
export function Assistant({ raised }) {
  const { user } = useAuth();
  const { location } = useDeliveryLocation();
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState([START]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const input = useRef(null);
  const toggle = useRef(null);
  // A new person at the same browser must not see the last one's answers.
  useEffect(() => { setLog([START]); }, [user?._id]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [log, busy, open]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  const close = () => { setOpen(false); toggle.current?.focus(); };

  const send = async (message) => {
    if (!message.trim() || busy) return;
    setText('');
    setLog((l) => [...l, { from: 'me', reply: message }]);
    setBusy(true);
    try {
      const a = await api.post('/assistant', { message: message.trim(), ...(location && { lat: location.lat, lng: location.lng }) });
      setLog((l) => [...l, { from: 'app', ...a }]);
    } catch (e) {
      setLog((l) => [...l, { from: 'app', reply: e.message, links: [], suggestions: [message] }]);
    } finally { setBusy(false); }
  };
  const last = log.at(-1);
  return (
    <>
      <button ref={toggle} type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Close chat' : 'Ask Frigga Aqua'} className={`fixed right-4 z-40 ${raised ? 'bottom-20 lg:bottom-4' : 'bottom-4'} flex items-center gap-2 rounded-full bg-brand p-3.5 font-semibold text-white shadow-lg ring-2 ring-white hover:bg-deep`}>{open ? <X size={24} /> : <><MessageCircle size={24} /><span className="hidden pr-1 sm:inline">Ask us</span></>}</button>
      {open && (
        <section role="dialog" aria-label="Chat with Frigga Aqua" onKeyDown={(e) => { if (e.key === 'Escape') close(); }} className={`fixed inset-x-3 z-40 ${raised ? 'bottom-36 h-[min(34rem,calc(100dvh-11rem))] lg:bottom-20 lg:h-[min(34rem,calc(100dvh-7rem))]' : 'bottom-20 h-[min(34rem,calc(100dvh-7rem))]'} flex flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl sm:left-auto sm:w-96`}>
          <header className="flex items-center gap-3 bg-deep px-4 py-3 text-white"><img src="/favicon.svg" alt="" width="32" className="rounded-lg ring-1 ring-white/30" /><div><h2 className="font-bold leading-tight">Ask Frigga Aqua</h2><p className="text-sm text-sky-100">Automatic answers from live app data</p></div></header>
          <div className="flex-1 space-y-3 overflow-y-auto p-4" role="log" aria-live="polite">
            {log.map((m, i) => (
              <div key={i} className={m.from === 'me' ? 'flex justify-end' : ''}>
                <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[15px] ${m.from === 'me' ? 'bg-brand text-white' : 'bg-mist'}`}><p className="whitespace-pre-line [overflow-wrap:anywhere]">{m.reply}</p>
                  {m.links?.length > 0 && <p className="mt-2 flex flex-wrap gap-2">{m.links.map((l) => <Link key={l.to} to={l.to} onClick={() => { if (window.innerWidth < 640) setOpen(false); }} className="rounded-lg border border-line bg-white px-2.5 py-1 text-sm font-semibold text-brand">{l.label}</Link>)}</p>}</div>
              </div>))}
            {busy && <p className="text-sm text-soft">Checking</p>}
            {!busy && last.suggestions?.length > 0 && <div className="flex flex-wrap gap-1.5">{last.suggestions.map((s) => <button key={s} type="button" onClick={() => send(s)} className="rounded-lg border border-line px-2.5 py-1.5 text-left text-sm font-medium text-deep hover:bg-mist">{s}</button>)}</div>}
            <span ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex gap-2 border-t border-line p-3"><input ref={input} className="input" aria-label="Your question" placeholder="Where is my water?" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /><button type="submit" aria-label="Send" disabled={busy || !text.trim()} className="rounded-lg bg-brand px-3 text-white disabled:opacity-50"><Send size={18} /></button></form>
        </section>
      )}
    </>
  );
}
