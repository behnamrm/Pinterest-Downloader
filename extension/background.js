/* background service worker: resolves pins, starts downloads, builds ZIPs, keeps the recent list. */
importScripts('lib/resolver.js', 'lib/settings.js');

const R = self.PinVideoResolver;
const S = self.PvdSettings;
const MENU_ID = 'pvd-download';
const SELECT_MENU_ID = 'pvd-select';
const PHOTO_MENU_ID = 'pvd-photo';
const CACHE_MS = 10 * 60 * 1000;
const MAX_ZIP_PINS = 50;
const PIN_URL_PATTERNS = [
  '*://*.pinterest.com/pin/*', '*://*.pinterest.ca/pin/*', '*://*.pinterest.co.uk/pin/*',
  '*://*.pinterest.com.au/pin/*', '*://*.pinterest.de/pin/*', '*://*.pinterest.fr/pin/*',
  '*://*.pinterest.es/pin/*', '*://*.pinterest.it/pin/*', '*://*.pinterest.jp/pin/*',
  '*://*.pinterest.com.mx/pin/*', '*://*.pinterest.nz/pin/*', '*://*.pinterest.ie/pin/*',
  '*://*.pinterest.at/pin/*', '*://*.pinterest.ch/pin/*', '*://*.pinterest.pt/pin/*',
  '*://*.pinterest.se/pin/*', '*://*.pinterest.dk/pin/*', '*://*.pinterest.cl/pin/*',
  '*://*.pinterest.co.kr/pin/*', '*://*.pinterest.ph/pin/*', '*://pin.it/*'
];
const PINTEREST_PAGE_PATTERNS = PIN_URL_PATTERNS.filter((p) => p.includes('pinterest.')).map((p) => p.replace('/pin/*', '/*'));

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

/** Check each photo (and fall back to the 736px copy when the original is missing). */
async function buildImages(images) {
  const list = await Promise.all((images || []).slice(0, 40).map(async (img) => {
    let info = await probe(img.url);
    let url = img.url;
    if (!info.ok && /\/originals\//.test(url)) {
      const alt = url.replace('/originals/', '/736x/').replace(/\.(png|gif|webp)$/i, '.jpg');
      const altInfo = await probe(alt);
      if (altInfo.ok) { url = alt; info = altInfo; }
    }
    return { url, width: img.width || 0, height: img.height || 0, size: info.size, ext: R.imageExt(url) };
  }));
  return list.filter((i) => R.isImageUrl(i.url));
}

const cache = new Map(); // pinId -> { at, result }

async function resolve(request) {
  const pinId = await pinIdFrom(request);
  const hit = cache.get(pinId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  const hasMedia = (d) => d && ((d.groups && d.groups.length) || (d.images && d.images.length));
  let data = request.prefetched && request.prefetched.pinId === pinId ? request.prefetched : null;
  if (!data) data = await fetchViaTab(request.tabId, pinId);
  if (!data || !data.groups || !data.groups.length || !data.images) {
    const own = await R.fetchPinMedia(pinId).catch((e) => (data ? null : Promise.reject(e)));
    if (own && (hasMedia(own) || !data)) data = own;
  }
  const [videos, images] = await Promise.all([buildVideos(data.groups || []), buildImages(data.images || [])]);
  const videoError = videos.length ? null : (data.externalLink
    ? 'This pin links to a video hosted on another website, so it cannot be downloaded here.'
    : 'No downloadable video was found in this pin.');
  const ok = videos.length > 0 || images.length > 0;
  const result = {
    ok,
    pinId,
    title: data.title,
    thumbnail: data.thumbnail || (images[0] && images[0].url) || null,
    pinUrl: `https://www.pinterest.com/pin/${pinId}/`,
    videos,
    images,
    videoError,
    error: ok ? null : (data.externalLink ? videoError : 'Nothing downloadable was found in this pin.')
  };
  if (ok) cache.set(pinId, { at: Date.now(), result });
  return result;
}

// ---------------------------------------------------------------- downloading

function isAllowedMediaUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)pinimg\.com$/i.test(u.hostname) &&
      /\.(mp4|jpe?g|png|gif|webp)$/i.test(u.pathname);
  } catch {
    return false;
  }
}

