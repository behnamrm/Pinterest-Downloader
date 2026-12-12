/*
 * Shared settings, theme and recent-downloads helpers.
 * Loaded by the service worker, content script, popup, options page and Node tests.
 */
(function (root) {
  'use strict';

  const DEFAULTS = Object.freeze({
    folder: 'Pinterest',     // sub-folder inside Chrome's Downloads folder ('' = Downloads itself)
    saveAs: false,           // ask where to save each file
    theme: 'system',         // 'system' | 'light' | 'dark'
    hoverPopup: true,        // show the download popup when hovering a video
    hoverPhotos: false,      // show the download popup when hovering a photo (opt-in)
    keepHistory: true        // remember recent downloads in the popup
  });
  const RECENT_KEY = 'recentDownloads';
  const RECENT_LIMIT = 30;

  /** Make a user-typed folder safe for chrome.downloads (relative, no "..", no illegal chars). */
  function sanitizeFolder(input) {
    return String(input == null ? '' : input)
      .replace(/\\/g, '/')
      .split('/')
      .map((part) => part
        .replace(/[\u0000-\u001f\u007f<>:"|?*~]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^[.\s]+|[.\s]+$/g, ''))
      .filter((part) => part && part !== '..' && part !== '.')
      .map((part) => (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(part) ? `_${part}` : part).slice(0, 60))
      .slice(0, 5)
      .join('/');
  }

  function normalize(raw) {
    const s = { ...DEFAULTS, ...(raw || {}) };
    // Migrate v1.0 setting { subfolder: false } -> folder ''.
    if (raw && raw.folder === undefined && raw.subfolder === false) s.folder = '';
    delete s.subfolder;
    s.folder = sanitizeFolder(s.folder);
    if (!['system', 'light', 'dark'].includes(s.theme)) s.theme = 'system';
    s.saveAs = !!s.saveAs;
    s.hoverPopup = s.hoverPopup !== false;
    s.hoverPhotos = s.hoverPhotos === true;
    s.keepHistory = s.keepHistory !== false;
    return s;
  }

  async function load() {
    try {
      return normalize(await chrome.storage.sync.get(null));
    } catch {
      return normalize({});
    }
  }

  async function save(patch) {
    const next = normalize({ ...(await load()), ...patch });
    await chrome.storage.sync.set(next);
    return next;
  }

  /** One-time upgrade of v1.0 settings ({ subfolder }) — only writes when there is something to migrate. */
  async function migrate() {
    const raw = await chrome.storage.sync.get(null);
    if (!raw || !('subfolder' in raw)) return false;
    await chrome.storage.sync.set(normalize(raw));
    await chrome.storage.sync.remove('subfolder');
    return true;
  }

  /** Resolve 'system' to 'light' | 'dark'. */
  function effectiveTheme(theme) {
    if (theme === 'light' || theme === 'dark') return theme;
    try {
      return root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }

  /** Set data-theme on an element (defaults to <html>) and keep it in sync with settings and the OS. */
  function bindTheme(el) {
    const target = el || (root.document && root.document.documentElement);
    if (!target) return;
    let current = 'system';
    const apply = () => { target.dataset.theme = effectiveTheme(current); };
    load().then((s) => { current = s.theme; apply(); });
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'sync' && changes.theme) { current = changes.theme.newValue || 'system'; apply(); }
      });
      root.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', apply);
    } catch { /* not in a page */ }
    apply();
  }

  async function getRecent() {
    try {
      const data = await chrome.storage.local.get(RECENT_KEY);
      return Array.isArray(data[RECENT_KEY]) ? data[RECENT_KEY] : [];
    } catch {
      return [];
    }
  }

  async function addRecent(entry) {
    const list = await getRecent();
    const next = [entry, ...list.filter((e) => e.downloadId !== entry.downloadId)].slice(0, RECENT_LIMIT);
    await chrome.storage.local.set({ [RECENT_KEY]: next });
    return next;
  }

  async function removeRecent(downloadId) {
    const list = (await getRecent()).filter((e) => e.downloadId !== downloadId);
    await chrome.storage.local.set({ [RECENT_KEY]: list });
    return list;
  }

  async function clearRecent() {
    await chrome.storage.local.set({ [RECENT_KEY]: [] });
  }

  function formatBytes(n) {
    if (!n || n < 0) return '';
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  }

  function formatDuration(ms) {
    if (!ms) return '';
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function timeAgo(ts, now) {
    const s = Math.max(0, Math.round(((now || Date.now()) - ts) / 1000));
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    const d = Math.floor(s / 86400);
    return d === 1 ? 'yesterday' : `${d} days ago`;
  }

  const api = {
    DEFAULTS, RECENT_KEY, RECENT_LIMIT,
    sanitizeFolder, normalize, load, save, migrate, effectiveTheme, bindTheme,
    getRecent, addRecent, removeRecent, clearRecent,
    formatBytes, formatDuration, timeAgo
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PvdSettings = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
