// What someone has typed into a form, kept for this browser tab only, so a refresh does not lose it.
// Passwords and files are never kept.
const PREFIX = 'fa_draft:';
const SKIP = /password|file/i;
export const draft = {
  load(name) { try { return JSON.parse(sessionStorage.getItem(PREFIX + name)) ?? {}; } catch { return {}; } },
  save(name, values) { try { sessionStorage.setItem(PREFIX + name, JSON.stringify(Object.fromEntries(Object.entries(values).filter(([k]) => !SKIP.test(k))))); } catch { /* private mode or full */ } },
  clear(name) { try { sessionStorage.removeItem(PREFIX + name); } catch { /* private mode */ } },
  clearAll() { try { Object.keys(sessionStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => sessionStorage.removeItem(k)); } catch { /* private mode */ } },
};