async function saveFile(url, name, settings) {
  if (!isAllowedMediaUrl(url)) throw new Error('Refusing to download an unexpected URL.');
  const folder = settings.folder ? `${settings.folder}/` : '';
  const opts = { url, saveAs: settings.saveAs, conflictAction: 'uniquify' };
  try {
    return await chrome.downloads.download({ ...opts, filename: `${folder}${name.base}.${name.ext}` });
  } catch {
    // Some titles or folder names still upset the OS; fall back to a plain name in Downloads.
    return chrome.downloads.download({ ...opts, filename: `${name.fallback}.${name.ext}` });
  }
}

function fileName(info, index, count, ext) {
  const base = R.safeFileName(info.title) || 'pinterest';
  const suffix = count > 1 ? `-${index + 1}` : '';
  const id = info.pinId || 'photo';
  return { base: `${base}-${id}${suffix}`, fallback: `pinterest-${id}${suffix}`, ext };
}

function imageLabel(img) {
  return img.width && img.height ? `${img.width}×${img.height}` : 'Photo';
}

async function remember(settings, entry) {
  if (settings.keepHistory && entry.downloadId != null) await S.addRecent({ ...entry, time: Date.now() });
}

/** For a bare image URL (e.g. a photo not inside a pin link): find the original-size file. */
async function bestDirectImage(url) {
  const orig = R.originalImageUrl(url);
  const stem = orig.replace(/\.(jpe?g|png|gif|webp)$/i, '');
  const tries = [...new Set([orig, `${stem}.jpg`, `${stem}.png`, `${stem}.webp`, `${stem}.gif`, url])];
  for (const t of tries) {
    const info = await probe(t);
    if (info.ok) return { url: t, width: 0, height: 0, size: info.size, ext: R.imageExt(t) };
  }
  return { url, width: 0, height: 0, size: 0, ext: R.imageExt(url) };
}

async function downloadImages(request, settings) {
  let info;
  let indexes;
  if (request.pinId || request.url || request.resolved) {
    info = request.resolved && request.resolved.images ? request.resolved : await resolve(request).catch(() => null);
  }
  let images = (info && info.images) || [];
  if (request.imageUrl && R.isImageUrl(request.imageUrl)) {
    // A specific photo was clicked: use the matching (full-size) photo of the pin, or the photo itself.
    const h = R.videoHash(request.imageUrl);
    const match = images.findIndex((img) => R.videoHash(img.url) === h);
    if (match >= 0) indexes = [match];
    else {
      images = [await bestDirectImage(request.imageUrl)];
      indexes = [0];
      if (!info) info = { pinId: null, title: request.title || 'pinterest-photo', thumbnail: request.imageUrl, pinUrl: null };
      info = { ...info, images };
    }
  }
  if (!images.length) return { ok: false, error: (info && info.error) || 'No photo was found in this pin.' };
  if (!indexes) indexes = Number.isInteger(request.index) ? [request.index] : images.map((_, i) => i);
  for (const i of indexes) {
    const img = images[i];
    if (!img) continue;
    const id = await saveFile(img.url, fileName(info, i, images.length, img.ext || R.imageExt(img.url)), settings);
    await remember(settings, {
      downloadId: id, kind: 'image', pinId: info.pinId, title: info.title, thumbnail: img.url,
      pinUrl: info.pinUrl, mediaUrl: img.url, quality: imageLabel(img), size: img.size || 0,
      clip: images.length > 1 ? i + 1 : null
    });
  }
  return { ok: true, count: indexes.length, title: info.title, media: 'image' };
}

