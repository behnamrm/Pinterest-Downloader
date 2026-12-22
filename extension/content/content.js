/* content script: hover download bar for videos (and photos, opt-in) and the select-pins → ZIP mode. */
(() => {
  'use strict';
  if (window.__pvdLoaded) return;
  window.__pvdLoaded = true;

  const R = globalThis.PinVideoResolver;
  const S = globalThis.PvdSettings;
  const HIDE_DELAY = 450;
  const ICON_DOWNLOAD =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3zM5 19h14v2H5z"/></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>';
  const MAX_PINS = 50;
  const ICON_CLOSE =
    '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M18.3 5.71 12 12.01l-6.3-6.3-1.41 1.41 6.3 6.3-6.3 6.3 1.41 1.41 6.3-6.3 6.3 6.3 1.41-1.41-6.3-6.3 6.3-6.3z"/></svg>';

  let settings = S.normalize({});
  S.load().then((s) => { settings = s; applyTheme(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    S.load().then((s) => {
      settings = s;
      applyTheme();
      if (!settings.hoverPopup && activeMode === 'video') hidePopup(true);
      if (!settings.hoverPhotos && activeMode === 'image') hidePopup(true);
    });
  });

  // ------------------------------------------------------------ helpers

  function currentPinId() {
    return R.extractPinId(location.pathname);
  }

  function pinIdForVideo(video) {
    const link = video.closest('a[href*="/pin/"]');
    if (link) return R.extractPinId(link.getAttribute('href'));
    return currentPinId();
  }

  /** The pin a photo belongs to: its link, or the open pin when it is the big close-up picture. */
  function pinIdForImage(img) {
    const link = img.closest('a[href*="/pin/"]');
    if (link) return R.extractPinId(link.getAttribute('href'));
    const r = img.getBoundingClientRect();
    return r.width >= 250 && r.height >= 250 ? currentPinId() : null;
  }

  function imageSource(img) {
    return R.largestFromSrcset(img.getAttribute('srcset')) || img.currentSrc || img.src;
  }

  function isPinImage(img) {
    return /^https:\/\/i\.pinimg\.com\//i.test(img.currentSrc || img.src || '');
  }

  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (res) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
          else resolve(res || { ok: false, error: 'No response from extension.' });
        });
      } catch {
        // Happens after the extension was updated/reloaded while the tab stayed open.
        resolve({ ok: false, error: 'The extension was updated. Please reload this page.' });
      }
    });
  }

  function applyTheme() {
    const theme = S.effectiveTheme(settings.theme);
    for (const el of [popup, toastEl, selLayer, selBar]) if (el) el.dataset.theme = theme;
  }

  // ------------------------------------------------------------ resolve cache

  const results = new Map(); // pinId -> Promise<result>
  function resolvePin(pinId) {
    if (!results.has(pinId)) {
      const p = (async () => {
        let prefetched = null;
        try {
          prefetched = await R.fetchPinMedia(pinId, location.origin); // same-origin, user's session
        } catch {
          prefetched = null; // the background will try on its own
        }
        return send({ type: 'pvd:resolve', pinId, prefetched });
      })();
      results.set(pinId, p);
      p.then((r) => { if (!r || !r.ok) setTimeout(() => results.delete(pinId), 30000); });
    }
    return results.get(pinId);
  }

  // ------------------------------------------------------------ page-level UI

  /**
   * A top-level box for our UI, appended to <html>. Not a <div>: Pinterest's own CSS has
   * `body ~ div:not(#gdx-bubble-host) { position: absolute !important }`, which turned our fixed
   * popup, toast and selection layer into absolute ones, so they drifted by the scroll distance.
   */
  function uiBox(className) {
    const el = document.createElement('pvd-ui');
    el.className = className;
    document.documentElement.appendChild(el);
    return el;
  }

  // ------------------------------------------------------------ toast

  let toastEl = null;
  let toastTimer = null;
  function toast(text, kind) {
    if (!toastEl) {
      toastEl = uiBox('pvd-toast');
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      applyTheme();
    }
    toastEl.textContent = text;
    toastEl.style.bottom = selecting ? '96px' : ''; // stay above the selection bar
    toastEl.dataset.kind = kind || 'info';
    toastEl.classList.add('pvd-toast--show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('pvd-toast--show'), kind === 'error' ? 6000 : 3500);
  }

  // ------------------------------------------------------------ hover popup

  let popup = null;
  let activeVideo = null;   // the hovered <video> or <img>
  let activePinId = null;
  let activeMode = null;    // 'video' | 'image'
  let activeImageUrl = null;
  let hideTimer = null;
  const dismissed = new WeakSet(); // videos the user closed the popup on

  function buildPopup() {
    popup = uiBox('pvd-pop');
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', 'Download this video');
    popup.innerHTML = `
      <button type="button" class="pvd-pop__main" data-state="idle">
        ${ICON_DOWNLOAD}<span class="pvd-pop__label">Download video</span>
      </button>
      <span class="pvd-pop__meta" aria-live="polite"></span>
      <select class="pvd-pop__clip" aria-label="Choose clip" hidden></select>
      <button type="button" class="pvd-pop__close" title="Hide for this video" aria-label="Hide">${ICON_CLOSE}</button>`;
    // Pinterest wraps videos in links and listens to pointer events; keep ours to ourselves.
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click', 'touchstart']) {
      popup.addEventListener(type, (e) => e.stopPropagation());
    }
    popup.querySelector('.pvd-pop__main').addEventListener('click', (e) => {
      e.preventDefault();
      startDownload();
    });
    popup.querySelector('.pvd-pop__close').addEventListener('click', (e) => {
      e.preventDefault();
      if (activeVideo) dismissed.add(activeVideo);
      hidePopup(true);
    });
    popup.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    applyTheme();
  }

  // Pinterest's search bar (and any other fixed or sticky bar) sits over the page. Find where it
  // ends above a media element, so the popup stays in the part of the video you can actually see.
  const pinnedCache = new WeakMap(); // element -> its nearest fixed/sticky ancestor, or null
  function pinnedAncestor(el) {
    if (pinnedCache.has(el)) return pinnedCache.get(el);
    let found = null;
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const pos = getComputedStyle(e).position;
      if (pos === 'fixed' || pos === 'sticky') { found = e; break; }
    }
    pinnedCache.set(el, found);
    return found;
  }

  function isOurs(el) {
    return el.tagName === 'PVD-UI' || !!el.closest('pvd-ui');
  }

  /** True when a fixed or sticky bar that is not part of `media` covers the point (x, y). */
  function coveredAt(media, x, y) {
    const top = document.elementsFromPoint(x, y).find((e) => !isOurs(e));
    if (!top || top === media || media.contains(top)) return false;
    const bar = pinnedAncestor(top);
    return !!bar && !bar.contains(media);
  }

  /** The visible vertical span of `media`: below any bar covering its top, inside the viewport. */
  function visibleSpan(media, r) {
    const x = Math.min(Math.max(r.right - 40, r.left + 1), innerWidth - 1);
    let top = Math.max(r.top, 0);
    const limit = Math.min(r.bottom, innerHeight / 2);
    while (top < limit && coveredAt(media, x, top + 1)) top += 4;
    return { top, bottom: Math.min(r.bottom, innerHeight) };
  }

  function positionPopup() {
    if (!popup || !activeVideo) return;
    const r = activeVideo.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return hidePopup(true);
    popup.classList.toggle('pvd-pop--compact', r.width < 340);
    const w = popup.offsetWidth;
    const h = popup.offsetHeight;
    const span = visibleSpan(activeVideo, r);
    // Too little of the video is showing to hold the button: hide it until more scrolls into view.
    popup.classList.toggle('pvd-pop--clipped', span.bottom - span.top < h + 20);
    const top = Math.min(span.top + 10, span.bottom - h - 10);
    const left = Math.max(8, Math.min(r.right - w - 10, innerWidth - w - 8));
    popup.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  function setMain(state, label) {
    const main = popup.querySelector('.pvd-pop__main');
    main.dataset.state = state;
    main.disabled = state === 'busy';
    popup.querySelector('.pvd-pop__label').textContent = label;
  }

  function setMeta(text) {
    popup.querySelector('.pvd-pop__meta').textContent = text || '';
  }

  function describe(v) {
    return [v.quality, S.formatBytes(v.size), S.formatDuration(v.duration)].filter(Boolean).join(' · ');
  }

  function mainLabel() {
    return activeMode === 'image' ? 'Download photo' : 'Download video';
  }

  function describeImage(img) {
    return [img.width && img.height ? `${img.width}×${img.height}` : 'Full size',
      (img.ext || R.imageExt(img.url)).toUpperCase(), S.formatBytes(img.size)].filter(Boolean).join(' · ');
  }

  async function showImagePopup(img, pinId, url) {
    setMain('idle', 'Download photo');
    popup.querySelector('.pvd-pop__clip').hidden = true;
    popup.setAttribute('aria-label', 'Download this photo');
    if (!pinId) { setMeta('Full size'); positionPopup(); return; }
    setMeta('Finding photo…');
    positionPopup();
    const res = await resolvePin(pinId);
    if (activeVideo !== img) return;
    const h = R.videoHash(url);
    const match = (res.images || []).find((i) => R.videoHash(i.url) === h);
    setMeta(match ? describeImage(match) : 'Full size');
    positionPopup();
  }

  async function showPopup(el, pinId, mode, imageUrl) {
    if (!popup) buildPopup();
    clearTimeout(hideTimer);
    const changed = activeVideo !== el || activePinId !== pinId || activeMode !== mode;
    activeVideo = el;
    activePinId = pinId;
    activeMode = mode;
    activeImageUrl = imageUrl || null;
    popup.classList.add('pvd-pop--show');
    if (!changed) return positionPopup();
    if (mode === 'image') return showImagePopup(el, pinId, imageUrl);

    popup.setAttribute('aria-label', 'Download this video');
    setMain('idle', 'Download video');
    setMeta('Finding video…');
    const clipSel = popup.querySelector('.pvd-pop__clip');
    clipSel.hidden = true;
    positionPopup();

    const res = await resolvePin(pinId);
    if (activePinId !== pinId || activeMode !== 'video') return; // user moved on
    if (!res.ok || !res.videos || !res.videos.length) {
      setMain('error', 'Not available');
      setMeta(res.videoError || res.error || 'No downloadable video.');
    } else {
      if (res.videos.length > 1) {
        clipSel.innerHTML = '';
        res.videos.forEach((v, i) => clipSel.add(new Option(`Clip ${i + 1} · ${v.quality}`, String(i))));
        clipSel.add(new Option(`All ${res.videos.length} clips`, 'all'));
        clipSel.hidden = false;
        setMeta('');
      } else {
        setMeta(describe(res.videos[0]));
      }
      setMain('idle', 'Download video');
    }
    positionPopup();
  }

  function hidePopup(now) {
    clearTimeout(hideTimer);
    const doHide = () => {
      if (!popup) return;
      popup.classList.remove('pvd-pop--show');
      activeVideo = null;
      activePinId = null;
      activeMode = null;
    };
    if (now) doHide();
    else hideTimer = setTimeout(doHide, HIDE_DELAY);
  }

  async function startDownload() {
    const pinId = activePinId;
    const mode = activeMode;
    const el = activeVideo;
    if (!el) return;
    const idle = () => { if (activeVideo === el) setMain('idle', mainLabel()); };
    setMain('busy', 'Preparing…');

    let out;
    if (mode === 'image') {
      const res = pinId ? await resolvePin(pinId) : null;
      out = await send({
        type: 'pvd:download', media: 'image', imageUrl: activeImageUrl, pinId: pinId || undefined,
        resolved: res && res.ok ? res : undefined, title: el.getAttribute('alt') || undefined
      });
    } else {
      const res = await resolvePin(pinId);
      if (!res.ok || !res.videos || !res.videos.length) {
        setMain('error', 'Not available');
        toast(res.videoError || res.error || 'No downloadable video.', 'error');
        return;
      }
      const sel = popup.querySelector('.pvd-pop__clip');
      const index = !sel.hidden && sel.value !== 'all' ? Number(sel.value) : undefined;
      out = await send({ type: 'pvd:download', media: 'video', resolved: res, index });
    }
    if (out.ok) {
      setMain('done', 'Downloading');
      const what = mode === 'image' ? 'photo' : 'video';
      toast(out.count > 1 ? `Downloading ${out.count} ${what}s` : 'Download started', 'success');
    } else {
      setMain('error', 'Failed');
      toast(out.error || 'Download failed.', 'error');
    }
    setTimeout(idle, 2500);
  }

  // Find the video under the pointer by geometry: Pinterest lays transparent layers over videos,
  // so event targets are rarely the <video> itself.
  function videoAt(x, y) {
    let best = null;
    for (const v of document.getElementsByTagName('video')) {
      const r = v.getBoundingClientRect();
      if (r.width < 120 || r.height < 90) continue;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        if (!best || r.width * r.height < best.area) best = { v, area: r.width * r.height };
      }
    }
    return best && best.v;
  }

  function imageAt(x, y) {
    let best = null;
    for (const img of document.images) {
      if (!isPinImage(img)) continue;
      const r = img.getBoundingClientRect();
      if (r.width < 150 || r.height < 150) continue;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        if (!best || r.width * r.height < best.area) best = { img, area: r.width * r.height };
      }
    }
    return best && best.img;
  }

  // Pick the media under (x, y) and show, move or hide the popup for it. `fromScroll` is set when the
  // page moved under a still pointer: then nothing under it means hide right away, not after a delay.
  function updateHover(x, y, fromScroll) {
    if (selecting || (!settings.hoverPopup && !settings.hoverPhotos)) return;
    if (popup && popup.contains(document.elementFromPoint(x, y))) { clearTimeout(hideTimer); return; }
    let video = settings.hoverPopup ? videoAt(x, y) : null;
    if (video && coveredAt(video, x, y)) video = null; // pointer is on the search bar, not the video
    if (video) {
      const pinId = !dismissed.has(video) ? pinIdForVideo(video) : null;
      if (pinId) return showPopup(video, pinId, 'video');
    } else if (settings.hoverPhotos) {
      const img = imageAt(x, y);
      if (img && !dismissed.has(img) && !coveredAt(img, x, y)) return showPopup(img, pinIdForImage(img), 'image', imageSource(img));
    }
    if (popup && popup.classList.contains('pvd-pop--show')) hidePopup(fromScroll);
  }

  let lastPointer = null; // last known pointer position in viewport coordinates
  let pending = null;
  function onPointerMove(e) {
    lastPointer = { x: e.clientX, y: e.clientY };
    if (pending) { pending.x = e.clientX; pending.y = e.clientY; return; }
    pending = { x: e.clientX, y: e.clientY };
    requestAnimationFrame(() => {
      const { x, y } = pending;
      pending = null;
      updateHover(x, y, false);
    });
  }

  // Scrolling moves pins under a pointer that has not moved, and no mousemove fires. Keep the popup on
  // its pin this frame, then hit-test again so it moves to whatever pin is now under the pointer.
  let scrollQueued = false;
  function onScroll() {
    positionPopup();
    if (scrollQueued || !lastPointer) return;
    scrollQueued = true;
    requestAnimationFrame(() => {
      scrollQueued = false;
      if (lastPointer) updateHover(lastPointer.x, lastPointer.y, true);
    });
  }

  document.addEventListener('mousemove', onPointerMove, { passive: true });
  document.addEventListener('mouseleave', () => { lastPointer = null; hidePopup(false); });
  addEventListener('scroll', onScroll, { passive: true, capture: true });
  addEventListener('resize', positionPopup, { passive: true });

  // ------------------------------------------------------------ select pins → ZIP

  let selecting = false;
  let zipping = false;
  let selLayer = null;
  let selBar = null;
  let layoutQueued = false;
  let layoutTimer = null;
  const selected = new Set();   // keys of selected pins
  const marks = new Map();      // key -> overlay element
  let visible = new Map();      // key ("pin:<id>" | "img:<url>") -> rect (current layout)

  /**
   * Visible pins, keyed "pin:<id>" — every link to a pin that wraps a picture or video,
   * plus the open pin's close-up. Grids without pin links (signed-out Pinterest) fall back
   * to the photo itself, keyed "img:<url>".
   */
  function findPins() {
    const out = new Map();
    const add = (key, r) => {
      if (!key || r.width < 80 || r.height < 80 || r.bottom < -300 || r.top > innerHeight + 300) return;
      const prev = out.get(key);
      if (!prev || r.width * r.height > prev.width * prev.height) out.set(key, r);
    };
    const linked = new Set();
    for (const a of document.querySelectorAll('a[href*="/pin/"]')) {
      if (a.closest('.pvd-sel-layer')) continue;
      const media = a.querySelector('img, video');
      const id = R.extractPinId(a.getAttribute('href'));
      if (!media || !id) continue;
      a.querySelectorAll('img, video').forEach((m) => linked.add(m));
      let r = a.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) r = media.getBoundingClientRect();
      add(`pin:${id}`, r);
    }
    const here = currentPinId();
    let closeup = null;
    if (here) {
      for (const m of document.querySelectorAll('img, video')) {
        if (linked.has(m) || (m.tagName === 'IMG' && !isPinImage(m))) continue;
        const r = m.getBoundingClientRect();
        if (r.width >= 250 && r.height >= 250 && (!closeup || r.width * r.height > closeup.r.width * closeup.r.height)) closeup = { m, r };
      }
      if (closeup) add(`pin:${here}`, closeup.r);
    }
    for (const card of document.querySelectorAll('[data-grid-item]')) {
      if (card.querySelector('a[href*="/pin/"] img, a[href*="/pin/"] video')) continue;
      const img = [...card.querySelectorAll('img')].find((i) => isPinImage(i) && !linked.has(i));
      if (!img || (closeup && closeup.m === img)) continue;
      add(`img:${imageSource(img)}`, img.getBoundingClientRect());
    }
    return out;
  }

  function buildSelectUi() {
    selLayer = uiBox('pvd-sel-layer');

    selBar = uiBox('pvd-sel-bar');
    selBar.setAttribute('role', 'toolbar');
    selBar.setAttribute('aria-label', 'Select pins to download as ZIP');
    selBar.innerHTML = `
      <span class="pvd-sel-bar__text" aria-live="polite"></span>
      <button type="button" class="pvd-sel-bar__btn" data-act="all">Select all visible</button>
      <button type="button" class="pvd-sel-bar__btn" data-act="none">Clear</button>
      <button type="button" class="pvd-sel-bar__btn pvd-sel-bar__btn--primary" data-act="zip">${ICON_DOWNLOAD}<span>Download ZIP</span></button>
      <button type="button" class="pvd-sel-bar__close" data-act="exit" title="Stop selecting (Esc)" aria-label="Stop selecting">${ICON_CLOSE}</button>`;
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) selBar.addEventListener(type, (e) => e.stopPropagation());
    selBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || btn.disabled) return;
      const act = btn.dataset.act;
      if (act === 'exit') exitSelect();
      if (act === 'none') { selected.clear(); refreshMarks(); updateBar(); }
      if (act === 'all') {
        for (const id of visible.keys()) {
          if (selected.size >= MAX_PINS) { toast(`You can select up to ${MAX_PINS} pins at a time.`, 'error'); break; }
          selected.add(id);
        }
        refreshMarks();
        updateBar();
      }
      if (act === 'zip') downloadZip();
    });
    applyTheme();
  }

  function updateBar(status) {
    if (!selBar) return;
    const n = selected.size;
    selBar.querySelector('.pvd-sel-bar__text').textContent = status ||
      (n ? `${n} pin${n === 1 ? '' : 's'} selected` : 'Click pins to select them');
    for (const b of selBar.querySelectorAll('button')) {
      if (b.dataset.act === 'exit') b.disabled = false;
      else if (b.dataset.act === 'zip' || b.dataset.act === 'none') b.disabled = zipping || n === 0;
      else b.disabled = zipping;
    }
    selBar.querySelector('[data-act="zip"] span').textContent = zipping ? 'Working…' : 'Download ZIP';
  }

  function toggle(id) {
    if (zipping) return;
    if (selected.has(id)) selected.delete(id);
    else if (selected.size >= MAX_PINS) return toast(`You can select up to ${MAX_PINS} pins at a time.`, 'error');
    else selected.add(id);
    refreshMarks();
    updateBar();
  }

  function refreshMarks() {
    for (const [id, el] of marks) {
      const on = selected.has(id);
      el.classList.toggle('pvd-sel-mark--on', on);
      el.setAttribute('aria-pressed', String(on));
    }
  }

  function layout() {
    layoutQueued = false;
    if (!selecting) return;
    visible = findPins();
    for (const [id, el] of marks) {
      if (!visible.has(id)) { el.remove(); marks.delete(id); }
    }
    for (const [id, r] of visible) {
      let el = marks.get(id);
      if (!el) {
        el = document.createElement('button');
        el.type = 'button';
        el.className = 'pvd-sel-mark';
        el.setAttribute('aria-label', 'Select this pin');
        el.innerHTML = `<span class="pvd-sel-mark__check">${ICON_CHECK}</span>`;
        el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggle(id); });
        for (const type of ['pointerdown', 'mousedown', 'mouseup']) el.addEventListener(type, (e) => e.stopPropagation());
        selLayer.appendChild(el);
        marks.set(id, el);
      }
      el.style.transform = `translate(${Math.round(r.left)}px, ${Math.round(r.top)}px)`;
      el.style.width = `${Math.round(r.width)}px`;
      el.style.height = `${Math.round(r.height)}px`;
    }
    refreshMarks();
  }

  function queueLayout() {
    if (!selecting || layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(layout);
  }

  function enterSelect() {
    if (selecting) return;
    selecting = true;
    hidePopup(true);
    if (!selBar) buildSelectUi();
    selLayer.hidden = false;
    selBar.hidden = false;
    selLayer.classList.add('pvd-sel-layer--on');
    selBar.classList.add('pvd-sel-bar--show');
    updateBar();
    layout();
    layoutTimer = setInterval(queueLayout, 700); // infinite scroll adds pins
  }

  function exitSelect() {
    if (!selecting) return;
    selecting = false;
    clearInterval(layoutTimer);
    selected.clear();
    for (const el of marks.values()) el.remove();
    marks.clear();
    selLayer.classList.remove('pvd-sel-layer--on');
    selBar.classList.remove('pvd-sel-bar--show');
  }

  let zipJob = null;
  async function downloadZip() {
    if (zipping || !selected.size) return;
    zipping = true;
    zipJob = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    updateBar('Preparing ZIP…');
    const keys = [...selected];
    const res = await send({
      type: 'pvd:zip',
      jobId: zipJob,
      pinIds: keys.filter((k) => k.startsWith('pin:')).map((k) => k.slice(4)),
      imageUrls: keys.filter((k) => k.startsWith('img:')).map((k) => k.slice(4))
    });
    zipping = false;
    zipJob = null;
    if (res.ok) {
      const extra = res.skipped ? ` (${res.skipped} pin${res.skipped === 1 ? '' : 's'} had nothing to download)` : '';
      toast(`ZIP with ${res.files} file${res.files === 1 ? '' : 's'} is downloading${extra}`, 'success');
      exitSelect();
    } else {
      updateBar();
      toast(res.error || 'Could not create the ZIP file.', 'error');
    }
  }

  addEventListener('scroll', queueLayout, { passive: true, capture: true });
  addEventListener('resize', queueLayout, { passive: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && selecting && !zipping) exitSelect();
  });

  // ------------------------------------------------------------ messages from popup / background

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !msg) return false;
    if (msg.type === 'pvd:fetchPin') {
      R.fetchPinMedia(msg.pinId, location.origin)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === 'pvd:toast') {
      toast(msg.text, msg.kind);
    }
    if (msg.type === 'pvd:selectMode') {
      if (msg.on === false) exitSelect();
      else enterSelect();
      sendResponse({ ok: true });
    }
    if (msg.type === 'pvd:zipStatus' && zipping && msg.jobId === zipJob) {
      updateBar(msg.text);
    }
    return false;
  });
})();
