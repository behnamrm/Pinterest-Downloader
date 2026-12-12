/* content script: download popup that appears when hovering a Pinterest video. */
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
      if (!settings.hoverPopup) hidePopup(true);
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
    if (popup) popup.dataset.theme = theme;
    if (toastEl) toastEl.dataset.theme = theme;
  }

  // ------------------------------------------------------------ resolve cache

  const results = new Map(); // pinId -> Promise<result>
  function resolvePin(pinId) {
    if (!results.has(pinId)) {
      const p = (async () => {
        let prefetched = null;
        try {
          prefetched = await R.fetchPinVideos(pinId, location.origin); // same-origin, user's session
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

  // ------------------------------------------------------------ toast

  let toastEl = null;
  let toastTimer = null;
  function toast(text, kind) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'pvd-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      document.documentElement.appendChild(toastEl);
      applyTheme();
    }
    toastEl.textContent = text;
    toastEl.dataset.kind = kind || 'info';
    toastEl.classList.add('pvd-toast--show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('pvd-toast--show'), kind === 'error' ? 6000 : 3500);
  }

  // ------------------------------------------------------------ hover popup

  let popup = null;
  let activeVideo = null;
  let activePinId = null;
  let hideTimer = null;
  const dismissed = new WeakSet(); // videos the user closed the popup on

  function buildPopup() {
    popup = document.createElement('div');
    popup.className = 'pvd-pop';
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
    document.documentElement.appendChild(popup);
    applyTheme();
  }

  function positionPopup() {
    if (!popup || !activeVideo) return;
    const r = activeVideo.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) return hidePopup(true);
    popup.classList.toggle('pvd-pop--compact', r.width < 340);
    const w = popup.offsetWidth;
    const top = Math.max(8, Math.min(r.top + 10, innerHeight - popup.offsetHeight - 8));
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

  async function showPopup(video, pinId) {
    if (!popup) buildPopup();
    clearTimeout(hideTimer);
    const changed = activeVideo !== video || activePinId !== pinId;
    activeVideo = video;
    activePinId = pinId;
    popup.classList.add('pvd-pop--show');
    if (!changed) return positionPopup();

    setMain('idle', 'Download video');
    setMeta('Finding video…');
    const clipSel = popup.querySelector('.pvd-pop__clip');
    clipSel.hidden = true;
    positionPopup();

    const res = await resolvePin(pinId);
    if (activePinId !== pinId) return; // user moved on
    if (!res.ok) {
      setMain('error', 'Not available');
      setMeta(res.error || 'No downloadable video.');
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
    };
    if (now) doHide();
    else hideTimer = setTimeout(doHide, HIDE_DELAY);
  }

  async function startDownload() {
    const pinId = activePinId;
    if (!pinId) return;
    setMain('busy', 'Preparing…');
    const res = await resolvePin(pinId);
    if (!res.ok) {
      setMain('error', 'Not available');
      toast(res.error || 'No downloadable video.', 'error');
      return;
    }
    const sel = popup.querySelector('.pvd-pop__clip');
    const index = !sel.hidden && sel.value !== 'all' ? Number(sel.value) : undefined;
    const out = await send({ type: 'pvd:download', resolved: res, index });
    if (out.ok) {
      setMain('done', 'Downloading');
      toast(out.count > 1 ? `Downloading ${out.count} videos` : 'Download started', 'success');
    } else {
      setMain('error', 'Failed');
      toast(out.error || 'Download failed.', 'error');
    }
    setTimeout(() => { if (activePinId === pinId) setMain('idle', 'Download video'); }, 2500);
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

  let pending = null;
  function onPointerMove(e) {
    if (pending) { pending.x = e.clientX; pending.y = e.clientY; return; }
    pending = { x: e.clientX, y: e.clientY };
    requestAnimationFrame(() => {
      const { x, y } = pending;
      pending = null;
      if (!settings.hoverPopup) return;
      if (popup && popup.contains(document.elementFromPoint(x, y))) { clearTimeout(hideTimer); return; }
      const video = videoAt(x, y);
      const pinId = video && !dismissed.has(video) ? pinIdForVideo(video) : null;
      if (video && pinId) showPopup(video, pinId);
      else if (popup && popup.classList.contains('pvd-pop--show')) hidePopup(false);
    });
  }

  document.addEventListener('mousemove', onPointerMove, { passive: true });
  document.addEventListener('mouseleave', () => hidePopup(false));
  addEventListener('scroll', positionPopup, { passive: true, capture: true });
  addEventListener('resize', positionPopup, { passive: true });

  // ------------------------------------------------------------ messages from popup / background

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !msg) return false;
    if (msg.type === 'pvd:fetchPin') {
      R.fetchPinVideos(msg.pinId, location.origin)
        .then((data) => sendResponse({ ok: true, data }))
        .catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }
    if (msg.type === 'pvd:toast') {
      toast(msg.text, msg.kind);
    }
    return false;
  });
})();