async function download(request) {
  const settings = await S.load();
  if (request.media === 'image' || (request.imageUrl && !request.pinId && !request.url)) {
    return downloadImages(request, settings);
  }
  const info = request.resolved && request.resolved.videos ? request.resolved : await resolve(request);
  const media = request.media || (info.videos && info.videos.length ? 'video' : 'image');
  if (media === 'image') return downloadImages({ ...request, resolved: info }, settings);
  if (!info.videos || !info.videos.length) {
    return { ok: false, error: info.videoError || info.error || 'No downloadable video was found in this pin.' };
  }
  const indexes = Number.isInteger(request.index) ? [request.index] : info.videos.map((_, i) => i);
  for (const i of indexes) {
    const video = info.videos[i];
    if (!video) continue;
    const id = await saveFile(video.url, fileName(info, i, info.videos.length, 'mp4'), settings);
    await remember(settings, {
      downloadId: id, kind: 'video', pinId: info.pinId, title: info.title, thumbnail: info.thumbnail,
      pinUrl: info.pinUrl, mediaUrl: video.url, quality: video.quality, size: video.size || 0,
      clip: info.videos.length > 1 ? i + 1 : null
    });
  }
  return { ok: true, count: indexes.length, title: info.title, media: 'video' };
}

// ---------------------------------------------------------------- ZIP of many pins

const zipJobs = new Map();      // jobId -> tabId
const blobDownloads = new Map(); // downloadId -> blob URL in the offscreen document

async function ensureOffscreen() {
  if (chrome.offscreen.hasDocument && await chrome.offscreen.hasDocument()) return;
  try {
    await chrome.offscreen.createDocument({
      url: 'offscreen/offscreen.html',
      reasons: ['BLOBS'],
      justification: 'Pack the selected pins into one ZIP file for download.'
    });
  } catch (e) {
    if (!/single offscreen|already/i.test(String(e && e.message))) throw e;
  }
}

function zipStatus(jobId, text) {
  const tabId = zipJobs.get(jobId);
  if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'pvd:zipStatus', jobId, text }).catch(() => {});
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
}

async function zipPins(request) {
  const pinIds = [...new Set((request.pinIds || []).map(String).filter((id) => /^\d{5,25}$/.test(id)))];
  const imageUrls = [...new Set((request.imageUrls || []).filter((u) => R.isImageUrl(u)))];
  const total = pinIds.length + imageUrls.length;
  if (!total) return { ok: false, error: 'No pins selected.' };
  if (total > MAX_ZIP_PINS) return { ok: false, error: `Please select up to ${MAX_ZIP_PINS} pins at a time.` };

  const jobId = request.jobId || crypto.randomUUID();
  zipJobs.set(jobId, request.tabId);
  try {
    let checked = 0;
    const resolved = await mapLimit(pinIds, 3, async (pinId) => {
      const r = await resolve({ pinId, tabId: request.tabId }).catch(() => null);
      zipStatus(jobId, `Finding media… ${++checked}/${total}`);
      return r && r.ok ? r : null;
    });
    // Photos picked from grids without pin links (signed-out Pinterest).
    const loose = await mapLimit(imageUrls, 3, async (url) => {
      const img = await bestDirectImage(url);
      zipStatus(jobId, `Finding media… ${++checked}/${total}`);
      return img;
    });

    const files = [];
    let thumbnail = null;
    for (const r of resolved) {
      if (!r) continue;
      thumbnail = thumbnail || r.thumbnail;
      const list = r.videos.length ? r.videos.map((v) => ({ url: v.url, ext: 'mp4' })) : r.images.map((i) => ({ url: i.url, ext: i.ext }));
      list.forEach((f, i) => {
        const n = fileName(r, i, list.length, f.ext);
        files.push({ url: f.url, name: `${n.base}.${n.ext}` });
      });
    }
    for (const img of loose) {
      thumbnail = thumbnail || img.url;
      files.push({ url: img.url, name: `pinterest-photo-${R.videoHash(img.url).slice(0, 12)}.${img.ext}` });
    }
    const okPins = resolved.filter(Boolean).length + loose.length;
    if (!files.length) return { ok: false, error: 'None of the selected pins has a video or photo to download.' };

    zipStatus(jobId, `Downloading 0/${files.length} files…`);
    await ensureOffscreen();
    const out = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'zip-build', jobId, files });
    if (!out || !out.ok) return { ok: false, error: (out && out.error) || 'Could not build the ZIP file.' };

    zipStatus(jobId, 'Saving ZIP…');
    const settings = await S.load();
    const name = { base: `Pinterest pins ${stamp(new Date())}`, fallback: `pinterest-pins-${Date.now()}`, ext: 'zip' };
    const folder = settings.folder ? `${settings.folder}/` : '';
    const opts = { url: out.url, saveAs: settings.saveAs, conflictAction: 'uniquify' };
    let downloadId;
    try {
      downloadId = await chrome.downloads.download({ ...opts, filename: `${folder}${name.base}.zip` });
    } catch {
      downloadId = await chrome.downloads.download({ ...opts, filename: `${name.fallback}.zip` });
    }
    blobDownloads.set(downloadId, out.url);
    await remember(settings, {
      downloadId, kind: 'zip', pinIds, imageUrls, title: `${okPins} pin${okPins === 1 ? '' : 's'} (ZIP)`,
      thumbnail, pinUrl: null, quality: `${out.count} file${out.count === 1 ? '' : 's'}`, size: out.size, clip: null
    });
    return { ok: true, pins: okPins, files: out.count, skipped: total - okPins, failedFiles: out.failed.length };
  } finally {
    zipJobs.delete(jobId);
  }
}

