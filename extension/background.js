/* background service worker: resolves pins, starts downloads, keeps the recent list. */
importScripts('lib/resolver.js', 'lib/settings.js');

const R = self.PinVideoResolver;
const S = self.PvdSettings;
const MENU_ID = 'pvd-download';
const CACHE_MS = 10 * 60 * 1000;
const PIN_URL_PATTERNS = [
  '*://*.pinterest.com/pin/*', '*://*.pinterest.ca/pin/*', '*://*.pinterest.co.uk/pin/*',
  '*://*.pinterest.com.au/pin/*', '*://*.pinterest.de/pin/*', '*://*.pinterest.fr/pin/*',
  '*://*.pinterest.es/pin/*', '*://*.pinterest.it/pin/*', '*://*.pinterest.jp/pin/*',
  '*://*.pinterest.com.mx/pin/*', '*://*.pinterest.nz/pin/*', '*://*.pinterest.ie/pin/*',
  '*://*.pinterest.at/pin/*', '*://*.pinterest.ch/pin/*', '*://*.pinterest.pt/pin/*',
  '*://*.pinterest.se/pin/*', '*://*.pinterest.dk/pin/*', '*://*.pinterest.cl/pin/*',
  '*://*.pinterest.co.kr/pin/*', '*://*.pinterest.ph/pin/*', '*://pin.it/*'
];

// ---------------------------------------------------------------- resolving

async function expandShortLink(url) {
  const res = await fetch(url, { redirect: 'follow', credentials: 'omit' });
  const id = R.extractPinId(res.url) || R.extractPinId(await res.text().catch(() => ''));
  if (!id) throw new Error('That pin.it link does not point to a pin.');
  return id;
}

async function pinIdFrom(request) {
  if (request.pinId) return String(request.pinId);
  const input = String(request.url || '').trim();
  if (!input) throw new Error('No pin link given.');
  if (R.isShortLink(input)) return expandShortLink(input);
  const id = R.extractPinId(input);
  if (!id) throw new Error('This does not look like a Pinterest pin link.');
  return id;
}

/** Ask the content script on a Pinterest tab to fetch pin data with the user's own session. */
async function fetchViaTab(tabId, pinId) {
  if (tabId == null) return null;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'pvd:fetchPin', pinId });
    return res && res.ok ? res.data : null;
  } catch {
    return null; // no content script in that tab
  }
}

/** HEAD the file: does it exist, and how big is it? */
async function probe(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', credentials: 'omit' });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || /text\/html|xml/i.test(type)) return { ok: false, size: 0 };
    return { ok: true, size: Number(res.headers.get('content-length')) || 0 };
  } catch {
    return { ok: false, size: 0 };
  }
}

/** Turn raw groups into a list of downloadable videos (one per clip). */
async function buildVideos(groups) {
  const perGroup = await Promise.all(groups.map(async (group) => {
    for (const cand of R.rankCandidates(group)) {
      const info = await probe(cand.url);
      if (!info.ok && !cand.verified) continue;
      return {
        url: cand.url,
        width: cand.width,
        height: cand.height,
        duration: cand.duration,
        size: info.size,
        quality: R.qualityLabel(cand),
        hevc: /hevc|h265/i.test(cand.url)
      };
    }
    return null;
  }));
  return perGroup.filter(Boolean);
}

const cache = new Map(); // pinId -> { at, result }

async function resolve(request) {
  const pinId = await pinIdFrom(request);
  const hit = cache.get(pinId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  let data = request.prefetched && request.prefetched.pinId === pinId ? request.prefetched : null;
  if (!data) data = await fetchViaTab(request.tabId, pinId);
  if (!data || !data.groups || !data.groups.length) {
    const own = await R.fetchPinVideos(pinId);
    data = (own.groups.length || !data) ? own : data;
  }
  const videos = await buildVideos(data.groups || []);
  let error = null;
  if (!videos.length) {
    error = data.externalLink
      ? 'This pin links to a video hosted on another website, so it cannot be downloaded here.'
      : 'No downloadable video was found in this pin.';
  }
  const result = {
    ok: videos.length > 0,
    pinId,
    title: data.title,
    thumbnail: data.thumbnail || null,
    pinUrl: `https://www.pinterest.com/pin/${pinId}/`,
    videos,
    error
  };
  if (result.ok) cache.set(pinId, { at: Date.now(), result });
  return result;
}

// ---------------------------------------------------------------- downloading

function isAllowedVideoUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)pinimg\.com$/i.test(u.hostname) && /\.mp4$/i.test(u.pathname);
  } catch {
    return false;
  }
}

