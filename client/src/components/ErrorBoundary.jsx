import { Component } from 'react';
import { Button } from './ui.jsx';

// After a new version goes live, a tab opened earlier still asks for the old code files, which are gone.
const STALE = /dynamically imported module|Importing a module script failed|Failed to fetch dynamically|ChunkLoadError|valid JavaScript MIME type/i;
const RELOADED = 'fa_reloaded_at';

/** Loads the new version, at most once a minute so that a real fault can never cause a reload loop. */
export function reloadForNewVersion() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}

export const Fail = ({ message, retry, children }) => <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center"><img src="/favicon.svg" alt="" width="56" /><p className="max-w-sm text-lg font-semibold">{message}</p><div className="flex flex-wrap justify-center gap-3"><Button onClick={retry}>Try again</Button>{children}</div></div>;

/** Contains a fault to the page it happened on. The header and menu keep working, and moving to another page clears it. */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) {
    if (STALE.test(error?.message) && reloadForNewVersion()) return;
    console.error(error, info.componentStack);
  }

  componentDidUpdate(before) { if (this.state.error && before.resetKey !== this.props.resetKey) this.setState({ error: null }); }

  render() {
    if (!this.state.error) return this.props.children;
    // Trying again redraws the page with fresh data. Only a second failure needs a full reload.
    const retry = () => { if (this.tried) window.location.reload(); else { this.tried = true; this.setState({ error: null }); } };
    return <Fail message="Something went wrong on this page. Your saved data is safe." retry={retry}><Button variant="secondary" onClick={() => { window.location.href = '/'; }}>Go to the home page</Button></Fail>;
  }
}
