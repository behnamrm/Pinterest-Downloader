/* toolbar popup: preview + download, recent downloads. */
(() => {
  'use strict';
  const R = globalThis.PinVideoResolver;
  const S = globalThis.PvdSettings;
  const $ = (id) => document.getElementById(id);

  const ICONS = {
    folder: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>',
    retry: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M11 3h2v9.17l3.59-3.58L18 10l-6 6-6-6 1.41-1.41L11 12.17V3zM5 19h14v2H5z"/></svg>',
    remove: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.3 5.71 12 12.01l-6.3-6.3-1.41 1.41 6.3 6.3-6.3 6.3 1.41 1.41 6.3-6.3 6.3 6.3 1.41-1.41-6.3-6.3 6.3-6.3z"/></svg>'
  };

  let resolved = null;
  let selected = 0;
  let activeTabId = null;
  let lastQuery = '';
  let settings = S.normalize({});

  S.bindTheme();

  function show(state) {
    for (const s of ['idle', 'loading', 'error', 'result']) $(`state-${s}`).hidden = s !== state;
  }

  function send(message) {
    return chrome.runtime.sendMessage(message).catch((e) => ({ ok: false, error: e.message }));
  }

  function describe(v) {
    return [v.quality, S.formatBytes(v.size), S.formatDuration(v.duration), v.hevc ? 'HEVC' : ''].filter(Boolean).join(' · ');
  }

  // ------------------------------------------------------------ result + preview

  function selectClip(i) {
    selected = i;
    const v = resolved.videos[i];
    const player = $('preview');
    if (player.dataset.src !== v.url) {
      player.dataset.src = v.url;
      player.src = v.url;
      if (resolved.thumbnail) player.poster = resolved.thumbnail;
    }
    $('meta').textContent = describe(v);
    [...$('clips').children].forEach((b, j) => b.setAttribute('aria-selected', String(j === i)));
  }

  function renderResult(res) {
    resolved = res;
    $('title').textContent = res.title;
    const clips = $('clips');
    clips.textContent = '';
    clips.hidden = res.videos.length < 2;
    res.videos.forEach((v, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.textContent = `Clip ${i + 1}`;
      b.addEventListener('click', () => selectClip(i));
      clips.appendChild(b);
    });
    const all = $('download-all');
    all.hidden = res.videos.length < 2;
    all.textContent = `Download all ${res.videos.length} clips`;
    $('preview').removeAttribute('data-src');
    selectClip(0);
    show('result');
  }

  function showError(text) {
    $('state-error').textContent = text;
    show('error');
  }

  async function lookup(request) {
    show('loading');
    const res = await send({ type: 'pvd:resolve', ...request });
    if (res && res.ok) renderResult(res);
    else showError((res && res.error) || 'Something went wrong.');
  }

  async function startDownload(index, btn) {
    if (!resolved) return;
    btn.disabled = true;
    const label = btn.querySelector('span') || btn;
    const original = label.textContent;
    label.textContent = 'Starting…';
    const res = await send({ type: 'pvd:download', resolved, index });
    label.textContent = res.ok ? 'Downloading ✓' : 'Failed';
    if (!res.ok) showError(res.error || 'Download failed.');
    setTimeout(() => {
      label.textContent = original;
      btn.disabled = false;
    }, 2200);
  }

  // ------------------------------------------------------------ link field

  function tryLink(value, force) {
    const v = String(value || '').trim();
    if (!v) return;
    if (!R.isShortLink(v) && !R.extractPinId(v)) {
      if (force) showError('Paste a link like pinterest.com/pin/123… or pin.it/abc…');
      return;
    }
    if (!force && v === lastQuery) return;
    lastQuery = v;
    lookup({ url: v });
  }

  let typingTimer = null;
  $('link').addEventListener('paste', () => setTimeout(() => tryLink($('link').value), 0));
  $('link').addEventListener('input', () => {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => tryLink($('link').value), 600);
  });
  $('link-form').addEventListener('submit', (e) => {
    e.preventDefault();
    tryLink($('link').value, true);
  });

  $('download-btn').addEventListener('click', (e) => startDownload(selected, e.currentTarget));
  $('download-all').addEventListener('click', (e) => startDownload(undefined, e.currentTarget));

  // ------------------------------------------------------------ header buttons

  $('settings-btn').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('theme-btn').addEventListener('click', async () => {
    const now = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    settings = await S.save({ theme: now });
  });

  // ------------------------------------------------------------ recent downloads

  async function downloadState(id) {
    try {
      const [item] = await chrome.downloads.search({ id });
      return item || null;
    } catch {
      return null;
    }
  }

  function stateText(item) {
    if (!item) return { text: 'Removed from history', bad: true, canShow: false };
    if (item.state === 'in_progress') {
      const pct = item.totalBytes > 0 ? Math.round((item.bytesReceived / item.totalBytes) * 100) : 0;
      return { text: `Downloading… ${pct}%`, bad: false, canShow: false };
    }
    if (item.state === 'interrupted') return { text: 'Failed or cancelled', bad: true, canShow: false };
    if (item.exists === false) return { text: 'File was moved or deleted', bad: true, canShow: false };
    return { text: '', bad: false, canShow: true };
  }

  async function renderRecent() {
    const list = $('recent-list');
    const entries = settings.keepHistory ? (await S.getRecent()).slice(0, 15) : [];
    $('clear-recent').hidden = !entries.length;
    $('recent-empty').hidden = entries.length > 0;
    $('recent-empty').textContent = settings.keepHistory
      ? 'Videos you download will show up here.'
      : 'Recent downloads are turned off in Settings.';
    const items = await Promise.all(entries.map((e) => downloadState(e.downloadId)));
    list.textContent = '';
    entries.forEach((entry, i) => {
      const st = stateText(items[i]);
      const li = document.createElement('li');
      li.className = 'recent__item';

      const img = document.createElement('img');
      img.className = 'recent__thumb';
      img.alt = '';
      if (entry.thumbnail) img.src = entry.thumbnail;

      const text = document.createElement('div');
      text.className = 'recent__text';
      const title = document.createElement('div');
      title.className = 'recent__title';
      title.textContent = entry.clip ? `${entry.title} (clip ${entry.clip})` : entry.title;
      title.title = entry.title;
      const meta = document.createElement('div');
      meta.className = 'recent__meta';
      const info = [entry.quality, S.formatBytes(entry.size), S.timeAgo(entry.time)].filter(Boolean).join(' · ');
      if (st.text) {
        const bad = document.createElement('span');
        if (st.bad) bad.className = 'bad';
        bad.textContent = st.text;
        meta.append(bad, ` · ${S.timeAgo(entry.time)}`);
      } else {
        meta.textContent = info;
      }
      text.append(title, meta);

      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'icon-btn';
      if (st.canShow) {
        action.innerHTML = ICONS.folder;
        action.title = 'Show in folder';
        action.setAttribute('aria-label', `Show ${entry.title} in folder`);
        action.addEventListener('click', () => chrome.downloads.show(entry.downloadId));
      } else {
        action.innerHTML = ICONS.retry;
        action.title = 'Download again';
        action.setAttribute('aria-label', `Download ${entry.title} again`);
        action.addEventListener('click', async () => {
          action.disabled = true;
          const res = await send({ type: 'pvd:download', pinId: entry.pinId, index: entry.clip ? entry.clip - 1 : undefined });
          if (res.ok) await S.removeRecent(entry.downloadId);
          else showError(res.error || 'Download failed.');
          action.disabled = false;
        });
      }

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.innerHTML = ICONS.remove;
      remove.title = 'Remove from list';
      remove.setAttribute('aria-label', `Remove ${entry.title} from list`);
      remove.addEventListener('click', () => S.removeRecent(entry.downloadId));

      // Clicking the thumbnail or title opens the pin.
      for (const el of [img, text]) {
        el.style.cursor = 'pointer';
        el.addEventListener('click', () => chrome.tabs.create({ url: entry.pinUrl || `https://www.pinterest.com/pin/${entry.pinId}/` }));
      }

      li.append(img, text, action, remove);
      list.appendChild(li);
    });
  }

  let recentTimer = null;
  function scheduleRecent() {
    clearTimeout(recentTimer);
    recentTimer = setTimeout(renderRecent, 150);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[S.RECENT_KEY]) scheduleRecent();
    if (area === 'sync') S.load().then((s) => { settings = s; scheduleRecent(); });
  });
  chrome.downloads.onChanged.addListener(scheduleRecent);
  $('clear-recent').addEventListener('click', () => S.clearRecent());

  // ------------------------------------------------------------ init

  async function init() {
    settings = await S.load();
    renderRecent();

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    let url = null;
    try { url = tab && tab.url ? new URL(tab.url) : null; } catch { url = null; }
    const pinId = url && R.isPinterestHost(url.hostname) ? R.extractPinId(url.pathname) : null;
    if (!pinId) {
      show('idle');
      $('link').focus();
      return;
    }
    activeTabId = tab.id;
    lookup({ pinId, tabId: activeTabId });
  }

  init();
})();