async function downloadOne(video, info, index, settings) {
  if (!isAllowedVideoUrl(video.url)) throw new Error('Refusing to download an unexpected URL.');
  const base = R.safeFileName(info.title) || 'pinterest-video';
  const suffix = info.videos.length > 1 ? `-${index + 1}` : '';
  const folder = settings.folder ? `${settings.folder}/` : '';
  const opts = { url: video.url, saveAs: settings.saveAs, conflictAction: 'uniquify' };
  let downloadId;
  try {
    downloadId = await chrome.downloads.download({ ...opts, filename: `${folder}${base}-${info.pinId}${suffix}.mp4` });
  } catch {
    // Some titles or folder names still upset the OS; fall back to a plain name in Downloads.
    downloadId = await chrome.downloads.download({ ...opts, filename: `pinterest-${info.pinId}${suffix}.mp4` });
  }
  if (settings.keepHistory && downloadId != null) {
    await S.addRecent({
      downloadId,
      pinId: info.pinId,
      title: info.title,
      thumbnail: info.thumbnail,
      pinUrl: info.pinUrl,
      videoUrl: video.url,
      quality: video.quality,
      size: video.size || 0,
      clip: info.videos.length > 1 ? index + 1 : null,
      time: Date.now()
    });
  }
  return downloadId;
}

async function download(request) {
  const info = request.resolved && request.resolved.videos ? request.resolved : await resolve(request);
  if (!info.videos || !info.videos.length) {
    return { ok: false, error: info.error || 'No downloadable video was found in this pin.' };
  }
  const settings = await S.load();
  const indexes = Number.isInteger(request.index) ? [request.index] : info.videos.map((_, i) => i);
  for (const i of indexes) {
    if (info.videos[i]) await downloadOne(info.videos[i], info, i, settings);
  }
  return { ok: true, count: indexes.length, title: info.title };
}

// ---------------------------------------------------------------- messaging

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== 'string') return false;
  const tabId = msg.tabId != null ? msg.tabId : sender.tab && sender.tab.id;
  const handlers = {
    'pvd:resolve': () => resolve({ ...msg, tabId }),
    'pvd:download': () => download({ ...msg, tabId })
  };
  const handler = handlers[msg.type];
  if (!handler) return false;
  handler()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: (e && e.message) || String(e) }));
  return true; // async response
});

// ---------------------------------------------------------------- context menu

chrome.runtime.onInstalled.addListener(async () => {
  await S.migrate().catch(() => {}); // upgrade v1.0 settings
  chrome.contextMenus.removeAll(() => {
    // Right-click on a link to a pin (on any site).
    chrome.contextMenus.create({
      id: `${MENU_ID}-link`,
      title: 'Download Pinterest video (MP4)',
      contexts: ['link'],
      targetUrlPatterns: PIN_URL_PATTERNS
    });
    // Right-click anywhere on a pin page.
    chrome.contextMenus.create({
      id: `${MENU_ID}-page`,
      title: 'Download this Pinterest video (MP4)',
      contexts: ['page', 'video', 'image'],
      documentUrlPatterns: PIN_URL_PATTERNS
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!String(info.menuItemId).startsWith(MENU_ID)) return;
  const url = info.linkUrl || info.pageUrl;
  const tabId = tab && tab.id;
  const notify = (text, kind) => {
    if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'pvd:toast', text, kind }).catch(() => {});
  };
  notify('Preparing download…', 'info');
  try {
    const res = await download({ url, tabId });
    notify(res.ok ? 'Download started' : res.error, res.ok ? 'success' : 'error');
  } catch (e) {
    notify(e.message || String(e), 'error');
  }
});