chrome.downloads.onChanged.addListener(async (delta) => {
  const url = blobDownloads.get(delta.id);
  if (!url || !delta.state || delta.state.current === 'in_progress') return;
  blobDownloads.delete(delta.id);
  try {
    const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'zip-revoke', url });
    if (res && res.open === 0 && !zipJobs.size) await chrome.offscreen.closeDocument();
  } catch { /* already closed */ }
});

// ---------------------------------------------------------------- messaging

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== 'string') return false;
  const tabId = msg.tabId != null ? msg.tabId : sender.tab && sender.tab.id;
  const handlers = {
    'pvd:resolve': () => resolve({ ...msg, tabId }),
    'pvd:download': () => download({ ...msg, tabId }),
    'pvd:zip': () => zipPins({ ...msg, tabId })
  };
  if (msg.type === 'pvd:zipProgress') {
    zipStatus(msg.jobId, `Downloading ${msg.done}/${msg.total} files…`);
    return false;
  }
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
      title: 'Download from this Pinterest pin',
      contexts: ['link'],
      targetUrlPatterns: PIN_URL_PATTERNS
    });
    // Right-click anywhere on a pin page.
    chrome.contextMenus.create({
      id: `${MENU_ID}-page`,
      title: 'Download this pin (video or photo)',
      contexts: ['page', 'video'],
      documentUrlPatterns: PIN_URL_PATTERNS
    });
    // Right-click a photo on Pinterest.
    chrome.contextMenus.create({
      id: PHOTO_MENU_ID,
      title: 'Download this photo (full size)',
      contexts: ['image'],
      documentUrlPatterns: PINTEREST_PAGE_PATTERNS,
      targetUrlPatterns: ['https://i.pinimg.com/*']
    });
    // Start selecting pins for a ZIP.
    chrome.contextMenus.create({
      id: SELECT_MENU_ID,
      title: 'Select pins to download as ZIP',
      contexts: ['page', 'image', 'video', 'link'],
      documentUrlPatterns: PINTEREST_PAGE_PATTERNS
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  const tabId = tab && tab.id;
  if (id === SELECT_MENU_ID) {
    if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'pvd:selectMode', on: true }).catch(() => {});
    return;
  }
  if (!id.startsWith(MENU_ID) && id !== PHOTO_MENU_ID) return;
  const notify = (text, kind) => {
    if (tabId != null) chrome.tabs.sendMessage(tabId, { type: 'pvd:toast', text, kind }).catch(() => {});
  };
  notify('Preparing download…', 'info');
  try {
    let request;
    if (id === PHOTO_MENU_ID) {
      const pinId = R.extractPinId(info.linkUrl || '') || R.extractPinId(info.pageUrl || '');
      request = { media: 'image', imageUrl: info.srcUrl, pinId, tabId };
    } else {
      request = { url: info.linkUrl || info.pageUrl, tabId };
    }
    const res = await download(request);
    notify(res.ok ? 'Download started' : res.error, res.ok ? 'success' : 'error');
  } catch (e) {
    notify(e.message || String(e), 'error');
  }
});
