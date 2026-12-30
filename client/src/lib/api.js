import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';
export const http = axios.create({ baseURL, withCredentials: true, timeout: 90000, headers: { 'X-Requested-With': 'FriggaAqua' } });
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });

// Held in memory only. A script injected into the page cannot read a token out of storage.
let accessToken = null;
let onSignedOut = () => {};
export const setAccessToken = (t) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setSignedOutHandler = (fn) => { onSignedOut = fn; };

let refreshing = null;
/** Many requests can fail at once when a token expires. They all share a single refresh call. */
export function refreshSession() {
  refreshing ??= axios.post(`${baseURL}/auth/refresh`, {}, { withCredentials: true, timeout: 30000, headers: { 'X-Requested-With': 'FriggaAqua' } })
    .then(({ data }) => { accessToken = data.data.accessToken; return data.data; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});
http.interceptors.response.use((r) => r, async (error) => {
  const { config, response } = error;
  if (response?.status === 401 && accessToken && !config._retried && !config.url.startsWith('/auth/login')) {
    config._retried = true;
    try {
      await refreshSession();
      return await http(config);
    } catch (e) {
      // Only a definite "no" signs the user out. A network blip does not.
      if (e.response?.status === 401) { accessToken = null; onSignedOut(); }
    }
  }
  // The server is restarting or asleep, or the phone lost signal. Reading again is always safe, so do it quietly.
  const temporary = !response || [502, 503, 504].includes(response.status);
  if (temporary && config?.method === 'get' && (config._attempt ?? 0) < 2) {
    config._attempt = (config._attempt ?? 0) + 1;
    await pause(1200 * config._attempt);
    return http(config);
  }
  const api = response?.data?.error;
  const e = new Error(api?.message ?? (response ? 'Something went wrong. Please try again.' : 'Cannot reach Frigga Aqua. Check your connection.'));
  Object.assign(e, { code: api?.code, details: api?.details, status: response?.status, temporary });
  throw e;
});

const unwrap = (p) => p.then((r) => r.data.data);
export const api = {
  get: (url, params) => unwrap(http.get(url, { params })),
  page: (url, params) => http.get(url, { params }).then((r) => ({ items: r.data.data, meta: r.data.meta })),
  post: (url, body) => unwrap(http.post(url, body ?? {})),
  put: (url, body) => unwrap(http.put(url, body)),
  patch: (url, body) => unwrap(http.patch(url, body)),
  delete: (url) => unwrap(http.delete(url)),
};

/** Opens a private document in a new tab, sending the token in a header instead of the address. */
export async function openPrivateFile(id) {
  const tab = window.open('', '_blank'); // opened first, or the browser blocks it as a pop-up
  try {
    const { data } = await http.get(`/files/${id}`, { responseType: 'blob' });
    const url = URL.createObjectURL(data);
    if (tab) tab.location = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}
